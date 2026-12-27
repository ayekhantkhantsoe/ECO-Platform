import { Controller, Get, Query } from '@nestjs/common';

import { Roles } from '../../common/auth/decorators.js';
import { AdminService } from './admin.service.js';

/** Staff only. */
@Controller('admin')
@Roles('STAFF', 'ADMIN')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('audit')
  audit() {
    return this.admin.audit();
  }

  @Get('refunds')
  refunds() {
    return this.admin.refunds();
  }

  @Get('customers')
  customers(@Query('q') q?: string) {
    return this.admin.customers(q?.slice(0, 100));
  }
}
