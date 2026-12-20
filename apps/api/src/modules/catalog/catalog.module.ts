import { Module } from '@nestjs/common';

import { StorageModule } from '../../storage/storage.module.js';
import { AdminModerationController } from './admin-moderation.controller.js';
import { AdminModerationService } from './admin-moderation.service.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { SellerProductsController } from './seller-products.controller.js';
import { SellerProductsService } from './seller-products.service.js';
import { ProductImagesService } from './product-images.service.js';

/** Shops' categories, products, variants, stock and product photos. */
@Module({
  imports: [StorageModule],
  controllers: [
    CatalogController,
    ProductImagesController,
    SellerProductsController,
    AdminModerationController,
  ],
  providers: [
    CatalogService,
    ProductImagesService,
    SellerProductsService,
    AdminModerationService,
  ],
  exports: [CatalogService],
})
export class CatalogModule {}
