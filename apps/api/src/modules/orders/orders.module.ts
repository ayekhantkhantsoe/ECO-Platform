import { Module } from '@nestjs/common';

import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { OrderEmails } from './order-emails.js';
import { OrdersExpiryJob } from './orders-expiry.job.js';
import {
  OrdersController,
  SellerOrdersController,
} from './orders.controller.js';
import { OrdersService } from './orders.service.js';

/**
 * Orders, receipts, separate payment/fulfillment status, and F09 'Add to This Order' adjustments (never edit the old receipt).
 * Also: the sweep that cancels unpaid orders, order emails, and the staff view of orders.
 */
@Module({
  controllers: [
    OrdersController,
    SellerOrdersController,
    AdminOrdersController,
  ],
  providers: [OrdersService, OrderEmails, OrdersExpiryJob, AdminOrdersService],
})
export class OrdersModule {}
