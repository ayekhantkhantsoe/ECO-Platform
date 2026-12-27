import {
  DELIVERY_FEE_MINOR,
  shopSettingsSchema,
  type ShopSettingsInput,
  type ShopSettingsView,
} from '@eco/shared';
import { Body, Controller, ForbiddenException, Get, Put } from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const SELECT = {
  name: true,
  deliveryFeeMinor: true,
  freeDeliveryOverMinor: true,
} as const;

/** The shop owner's own delivery settings (M3). Error: 403 NO_SHOP. */
@Controller('seller/shop/settings')
export class ShopSettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser): Promise<ShopSettingsView> {
    const shop = await this.prisma.shop.findUnique({
      where: { ownerId: user.id },
      select: SELECT,
    });
    if (!shop) throw new ForbiddenException({ code: 'NO_SHOP' });
    return view(shop);
  }

  /** New orders use these; orders already placed keep the fee they were charged. */
  @Put()
  async save(
    @CurrentUser() user: AuthUser,
    @Body({ schema: shopSettingsSchema }) body: ShopSettingsInput,
  ): Promise<ShopSettingsView> {
    const { count } = await this.prisma.shop.updateMany({
      where: { ownerId: user.id },
      data: body,
    });
    if (count === 0) throw new ForbiddenException({ code: 'NO_SHOP' });
    return this.get(user);
  }
}

function view(shop: {
  name: string;
  deliveryFeeMinor: number | null;
  freeDeliveryOverMinor: number | null;
}): ShopSettingsView {
  return {
    shopName: shop.name,
    deliveryFeeMinor: shop.deliveryFeeMinor ?? DELIVERY_FEE_MINOR,
    freeDeliveryOverMinor: shop.freeDeliveryOverMinor,
  };
}
