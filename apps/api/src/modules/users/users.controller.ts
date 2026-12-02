import { LOCALES } from '@eco/shared';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { z } from 'zod';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { UsersService } from './users.service.js';

const profileUpdateSchema = z
  .object({
    fullName: z.string().trim().min(1).max(100),
    locale: z.enum(LOCALES),
    marketingOptIn: z.boolean(),
  })
  .partial()
  .strict();

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** The signed-in caller's profile (the row is created by AuthGuard on first sign-in). */
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.getProfile(user.id);
  }

  @Patch('me')
  update(
    @CurrentUser() user: AuthUser,
    @Body({ schema: profileUpdateSchema })
    body: z.infer<typeof profileUpdateSchema>,
  ) {
    return this.users.updateProfile(user.id, body);
  }
}
