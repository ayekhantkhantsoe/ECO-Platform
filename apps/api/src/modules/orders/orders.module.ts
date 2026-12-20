import { Module } from '@nestjs/common';

import {
  OrdersController,
  SellerOrdersController,
} from './orders.controller.js';
import { OrdersService } from './orders.service.js';

/**
 * Orders, receipts, separate payment/fulfillment status, and F09 'Add to This Order' adjustments (never edit the old receipt).
 */
@Module({
  controllers: [OrdersController, SellerOrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
