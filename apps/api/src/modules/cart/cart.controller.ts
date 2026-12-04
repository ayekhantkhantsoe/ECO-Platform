import {
  guestCartSchema,
  MAX_LINE_QUANTITY,
  type GuestCart,
} from '@eco/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { z } from 'zod';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser, Public } from '../../common/auth/decorators.js';
import { CartService } from './cart.service.js';

const addSchema = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY).default(1),
});

const updateSchema = z
  .object({
    quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
    savedForLater: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => v.quantity !== undefined || v.savedForLater !== undefined);

/**
 * Bag endpoints. Every response is the whole bag (CartView), so the web app never adds up
 * prices itself. Errors: 409 { code: 'VARIANT_UNAVAILABLE' | 'NOT_ENOUGH_STOCK' | 'CART_FULL' }.
 */
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  /** Prices a guest bag kept on the device. Stores nothing. */
  @Public()
  @Post('quote')
  @HttpCode(200)
  quote(@Body({ schema: guestCartSchema }) body: GuestCart) {
    return this.cart.quote(body.items);
  }

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.cart.get(user.id);
  }

  @Post('items')
  @HttpCode(200)
  add(
    @CurrentUser() user: AuthUser,
    @Body({ schema: addSchema }) body: z.infer<typeof addSchema>,
  ) {
    return this.cart.add(user.id, body.variantId, body.quantity);
  }

  @Patch('items/:variantId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>,
  ) {
    return this.cart.update(user.id, variantId, body);
  }

  @Delete('items/:variantId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.cart.remove(user.id, variantId);
  }

  /** Called once right after sign-in with the bag from the device (A9). */
  @Post('merge')
  @HttpCode(200)
  merge(
    @CurrentUser() user: AuthUser,
    @Body({ schema: guestCartSchema }) body: GuestCart,
  ) {
    return this.cart.merge(user.id, body.items);
  }
}
