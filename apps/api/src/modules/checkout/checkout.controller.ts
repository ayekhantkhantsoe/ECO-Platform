import { checkoutInputSchema, type CheckoutInput } from '@eco/shared';
import { Body, Controller, Get, Post } from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { CheckoutService } from './checkout.service.js';

/**
 * Ordinary bag checkout (S5). Errors: 409 EMPTY_CART | CART_CHANGED | PRICE_CHANGED
 * (with the new totalMinor) | NOT_DELIVERABLE, 400 BELOW_MINIMUM, 404 unknown address.
 */
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  /** What the customer would pay now. */
  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.checkout.summary(user.id);
  }

  /** Place the order (idempotent per idempotencyKey). Payment is the next step. */
  @Post()
  place(
    @CurrentUser() user: AuthUser,
    @Body({ schema: checkoutInputSchema }) body: CheckoutInput,
  ) {
    return this.checkout.place(user.id, body);
  }
}
