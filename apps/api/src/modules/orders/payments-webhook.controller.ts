import type { RawBodyRequest } from '@nestjs/common';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser, Public } from '../../common/auth/decorators.js';
import { OrderPayments } from './order-payments.js';

@Controller()
export class PaymentsWebhookController {
  constructor(private readonly payments: OrderPayments) {}

  /** Which ways to pay are switched on. */
  @Get('payments/options')
  options() {
    return this.payments.options();
  }

  /** Card payment: the address of the hosted page. Errors: 409 INVALID_STATE / EXPIRED. */
  @Post('orders/:id/checkout-session')
  @HttpCode(200)
  checkout(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { locale?: string } | undefined,
  ) {
    return this.payments.startCheckout(user.id, id, body?.locale ?? 'en');
  }

  /**
   * The provider's webhook is the only thing that can mark an order paid. The signature is
   * checked against the raw request body; anything not genuine is a 400.
   */
  @Public()
  @Post('payments/webhooks/stripe')
  @HttpCode(200)
  async stripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!req.rawBody || !signature) throw new BadRequestException();
    let event;
    try {
      event = this.payments.parse(req.rawBody, signature);
    } catch (error) {
      if (error instanceof Error && error.name === 'NotImplementedException') {
        throw error;
      }
      throw new BadRequestException('Invalid webhook');
    }
    await this.payments.handle(event);
    return { received: true };
  }
}
