import {
  RETURN_STATUSES,
  approveReturnSchema,
  createReturnSchema,
  noteRequiredSchema,
  receiveReturnSchema,
  resolveReturnSchema,
  type CreateReturnInput,
  type ReturnStatus,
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
import type { z } from 'zod';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser, Roles } from '../../common/auth/decorators.js';
import { Audited } from '../admin/audit.js';
import { ReturnsService } from './returns.service.js';

function statusFilter(value: string | undefined): ReturnStatus | undefined {
  if (value === undefined || value === '') return undefined;
  if (!(RETURN_STATUSES as readonly string[]).includes(value)) {
    throw new BadRequestException();
  }
  return value as ReturnStatus;
}

/**
 * The customer's side of returns (M8). Errors: 404 not theirs, 409 NOT_DELIVERED | WINDOW_CLOSED |
 * INVALID_ITEMS | QUANTITY_UNAVAILABLE | INVALID_STATE.
 */
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.returns.list(user.id);
  }

  /** What can still be returned from one shop's part of an order. */
  @Get('options/:shopOrderId')
  options(
    @CurrentUser() user: AuthUser,
    @Param('shopOrderId', ParseUUIDPipe) shopOrderId: string,
  ) {
    return this.returns.options(user.id, shopOrderId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.get(user.id, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createReturnSchema }) body: CreateReturnInput,
  ) {
    return this.returns.create(user.id, body);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returns.cancel(user.id, id);
  }

  /** Disagree with a rejection: staff will decide. */
  @Post(':id/dispute')
  @HttpCode(200)
  dispute(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: noteRequiredSchema })
    body: z.infer<typeof noteRequiredSchema>,
  ) {
    return this.returns.dispute(user.id, id, body.note);
  }
}

/** The shop's side: approve, reject, confirm the items came back. Errors: 403 NO_SHOP, 409 INVALID_STATE | REFUND_FAILED(502). */
@Controller('seller/returns')
export class SellerReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.returns.listForShop(user.id, statusFilter(status));
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.getForShop(user.id, id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: approveReturnSchema })
    body: z.infer<typeof approveReturnSchema>,
  ) {
    return this.returns.approve(user.id, id, body.note);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: noteRequiredSchema })
    body: z.infer<typeof noteRequiredSchema>,
  ) {
    return this.returns.reject(user.id, id, body.note);
  }

  /** The items are back with the shop: the refund goes out now. */
  @Post(':id/received')
  @HttpCode(200)
  received(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: receiveReturnSchema })
    body: z.infer<typeof receiveReturnSchema>,
  ) {
    return this.returns.received(user.id, id, body.restock);
  }
}

/** Staff: every return, and the final say on disputed ones. */
@Controller('admin/returns')
@Roles('STAFF', 'ADMIN')
export class AdminReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  list(@Query('status') status?: string) {
    return this.returns.listAll(statusFilter(status));
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.returns.getAny(id);
  }

  @Post(':id/resolve')
  @Audited('return.resolve', 'return')
  @HttpCode(200)
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: resolveReturnSchema })
    body: z.infer<typeof resolveReturnSchema>,
  ) {
    return this.returns.resolve(id, body.decision, body.note);
  }
}
