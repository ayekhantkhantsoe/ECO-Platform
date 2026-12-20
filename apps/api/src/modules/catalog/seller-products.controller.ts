import { productInputSchema, type ProductInput } from '@eco/shared';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { SellerProductsService } from './seller-products.service.js';

/**
 * The signed-in seller's own products. Photos are under /products/:id/images.
 * Errors: 403 NO_SHOP | SHOP_NOT_ACTIVE, 400 INVALID_CATEGORY, 409 SKU_TAKEN.
 */
@Controller('seller/products')
export class SellerProductsController {
  constructor(private readonly products: SellerProductsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.products.list(user);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.products.get(user, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: productInputSchema }) body: ProductInput,
  ) {
    return this.products.create(user, body);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: productInputSchema }) body: ProductInput,
  ) {
    return this.products.update(user, id, body);
  }
}
