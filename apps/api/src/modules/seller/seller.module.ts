import { Module } from '@nestjs/common';

import {
  AdminSellerController,
  SellerController,
} from './seller.controller.js';
import { SellerService } from './seller.service.js';
import { ShopSettingsController } from './shop-settings.controller.js';

/** Seller applications: customers apply, staff approve (marketplace D01a). */
@Module({
  controllers: [
    SellerController,
    AdminSellerController,
    ShopSettingsController,
  ],
  providers: [SellerService],
})
export class SellerModule {}
