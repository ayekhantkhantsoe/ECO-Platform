import { cancelShopOrderSchema, type CancelShopOrderInput } from '@eco/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { OrdersService } from './orders.service.js';
import { SellerCancelService } from './seller-cancel.service.js';

/** The caller's own orders. Anyone else's order is a 404. Errors: 409 INVALID_STATE. */
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orders.list(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(user.id, id);
  }

  /** Development payment stand-in (403 DISABLED in production). */
  @Post(':id/test-pay')
  @HttpCode(200)
  async testPay(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.orders.testPay(user.id, id);
    return { ok: true };
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.orders.cancelUnpaid(user.id, id);
    return { ok: true };
  }
}

/** The seller's view of orders for their own shop. Errors: 403 NO_SHOP, 409 INVALID_STATE. */
@Controller('seller/orders')
export class SellerOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly cancellations: SellerCancelService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orders.sellerList(user.id);
  }

  @Post(':id/advance')
  @HttpCode(200)
  async advance(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.orders.advance(user.id, id);
    return { ok: true };
  }

  /** Cancel before shipping: full refund and the items go back on sale. 502 REFUND_FAILED. */
  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: cancelShopOrderSchema }) body: CancelShopOrderInput,
  ) {
    await this.cancellations.cancel(user.id, id, body.reason);
    return { ok: true };
  }
}
