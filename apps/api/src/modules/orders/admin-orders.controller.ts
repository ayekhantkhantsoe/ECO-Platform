import { PAYMENT_STATUSES, type PaymentStatus } from '@eco/shared';
import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';

import { Roles } from '../../common/auth/decorators.js';
import { AdminOrdersService } from './admin-orders.service.js';

/** Staff: every order, with search by order number or customer. */
@Controller('admin/orders')
@Roles('STAFF', 'ADMIN')
export class AdminOrdersController {
  constructor(private readonly orders: AdminOrdersService) {}

  @Get()
  list(
    @Query('q') q?: string,
    @Query('payment') payment?: string,
    @Query('page') page?: string,
  ) {
    if (payment && !(PAYMENT_STATUSES as readonly string[]).includes(payment)) {
      throw new BadRequestException();
    }
    const pageNumber = page === undefined ? 1 : Number(page);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 1000) {
      throw new BadRequestException();
    }
    return this.orders.list({
      q: q?.slice(0, 100),
      payment: payment as PaymentStatus | undefined,
      page: pageNumber,
    });
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(id);
  }
}
