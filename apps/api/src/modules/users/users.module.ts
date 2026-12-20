import { Module } from '@nestjs/common';

import { AddressesController } from './addresses.controller.js';
import { AddressesService } from './addresses.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

/**
 * Accounts, profile, addresses, staff roles. Sign-in itself is Supabase Auth on the web app;
 * UsersService is exported so the global AuthGuard can load the caller's User row and role.
 */
@Module({
  controllers: [UsersController, AddressesController],
  providers: [UsersService, AddressesService],
  exports: [UsersService],
})
export class UsersModule {}
