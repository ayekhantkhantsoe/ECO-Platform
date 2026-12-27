import { Module } from '@nestjs/common';

import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { OrderEmails } from './order-emails.js';
import { OrderPayments } from './order-payments.js';
import { PaymentsWebhookController } from './payments-webhook.controller.js';
import { OrdersExpiryJob } from './orders-expiry.job.js';
import {
  OrdersController,
  SellerOrdersController,
} from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { SellerCancelService } from './seller-cancel.service.js';

/**
 * Orders, receipts, separate payment/fulfillment status, and F09 'Add to This Order' adjustments (never edit the old receipt).
 * Also: the sweep that cancels unpaid orders, order emails, and the staff view of orders.
 */
@Module({
  imports: [PaymentsModule],
  controllers: [
    PaymentsWebhookController,
    OrdersController,
    SellerOrdersController,
    AdminOrdersController,
  ],
  providers: [
    OrdersService,
    OrderEmails,
    OrderPayments,
    OrdersExpiryJob,
    AdminOrdersService,
    SellerCancelService,
  ],
})
export class OrdersModule {}
