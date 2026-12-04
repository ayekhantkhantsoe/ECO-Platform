import { Module } from '@nestjs/common';

import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';

/**
 * Account cart CRUD, guest-bag pricing and guest-cart merge on sign-in
 * (decision D04, spec §4 normal purchase step 4).
 */
@Module({
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
