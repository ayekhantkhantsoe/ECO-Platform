import {
  addressInputSchema,
  MAX_ADDRESSES,
  validateAddress,
  type AddressIssue,
  type ValidAddress,
} from '@eco/shared';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { z } from 'zod';

import { PrismaService } from '../../prisma/prisma.service.js';

export type AddressBody = z.input<typeof addressInputSchema>;

export const ADDRESS_SELECT = {
  id: true,
  countryCode: true,
  label: true,
  recipient: true,
  phone: true,
  line1: true,
  line2: true,
  area: true,
  city: true,
  region: true,
  postalCode: true,
  landmark: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Address book (U2–U4). Every address is validated against its country's format
 * (packages/shared/src/address.ts) — the same rules the web form shows.
 * A user has at most one default address and at most MAX_ADDRESSES addresses.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.address.findMany({
      where: { userId },
      select: ADDRESS_SELECT,
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async create(userId: string, body: AddressBody) {
    const address = this.validate(body);
    const count = await this.prisma.address.count({ where: { userId } });
    if (count >= MAX_ADDRESSES) {
      throw new ConflictException({
        code: 'ADDRESS_LIMIT',
        message: `You can save up to ${MAX_ADDRESSES} addresses.`,
      });
    }
    // The first address is always the default.
    const isDefault = address.isDefault || count === 0;

    return this.prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.address.create({
        data: { ...address, userId, isDefault },
        select: ADDRESS_SELECT,
      });
    });
  }

  /** Full replacement (PUT). The default can move to another address but never disappear. */
  async update(userId: string, id: string, body: AddressBody) {
    const existing = await this.findOwned(userId, id);
    const address = this.validate(body);
    const isDefault = existing.isDefault || address.isDefault;

    return this.prisma.$transaction(async (tx) => {
      if (isDefault && !existing.isDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.address.update({
        where: { id },
        data: { ...address, isDefault },
        select: ADDRESS_SELECT,
      });
    });
  }

  async setDefault(userId: string, id: string) {
    await this.findOwned(userId, id);
    return this.prisma.$transaction(async (tx) => {
      await tx.address.updateMany({
        where: { userId, isDefault: true, NOT: { id } },
        data: { isDefault: false },
      });
      return tx.address.update({
        where: { id },
        data: { isDefault: true },
        select: ADDRESS_SELECT,
      });
    });
  }

  /** Removing the default hands it to the most recently added remaining address. */
  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.findOwned(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id } });
      if (!existing.isDefault) return;
      const next = await tx.address.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (next) {
        await tx.address.update({
          where: { id: next.id },
          data: { isDefault: true },
        });
      }
    });
  }

  private async findOwned(userId: string, id: string) {
    // Scoped by userId: another user's id behaves exactly like a missing one.
    const address = await this.prisma.address.findFirst({
      where: { id, userId },
      select: { id: true, isDefault: true },
    });
    if (!address) throw new NotFoundException();
    return address;
  }

  private validate(body: AddressBody): ValidAddress {
    const parsed = addressInputSchema.safeParse(body);
    if (!parsed.success) {
      const issues: AddressIssue[] = parsed.error.issues.map((issue) => ({
        field: String(issue.path[0] ?? 'countryCode') as AddressIssue['field'],
        code: issue.code === 'too_small' ? 'required' : 'invalid',
      }));
      throw new UnprocessableEntityException({
        code: 'ADDRESS_INVALID',
        issues,
      });
    }
    const result = validateAddress(parsed.data);
    if (!result.ok) {
      throw new UnprocessableEntityException({
        code: 'ADDRESS_INVALID',
        issues: result.issues,
      });
    }
    return result.address;
  }
}
