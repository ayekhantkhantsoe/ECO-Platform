import {
  sellerApplicationSchema,
  sellerRejectSchema,
  type SellerApplicationInput,
  type SellerApplicationStatus,
  type SellerReject,
} from '@eco/shared';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser, Roles } from '../../common/auth/decorators.js';
import { Audited } from '../admin/audit.js';
import { SellerService } from './seller.service.js';

/**
 * The signed-in user's own seller application.
 * Errors: 409 APPLICATION_EXISTS (already pending/approved), 400 INVALID_CATEGORY.
 */
@Controller('seller/application')
export class SellerController {
  constructor(private readonly seller: SellerService) {}

  /** The caller's application, or null when they haven't applied. */
  @Get()
  async mine(@CurrentUser() user: AuthUser) {
    return (await this.seller.mine(user)) ?? null;
  }

  @Post()
  apply(
    @CurrentUser() user: AuthUser,
    @Body({ schema: sellerApplicationSchema }) body: SellerApplicationInput,
  ) {
    return this.seller.apply(user, body);
  }
}

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

/** Staff review of seller applications. Errors: 409 ALREADY_DECIDED. */
@Controller('admin/seller-applications')
@Roles('STAFF', 'ADMIN')
export class AdminSellerController {
  constructor(private readonly seller: SellerService) {}

  @Get()
  list(@Query('status') status?: string) {
    if (status && !(STATUSES as readonly string[]).includes(status)) {
      throw new BadRequestException();
    }
    return this.seller.list(status as SellerApplicationStatus | undefined);
  }

  @Post(':id/approve')
  @Audited('application.approve', 'seller application')
  @HttpCode(200)
  approve(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.seller.approve(staff, id);
  }

  @Post(':id/reject')
  @Audited('application.reject', 'seller application')
  @HttpCode(200)
  reject(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: sellerRejectSchema }) body: SellerReject,
  ) {
    return this.seller.reject(staff, id, body.reason);
  }
}
