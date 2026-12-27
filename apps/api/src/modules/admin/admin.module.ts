import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { AuditInterceptor } from './audit.js';

/** Staff read views, and the audit log of staff actions (routes marked @Audited). */
@Module({
  controllers: [AdminController],
  providers: [
    AdminService,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AdminModule {}
