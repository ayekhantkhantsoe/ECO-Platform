import { Module } from '@nestjs/common';

import {
  AdminSellerController,
  SellerController,
} from './seller.controller.js';
import { SellerService } from './seller.service.js';

/** Seller applications: customers apply, staff approve (marketplace D01a). */
@Module({
  controllers: [SellerController, AdminSellerController],
  providers: [SellerService],
})
export class SellerModule {}
