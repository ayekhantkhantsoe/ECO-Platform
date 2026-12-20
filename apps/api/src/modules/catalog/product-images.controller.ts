import {
  imageOrderSchema,
  imageRegisterSchema,
  imageUploadRequestSchema,
  type ImageOrder,
  type ImageRegister,
  type ImageUploadRequest,
} from '@eco/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/auth/decorators.js';
import { ProductImagesService } from './product-images.service.js';

/**
 * Photos of one product, for its shop's owner and ECO staff (anyone else gets 403).
 * Customers never call these: they get the photos inside the catalog responses.
 *
 * Upload = POST upload-url → upload the file to Storage with the token → POST (register).
 * Errors: 409 IMAGE_LIMIT | IMAGE_NOT_UPLOADED, 422 IMAGE_REJECTED, 400 INVALID_IMAGE_PATH |
 * INVALID_ORDER, 503 STORAGE_NOT_CONFIGURED | STORAGE_UNAVAILABLE | STORAGE_ERROR.
 */
@Controller('products/:productId/images')
export class ProductImagesController {
  constructor(private readonly images: ProductImagesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.images.list(user, productId);
  }

  @Post('upload-url')
  @HttpCode(200)
  createUpload(
    @CurrentUser() user: AuthUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body({ schema: imageUploadRequestSchema }) body: ImageUploadRequest,
  ) {
    return this.images.createUpload(user, productId, body);
  }

  @Post()
  register(
    @CurrentUser() user: AuthUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body({ schema: imageRegisterSchema }) body: ImageRegister,
  ) {
    return this.images.register(user, productId, body);
  }

  @Put('order')
  reorder(
    @CurrentUser() user: AuthUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body({ schema: imageOrderSchema }) body: ImageOrder,
  ) {
    return this.images.reorder(user, productId, body);
  }

  @Delete(':imageId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.images.remove(user, productId, imageId);
  }
}
