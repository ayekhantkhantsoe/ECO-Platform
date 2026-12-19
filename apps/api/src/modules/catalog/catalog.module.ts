import { Module } from '@nestjs/common';

import { StorageModule } from '../../storage/storage.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductImagesService } from './product-images.service.js';

/** Shops' categories, products, variants, stock and product photos. */
@Module({
  imports: [StorageModule],
  controllers: [CatalogController, ProductImagesController],
  providers: [CatalogService, ProductImagesService],
  exports: [CatalogService],
})
export class CatalogModule {}
