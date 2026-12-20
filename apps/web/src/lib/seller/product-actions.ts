'use server';

import {
  DEFAULT_LOCALE,
  isLocale,
  MAX_VARIANTS,
  productInputSchema,
  type Locale,
  type ProductInput,
} from '@eco/shared';

import { refresh } from 'next/cache';

import { redirect } from '@/i18n/navigation';
import { ApiError } from '@/lib/api-client';
import { apiAsUser, errorCode } from '@/lib/api-server';

// The API validates everything again; this action translates form data and errors.

export type ProductFormState = {
  error?:
    | 'invalid'
    | 'category'
    | 'sku'
    | 'notActive'
    | 'failed'
    | 'signedOut'
    | 'notFound';
  saved?: boolean;
};

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function formLocale(formData: FormData): Locale {
  const value = text(formData, 'locale');
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** "12.50" (AED) → 1250 fils. NaN when it isn't a number. */
function toMinor(value: string): number {
  return value ? Math.round(Number(value) * 100) : Number.NaN;
}

/** Create (no `productId`) or replace (with `productId`) one of the seller's products. */
export async function saveProduct(
  _prev: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const productId = text(formData, 'productId');
  const keys = formData
    .getAll('variantKeys')
    .filter((k): k is string => typeof k === 'string')
    .slice(0, MAX_VARIANTS);

  const variants: unknown[] = keys.map((k) => {
    const options: Record<string, string> = {};
    for (const slot of [0, 1]) {
      const name = text(formData, `v${k}-optName${slot}`);
      const value = text(formData, `v${k}-optValue${slot}`);
      if (name && value) options[name] = value;
    }
    const sku = text(formData, `v${k}-sku`);
    const id = text(formData, `v${k}-id`);
    const compare = text(formData, `v${k}-compareAt`);
    return {
      ...(id ? { id } : {}),
      ...(sku ? { sku } : {}),
      options,
      priceMinor: toMinor(text(formData, `v${k}-price`)),
      ...(compare ? { compareAtMinor: toMinor(compare) } : {}),
      stock: Number(text(formData, `v${k}-stock`) || '0'),
    };
  });

  const parsed = productInputSchema.safeParse({
    name: { en: text(formData, 'nameEn'), ar: text(formData, 'nameAr') },
    description: {
      en: text(formData, 'descriptionEn'),
      ar: text(formData, 'descriptionAr'),
    },
    categoryId: text(formData, 'categoryId'),
    brand: text(formData, 'brand') || null,
    status: text(formData, 'status'),
    variants,
  });
  if (!parsed.success) return { error: 'invalid' };
  const body: ProductInput = parsed.data;

  let savedId = productId;
  try {
    const saved = await apiAsUser<{ id: string }>(
      productId ? `/seller/products/${productId}` : '/seller/products',
      { method: productId ? 'PUT' : 'POST', body: JSON.stringify(body) },
    );
    savedId = saved.id;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { error: 'signedOut' };
    }
    if (error instanceof ApiError && error.status === 404) {
      return { error: 'notFound' };
    }
    const code = errorCode(error);
    if (code === 'INVALID_CATEGORY') return { error: 'category' };
    if (code === 'SKU_TAKEN') return { error: 'sku' };
    if (code === 'SHOP_NOT_ACTIVE' || code === 'NO_SHOP') {
      return { error: 'notActive' };
    }
    return { error: 'failed' };
  }

  // A new product goes to its page next, where photos can be added.
  if (!productId) {
    redirect({
      href: `/account/shop/products/${savedId}?created=1`,
      locale: formLocale(formData),
    });
  }
  // Re-read the product so new variants get their ids (otherwise saving twice would duplicate them).
  refresh();
  return { saved: true };
}
