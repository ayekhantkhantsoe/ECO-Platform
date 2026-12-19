import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MAX_PRODUCT_IMAGES, PRODUCT_IMAGE_MAX_BYTES } from '@eco/shared';

import type { AuthUser } from '../../common/auth/auth-user.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { SupabaseStorageService } from '../../storage/supabase-storage.service.js';
import {
  imageIdFromPath,
  ProductImagesService,
} from './product-images.service.js';

vi.mock('../../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

const SHOP = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '22222222-2222-4222-8222-222222222222';
const OTHER_PRODUCT = '33333333-3333-4333-8333-333333333333';
const IMG_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const IMG_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const IMG_NEW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const prefix = `shops/${SHOP}/products/${PRODUCT}/`;
const pathOf = (id: string, ext = 'jpg') => `${prefix}${id}.${ext}`;

const owner: AuthUser = {
  id: 'owner-1',
  email: null,
  phone: null,
  role: 'SELLER',
};
const stranger: AuthUser = { ...owner, id: 'someone-else', role: 'CUSTOMER' };
const staff: AuthUser = { ...owner, id: 'staff-1', role: 'STAFF' };

const stored = (id: string) => ({
  id,
  path: pathOf(id),
  url: `https://cdn/${id}.jpg`,
});

function setup(images: unknown[] = []) {
  const product = {
    findUnique: vi.fn().mockResolvedValue({
      id: PRODUCT,
      shopId: SHOP,
      images,
      shop: { ownerId: owner.id },
    }),
    update: vi.fn(),
  };
  const queryRaw = vi.fn();
  const prisma = {
    product,
    $transaction: vi.fn((fn: (tx: unknown) => unknown) =>
      fn({ product, $queryRaw: queryRaw }),
    ),
  };
  const storage = {
    bucket: 'product-images',
    createSignedUpload: vi.fn().mockResolvedValue({ token: 'tok' }),
    info: vi.fn().mockResolvedValue({ size: 1000, contentType: 'image/jpeg' }),
    remove: vi.fn().mockResolvedValue(undefined),
    publicUrl: vi.fn((path: string) => `https://cdn/${path}`),
  };
  const service = new ProductImagesService(
    prisma as unknown as PrismaService,
    storage as unknown as SupabaseStorageService,
  );
  return { service, product, queryRaw, storage };
}

/** What the last product.update call saved as Product.images. */
const saved = (product: { update: ReturnType<typeof vi.fn> }) =>
  product.update.mock.calls.at(-1)?.[0].data.images;

describe('who may manage photos', () => {
  it('lets the shop owner and ECO staff in, and nobody else', async () => {
    const { service, product } = setup([stored(IMG_A)]);
    await expect(service.list(owner, PRODUCT)).resolves.toHaveLength(1);
    await expect(service.list(staff, PRODUCT)).resolves.toHaveLength(1);
    await expect(service.list(stranger, PRODUCT)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    product.findUnique.mockResolvedValue(null);
    await expect(service.list(owner, PRODUCT)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('keeps shops with no owner (ECO-run or demo) for staff only', async () => {
    const { service, product } = setup();
    product.findUnique.mockResolvedValue({
      id: PRODUCT,
      shopId: SHOP,
      images: [],
      shop: { ownerId: null },
    });
    await expect(service.list(owner, PRODUCT)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.list(staff, PRODUCT)).resolves.toEqual([]);
  });
});

describe('ProductImagesService.createUpload', () => {
  it("issues a ticket for a file inside this product's folder", async () => {
    const { service, storage } = setup();
    const ticket = await service.createUpload(owner, PRODUCT, {
      contentType: 'image/webp',
      size: 2000,
    });
    expect(ticket.bucket).toBe('product-images');
    expect(ticket.token).toBe('tok');
    expect(ticket.path).toMatch(new RegExp(`^${prefix}[0-9a-f-]{36}\\.webp$`));
    expect(storage.createSignedUpload).toHaveBeenCalledWith(ticket.path);
  });

  it('refuses a new upload when the product already has the most photos', async () => {
    const full = Array.from({ length: MAX_PRODUCT_IMAGES }, (_, i) =>
      stored(`aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`),
    );
    const { service, storage } = setup(full);
    await expect(
      service.createUpload(owner, PRODUCT, {
        contentType: 'image/png',
        size: 10,
      }),
    ).rejects.toMatchObject({ response: { code: 'IMAGE_LIMIT' } });
    expect(storage.createSignedUpload).not.toHaveBeenCalled();
  });

  it('gives a stranger no ticket', async () => {
    const { service, storage } = setup();
    await expect(
      service.createUpload(stranger, PRODUCT, {
        contentType: 'image/png',
        size: 10,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.createSignedUpload).not.toHaveBeenCalled();
  });
});

describe('ProductImagesService.register', () => {
  it('adds an uploaded photo as the last one, with its public address', async () => {
    const { service, product, queryRaw } = setup([stored(IMG_A)]);
    const result = await service.register(owner, PRODUCT, {
      path: pathOf(IMG_NEW),
      alt: { en: ' Front view ', ar: '' },
    });

    expect(queryRaw).toHaveBeenCalled(); // the product row is locked first
    expect(result.map((i) => i.id)).toEqual([IMG_A, IMG_NEW]);
    expect(result[1]).toEqual({
      id: IMG_NEW,
      url: `https://cdn/${pathOf(IMG_NEW)}`,
      alt: { en: ' Front view ' },
    });
    expect(saved(product)[1]).toMatchObject({
      id: IMG_NEW,
      path: pathOf(IMG_NEW),
    });
  });

  it("refuses a path that isn't one of this product's upload files", async () => {
    const { service, storage } = setup();
    const foreign = `shops/${SHOP}/products/${OTHER_PRODUCT}/${IMG_NEW}.jpg`;
    for (const path of [
      foreign,
      `${prefix}${IMG_NEW}.gif`,
      `${prefix}../x/${IMG_NEW}.jpg`,
      `${prefix}not-a-uuid.jpg`,
    ]) {
      await expect(
        service.register(owner, PRODUCT, { path }),
      ).rejects.toMatchObject({ response: { code: 'INVALID_IMAGE_PATH' } });
    }
    expect(storage.info).not.toHaveBeenCalled();
  });

  it("refuses a file that wasn't uploaded", async () => {
    const { service, storage } = setup();
    storage.info.mockResolvedValue(null);
    await expect(
      service.register(owner, PRODUCT, { path: pathOf(IMG_NEW) }),
    ).rejects.toMatchObject({ response: { code: 'IMAGE_NOT_UPLOADED' } });
  });

  it('deletes and refuses a file that is too big or the wrong type', async () => {
    for (const info of [
      { size: PRODUCT_IMAGE_MAX_BYTES + 1, contentType: 'image/jpeg' },
      { size: 100, contentType: 'image/svg+xml' },
    ]) {
      const { service, storage, product } = setup();
      storage.info.mockResolvedValue(info);
      await expect(
        service.register(owner, PRODUCT, { path: pathOf(IMG_NEW) }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(storage.remove).toHaveBeenCalledWith([pathOf(IMG_NEW)]);
      expect(product.update).not.toHaveBeenCalled();
    }
  });

  it('accepts a file when Storage does not report its size or type', async () => {
    const { service, storage } = setup();
    storage.info.mockResolvedValue({ size: null, contentType: null });
    await expect(
      service.register(owner, PRODUCT, { path: pathOf(IMG_NEW) }),
    ).resolves.toHaveLength(1);
  });

  it('is safe to repeat for the same file', async () => {
    const { service } = setup([stored(IMG_NEW)]);
    const result = await service.register(owner, PRODUCT, {
      path: pathOf(IMG_NEW),
    });
    expect(result).toHaveLength(1);
  });

  it('deletes the file when the product filled up in the meantime', async () => {
    const full = Array.from({ length: MAX_PRODUCT_IMAGES }, (_, i) =>
      stored(`aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`),
    );
    const { service, storage, product } = setup(full);
    await expect(
      service.register(owner, PRODUCT, { path: pathOf(IMG_NEW) }),
    ).rejects.toMatchObject({ response: { code: 'IMAGE_LIMIT' } });
    expect(storage.remove).toHaveBeenCalledWith([pathOf(IMG_NEW)]);
    expect(product.update).not.toHaveBeenCalled();
  });
});

describe('ProductImagesService.reorder', () => {
  it('puts the chosen photo first', async () => {
    const { service, product } = setup([stored(IMG_A), stored(IMG_B)]);
    const result = await service.reorder(owner, PRODUCT, {
      ids: [IMG_B, IMG_A],
    });
    expect(result.map((i) => i.id)).toEqual([IMG_B, IMG_A]);
    expect(saved(product).map((i: { id: string }) => i.id)).toEqual([
      IMG_B,
      IMG_A,
    ]);
  });

  it('refuses a list that is not exactly the current photos', async () => {
    const { service, product } = setup([stored(IMG_A), stored(IMG_B)]);
    for (const ids of [[IMG_A], [IMG_A, IMG_A], [IMG_A, IMG_NEW]]) {
      await expect(
        service.reorder(owner, PRODUCT, { ids }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(product.update).not.toHaveBeenCalled();
  });
});

describe('ProductImagesService.remove', () => {
  it('takes the photo off the product and deletes its file', async () => {
    const { service, product, storage } = setup([stored(IMG_A), stored(IMG_B)]);
    const result = await service.remove(owner, PRODUCT, IMG_A);
    expect(result.map((i) => i.id)).toEqual([IMG_B]);
    expect(saved(product)).toHaveLength(1);
    expect(storage.remove).toHaveBeenCalledWith([pathOf(IMG_A)]);
  });

  it('404s an unknown photo', async () => {
    const { service } = setup([stored(IMG_A)]);
    await expect(
      service.remove(owner, PRODUCT, IMG_NEW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("still succeeds when Storage can't delete the file", async () => {
    const { service, storage } = setup([stored(IMG_A)]);
    storage.remove.mockRejectedValue(new Error('storage down'));
    await expect(service.remove(owner, PRODUCT, IMG_A)).resolves.toEqual([]);
  });
});

describe('imageIdFromPath', () => {
  it("returns the photo id only for this product's own files", () => {
    expect(imageIdFromPath(SHOP, PRODUCT, pathOf(IMG_A, 'png'))).toBe(IMG_A);
    expect(imageIdFromPath(SHOP, PRODUCT, pathOf(IMG_A.toUpperCase()))).toBe(
      IMG_A,
    );
    expect(imageIdFromPath(SHOP, OTHER_PRODUCT, pathOf(IMG_A))).toBeNull();
    expect(
      imageIdFromPath(SHOP, PRODUCT, `${prefix}sub/${IMG_A}.jpg`),
    ).toBeNull();
  });
});
