import { describe, expect, it } from 'vitest';

import {
  imageRegisterSchema,
  imageUploadRequestSchema,
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGE_MAX_BYTES,
  productImagePrefix,
} from './product-images.js';

describe('imageUploadRequestSchema', () => {
  it('accepts JPEG, PNG and WebP up to the size limit', () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(
        imageUploadRequestSchema.safeParse({
          contentType,
          size: PRODUCT_IMAGE_MAX_BYTES,
        }).success,
      ).toBe(true);
    }
  });

  it('refuses other types, empty files and files over the limit', () => {
    for (const body of [
      { contentType: 'image/gif', size: 100 },
      { contentType: 'image/svg+xml', size: 100 },
      { contentType: 'image/png', size: 0 },
      { contentType: 'image/png', size: PRODUCT_IMAGE_MAX_BYTES + 1 },
    ]) {
      expect(imageUploadRequestSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe('product image rules', () => {
  it("keeps each product's photos in its own folder", () => {
    expect(productImagePrefix('s', 'p')).toBe('shops/s/products/p/');
    expect(MAX_PRODUCT_IMAGES).toBe(8);
  });

  it('requires a path to register a photo', () => {
    expect(imageRegisterSchema.safeParse({}).success).toBe(false);
    expect(imageRegisterSchema.safeParse({ path: 'a/b.jpg' }).success).toBe(
      true,
    );
  });
});
