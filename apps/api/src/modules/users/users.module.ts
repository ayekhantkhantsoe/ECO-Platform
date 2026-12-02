import { Module } from '@nestjs/common';

import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

/**
 * Accounts, profile, addresses, staff roles. Sign-in itself is Supabase Auth on the web app;
 * UsersService is exported so the global AuthGuard can load the caller's User row and role.
 */
@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
