import {
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  productImagePrefix,
  type ImageOrder,
  type ImageRegister,
  type ImageUploadRequest,
  type ImageUploadTicket,
  type ManagedImage,
} from '@eco/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import type { AuthUser } from '../../common/auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SupabaseStorageService } from '../../storage/supabase-storage.service.js';
import { asLocalized } from './catalog.service.js';

/** One entry of Product.images as this service writes it. Older entries may lack id/path. */
type StoredImage = {
  id?: string;
  path?: string;
  url: string;
  alt?: Record<string, string>;
};

/** `<uuid>.<jpg|png|webp>` — the last part of a path this service handed out. */
const FILE_NAME =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|png|webp)$/i;

/**
 * Product photos, managed by the product's shop owner (or ECO staff). Photo files live in a
 * public Supabase Storage bucket; Product.images keeps `{ id, path, url, alt }` per photo,
 * first = cover. See packages/shared/src/product-images.ts for the 3-step upload flow.
 */
@Injectable()
export class ProductImagesService {
  private readonly log = new Logger(ProductImagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SupabaseStorageService,
  ) {}

  async list(user: AuthUser, productId: string): Promise<ManagedImage[]> {
    const product = await this.authorize(user, productId);
    return toManaged(readStored(product.images));
  }

  /** Step 1: a one-time upload ticket for one file. Nothing is saved on the product yet. */
  async createUpload(
    user: AuthUser,
    productId: string,
    request: ImageUploadRequest,
  ): Promise<ImageUploadTicket> {
    const product = await this.authorize(user, productId);
    if (readStored(product.images).length >= MAX_PRODUCT_IMAGES) {
      throw new ConflictException({
        code: 'IMAGE_LIMIT',
        max: MAX_PRODUCT_IMAGES,
      });
    }
    const path =
      productImagePrefix(product.shopId, product.id) +
      `${randomUUID()}.${PRODUCT_IMAGE_TYPES[request.contentType]}`;
    const { token } = await this.storage.createSignedUpload(path);
    return { bucket: this.storage.bucket, path, token };
  }

  /**
   * Step 3: the file is uploaded; check it and add it to the product. Safe to repeat for the
   * same file. A file that breaks the rules is deleted from Storage again.
   */
  async register(
    user: AuthUser,
    productId: string,
    body: ImageRegister,
  ): Promise<ManagedImage[]> {
    const product = await this.authorize(user, productId);
    const id = imageIdFromPath(product.shopId, product.id, body.path);
    if (!id) throw new BadRequestException({ code: 'INVALID_IMAGE_PATH' });

    const info = await this.storage.info(body.path);
    if (!info) throw new ConflictException({ code: 'IMAGE_NOT_UPLOADED' });
    // The bucket enforces these too; this catches a bucket that was set up too loosely.
    const tooBig = info.size !== null && info.size > PRODUCT_IMAGE_MAX_BYTES;
    const wrongType =
      info.contentType !== null && !(info.contentType in PRODUCT_IMAGE_TYPES);
    if (tooBig || wrongType) {
      await this.discard(body.path);
      throw new UnprocessableEntityException({ code: 'IMAGE_REJECTED' });
    }

    const url = this.storage.publicUrl(body.path);
    const alt = cleanAlt(body.alt);
    try {
      return await this.mutate(productId, (images) => {
        if (images.some((image) => image.id === id)) {
          return { images, result: toManaged(images) };
        }
        if (images.length >= MAX_PRODUCT_IMAGES) {
          throw new ConflictException({
            code: 'IMAGE_LIMIT',
            max: MAX_PRODUCT_IMAGES,
          });
        }
        const next = [
          ...images,
          { id, path: body.path, url, ...(alt ? { alt } : {}) },
        ];
        return { images: next, result: toManaged(next) };
      });
    } catch (error) {
      if (error instanceof ConflictException) await this.discard(body.path);
      throw error;
    }
  }

  /** The first id becomes the cover. `ids` must be exactly the product's current photos. */
  async reorder(
    user: AuthUser,
    productId: string,
    body: ImageOrder,
  ): Promise<ManagedImage[]> {
    await this.authorize(user, productId);
    return this.mutate(productId, (images) => {
      const known = images.filter((image) => image.id);
      const same =
        new Set(body.ids).size === body.ids.length &&
        body.ids.length === known.length &&
        body.ids.every((id) => known.some((image) => image.id === id));
      if (!same) throw new BadRequestException({ code: 'INVALID_ORDER' });
      const ordered = body.ids.map((id) =>
        known.find((image) => image.id === id)!,
      );
      // Entries without an id (not made by this service) keep their place after the others.
      const next = [...ordered, ...images.filter((image) => !image.id)];
      return { images: next, result: toManaged(next) };
    });
  }

  async remove(
    user: AuthUser,
    productId: string,
    imageId: string,
  ): Promise<ManagedImage[]> {
    await this.authorize(user, productId);
    const { images, path } = await this.mutate(productId, (current) => {
      const target = current.find((image) => image.id === imageId);
      if (!target) throw new NotFoundException();
      const next = current.filter((image) => image !== target);
      return {
        images: next,
        result: { images: toManaged(next), path: target.path },
      };
    });
    // The photo is already off the product; a failed delete only leaves an unused file.
    if (path) await this.discard(path);
    return images;
  }

  // ── internals ─────────────────────────────────────────────────────

  /** The caller must own the product's shop, or be ECO staff. */
  private async authorize(user: AuthUser, productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        shopId: true,
        images: true,
        shop: { select: { ownerId: true } },
      },
    });
    if (!product) throw new NotFoundException();
    const staff = user.role === 'STAFF' || user.role === 'ADMIN';
    if (!staff && product.shop.ownerId !== user.id) {
      throw new ForbiddenException();
    }
    return product;
  }

  /**
   * Changes a product's photo list. The product row is locked first, so two photos added at
   * the same moment can't overwrite each other.
   */
  private mutate<T>(
    productId: string,
    change: (images: StoredImage[]) => { images: StoredImage[]; result: T },
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId}::uuid FOR UPDATE`;
      const row = await tx.product.findUnique({
        where: { id: productId },
        select: { images: true },
      });
      if (!row) throw new NotFoundException();
      const { images, result } = change(readStored(row.images));
      await tx.product.update({
        where: { id: productId },
        data: { images: images as unknown as Prisma.InputJsonValue },
      });
      return result;
    });
  }

  private async discard(path: string): Promise<void> {
    try {
      await this.storage.remove([path]);
    } catch (error) {
      this.log.warn(`Could not delete ${path} from Storage: ${String(error)}`);
    }
  }
}

/** The photo's id when `path` is a file this product's upload step could have issued. */
export function imageIdFromPath(
  shopId: string,
  productId: string,
  path: string,
): string | null {
  const prefix = productImagePrefix(shopId, productId);
  if (!path.startsWith(prefix)) return null;
  const match = FILE_NAME.exec(path.slice(prefix.length));
  return match ? match[1].toLowerCase() : null;
}

function readStored(value: unknown): StoredImage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): StoredImage[] => {
    if (!item || typeof item !== 'object') return [];
    const { id, path, url, alt } = item as Record<string, unknown>;
    if (typeof url !== 'string') return [];
    return [
      {
        url,
        ...(typeof id === 'string' ? { id } : {}),
        ...(typeof path === 'string' ? { path } : {}),
        ...(alt && typeof alt === 'object' ? { alt: asLocalized(alt) } : {}),
      },
    ];
  });
}

function toManaged(images: StoredImage[]): ManagedImage[] {
  return images.flatMap((image) =>
    image.id ? [{ id: image.id, url: image.url, alt: image.alt ?? {} }] : [],
  );
}

function cleanAlt(
  alt: Record<string, string> | undefined,
): Record<string, string> | undefined {
  const entries = Object.entries(alt ?? {}).filter(([, text]) => text);
  return entries.length ? Object.fromEntries(entries) : undefined;
}
