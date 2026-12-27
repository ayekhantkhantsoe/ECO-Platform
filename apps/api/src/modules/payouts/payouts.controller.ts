import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { PayoutsService } from './payouts.service.js';

/** The shop owner's payouts. Errors: 403 NO_SHOP, 409 SHOP_NOT_ACTIVE, 502 PAYOUT_SETUP_FAILED. */
@Controller('seller/shop/payouts')
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser) {
    return this.payouts.overview(user.id);
  }

  @Post('onboarding')
  @HttpCode(200)
  onboarding(
    @CurrentUser() user: AuthUser,
    @Body() body: { locale?: string } | undefined,
  ) {
    return this.payouts.startOnboarding(
      user.id,
      user.email ?? undefined,
      body?.locale ?? 'en',
    );
  }
}
