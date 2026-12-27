import {
  moderationReasonSchema,
  type AdminShopRow,
  type ModerationReason,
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

import { Roles } from '../../common/auth/decorators.js';
import { Audited } from '../admin/audit.js';
import { AdminModerationService } from './admin-moderation.service.js';

const SHOP_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED'] as const;

/** Staff: hide/restore products, suspend/reactivate shops. Errors: 409 INVALID_STATE. */
@Controller('admin')
@Roles('STAFF', 'ADMIN')
export class AdminModerationController {
  constructor(private readonly moderation: AdminModerationService) {}

  @Get('products')
  products(@Query('q') q?: string, @Query('hidden') hidden?: string) {
    return this.moderation.products({ q, hidden: hidden === '1' });
  }

  @Post('products/:id/hide')
  @Audited('product.hide', 'product')
  @HttpCode(200)
  async hide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: moderationReasonSchema }) body: ModerationReason,
  ) {
    await this.moderation.hideProduct(id, body.reason);
    return { ok: true };
  }

  @Post('products/:id/restore')
  @Audited('product.restore', 'product')
  @HttpCode(200)
  async restore(@Param('id', ParseUUIDPipe) id: string) {
    await this.moderation.restoreProduct(id);
    return { ok: true };
  }

  @Get('shops')
  shops(@Query('status') status?: string) {
    if (status && !(SHOP_STATUSES as readonly string[]).includes(status)) {
      throw new BadRequestException();
    }
    return this.moderation.shops(status as AdminShopRow['status'] | undefined);
  }

  @Post('shops/:id/suspend')
  @Audited('shop.suspend', 'shop')
  @HttpCode(200)
  async suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: moderationReasonSchema }) body: ModerationReason,
  ) {
    await this.moderation.suspendShop(id, body.reason);
    return { ok: true };
  }

  @Post('shops/:id/reactivate')
  @Audited('shop.reactivate', 'shop')
  @HttpCode(200)
  async reactivate(@Param('id', ParseUUIDPipe) id: string) {
    await this.moderation.reactivateShop(id);
    return { ok: true };
  }
}
