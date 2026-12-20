import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { z } from 'zod';

import { Public } from '../../common/auth/decorators.js';
import { listQuerySchema, type ListQuery } from './catalog.schemas.js';
import { CatalogService } from './catalog.service.js';

const slugSchema = z.string().regex(/^[a-z0-9-]{1,120}$/);

/** Public catalog reads — guests can browse (decision D04). Staff writes live under /admin later. */
@Public()
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  categories() {
    return this.catalog.categoryTree();
  }

  /**
   * Search and category lists (C1–C3):
   * ?q=&category=&shop=&priceMin=&priceMax=(fils)&size=&color=&brand=&inStock=true&sort=&page=
   */
  @Get('products')
  listProducts(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.catalog.listProducts(query);
  }

  @Get('products/:slug')
  async getProduct(@Param('slug', { schema: slugSchema }) slug: string) {
    const product = await this.catalog.findBySlug(slug);
    if (!product) throw new NotFoundException();
    return product;
  }
}
