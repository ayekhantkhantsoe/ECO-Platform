import { Global, Module } from '@nestjs/common';

import { EmailService } from './email.service.js';

/** Outgoing email, available to every module. */
@Global()
@Module({
  providers: [EmailService],
  exports: [EmailService],
})
export class NotificationsModule {}
