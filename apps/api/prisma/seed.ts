/**
 * Demo data for local development: `pnpm db:seed` (after `pnpm db:migrate`).
 * Illustrative products/prices only (spec: all examples are illustrative). Safe to re-run:
 * categories and products are matched by slug, variants by SKU.
 */
import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

type L = { en: string; ar: string };

const CATEGORIES: {
  slug: string;
  name: L;
  parent?: string;
  position: number;
}[] = [
  { slug: 'fashion', name: { en: 'Fashion', ar: 'أزياء' }, position: 1 },
  {
    slug: 'shirts',
    name: { en: 'Shirts', ar: 'قمصان' },
    parent: 'fashion',
    position: 1,
  },
  {
    slug: 'trousers',
    name: { en: 'Trousers', ar: 'سراويل' },
    parent: 'fashion',
    position: 2,
  },
  {
    slug: 'accessories',
    name: { en: 'Accessories', ar: 'إكسسوارات' },
    position: 2,
  },
  {
    slug: 'bags',
    name: { en: 'Bags', ar: 'حقائب' },
    parent: 'accessories',
    position: 1,
  },
  { slug: 'home', name: { en: 'Home', ar: 'المنزل' }, position: 3 },
  { slug: 'gifts', name: { en: 'Gifts', ar: 'هدايا' }, position: 4 },
];

/** Demo marketplace shops (D01a). No owner: they are not tied to a real seller account. */
const SHOPS: { slug: string; name: string; description: L }[] = [
  {
    slug: 'eco-studio',
    name: 'ECO Studio',
    description: {
      en: 'Easy linen clothing for warm days.',
      ar: 'ملابس كتان مريحة للأيام الدافئة.',
    },
  },
  {
    slug: 'northfold',
    name: 'Northfold',
    description: {
      en: 'Everyday pieces made to last.',
      ar: 'قطع يومية مصنوعة لتدوم.',
    },
  },
  {
    slug: 'casa-lino',
    name: 'Casa Lino',
    description: {
      en: 'Bags and home textiles.',
      ar: 'حقائب ومنسوجات منزلية.',
    },
  },
];

type V = {
  sku: string;
  options: Record<string, string>;
  price: number;
  compareAt?: number;
  stock: number;
};
type P = {
  slug: string;
  /** Shop slug. The demo shops are named after their brand. */
  shop?: string;
  category: string;
  brand: string;
  name: L;
  description: L;
  variants: V[];
};

/** Sizes × colours → variants. Prices in fils (AED × 100). */
function grid(
  prefix: string,
  colors: string[],
  sizes: string[],
  price: number,
  stock: (c: string, s: string) => number,
  compareAt?: number,
): V[] {
  return colors.flatMap((color) =>
    sizes.map((size) => ({
      sku: `${prefix}-${color.toUpperCase()}-${size}`,
      options: { color, size },
      price,
      compareAt,
      stock: stock(color, size),
    })),
  );
}

const PRODUCTS: P[] = [
  {
    slug: 'relaxed-linen-shirt',
    category: 'shirts',
    brand: 'ECO Studio',
    name: { en: 'Relaxed linen shirt', ar: 'قميص كتان مريح' },
    description: {
      en: 'Breathable linen with a relaxed fit.',
      ar: 'كتان يسمح بمرور الهواء بقصة مريحة.',
    },
    variants: grid(
      'LSHIRT',
      ['Sand', 'Sage', 'Navy', 'White'],
      ['XS', 'S', 'M', 'L', 'XL'],
      18900,
      (c, s) => (s === 'XL' ? 0 : c === 'Navy' ? 2 : 8),
    ),
  },
  {
    slug: 'linen-camp-collar-shirt',
    category: 'shirts',
    brand: 'ECO Studio',
    name: { en: 'Linen camp-collar shirt', ar: 'قميص كتان بياقة مفتوحة' },
    description: {
      en: 'A boxy camp collar in washed linen.',
      ar: 'ياقة مفتوحة من الكتان المغسول.',
    },
    variants: grid('CAMP', ['Sand', 'Black'], ['S', 'M', 'L'], 21000, () => 6),
  },
  {
    slug: 'linen-drawstring-trousers',
    category: 'trousers',
    brand: 'ECO Studio',
    name: { en: 'Linen drawstring trousers', ar: 'سروال كتان برباط' },
    description: {
      en: 'Easy trousers with a soft drawstring waist.',
      ar: 'سروال مريح بخصر برباط ناعم.',
    },
    variants: grid(
      'LTROUSER',
      ['Sand', 'Black'],
      ['S', 'M', 'L'],
      15900,
      () => 5,
      19900,
    ),
  },
  {
    slug: 'wide-leg-trousers',
    category: 'trousers',
    brand: 'Northfold',
    name: { en: 'Wide-leg trousers', ar: 'سروال واسع' },
    description: {
      en: 'Fluid wide-leg trousers.',
      ar: 'سروال واسع بانسيابية.',
    },
    variants: grid(
      'WIDE',
      ['Black', 'Sand'],
      ['XS', 'S', 'M', 'L'],
      22000,
      (_c, s) => (s === 'M' ? 1 : 4),
    ),
  },
  {
    slug: 'everyday-canvas-tote',
    category: 'bags',
    brand: 'Casa Lino',
    name: { en: 'Everyday canvas tote', ar: 'حقيبة قماش يومية' },
    description: {
      en: 'Sturdy canvas tote for everyday carry.',
      ar: 'حقيبة قماش متينة للاستخدام اليومي.',
    },
    variants: [
      { sku: 'TOTE-SAND', options: { color: 'Sand' }, price: 18000, stock: 20 },
      {
        sku: 'TOTE-OLIVE',
        options: { color: 'Olive' },
        price: 18000,
        stock: 12,
      },
    ],
  },
  {
    slug: 'woven-tote-bag',
    category: 'bags',
    brand: 'Casa Lino',
    name: { en: 'Woven tote bag', ar: 'حقيبة منسوجة' },
    description: {
      en: 'Hand-woven palm leaf tote.',
      ar: 'حقيبة من سعف النخيل منسوجة يدويًا.',
    },
    variants: [
      {
        sku: 'WOVEN-NATURAL',
        options: { color: 'Natural' },
        price: 16500,
        stock: 1,
      },
    ],
  },
  {
    slug: 'linen-duvet-cover',
    category: 'home',
    brand: 'Casa Lino',
    name: { en: 'Stonewashed linen duvet cover', ar: 'غطاء لحاف كتان مغسول' },
    description: {
      en: 'Soft, stonewashed linen bedding.',
      ar: 'مفروشات كتان ناعمة مغسولة بالحجر.',
    },
    variants: grid(
      'DUVET',
      ['White', 'Sage'],
      ['Single', 'Double', 'King'],
      42000,
      () => 7,
    ),
  },
  {
    slug: 'ceramic-pour-over-set',
    category: 'gifts',
    brand: 'Northfold',
    name: { en: 'Ceramic pour-over set', ar: 'طقم تقطير قهوة خزفي' },
    description: {
      en: 'Dripper, carafe and two cups.',
      ar: 'مقطرة وإبريق وكوبان.',
    },
    variants: [
      {
        sku: 'POUR-WHITE',
        options: { color: 'White' },
        price: 24500,
        stock: 9,
      },
    ],
  },
  {
    slug: 'leather-slide-sandals',
    category: 'fashion',
    brand: 'Northfold',
    name: { en: 'Leather slide sandals', ar: 'صندل جلدي' },
    description: {
      en: 'Vegetable-tanned leather slides.',
      ar: 'صندل من جلد مدبوغ نباتيًا.',
    },
    variants: grid(
      'SLIDE',
      ['Tan'],
      ['40', '41', '42', '43', '44'],
      15200,
      (_c, s) => (s === '42' ? 0 : 3),
    ),
  },
];

async function main() {
  const ids = new Map<string, string>();
  for (const c of CATEGORIES) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      update: {
        name: c.name,
        position: c.position,
        parentId: c.parent ? ids.get(c.parent) : null,
      },
      create: {
        slug: c.slug,
        name: c.name,
        position: c.position,
        parentId: c.parent ? ids.get(c.parent) : null,
      },
    });
    ids.set(c.slug, row.id);
  }

  const shopIds = new Map<string, string>();
  for (const s of SHOPS) {
    const data = {
      name: s.name,
      description: s.description,
      status: 'ACTIVE' as const,
    };
    const row = await prisma.shop.upsert({
      where: { slug: s.slug },
      update: data,
      create: { slug: s.slug, ...data },
    });
    shopIds.set(s.name, row.id);
    shopIds.set(s.slug, row.id);
  }

  for (const p of PRODUCTS) {
    const shopId = shopIds.get(p.shop ?? p.brand);
    if (!shopId) throw new Error(`No demo shop for product ${p.slug}`);
    const priceFromMinor = Math.min(...p.variants.map((v) => v.price));
    const data = {
      status: 'ACTIVE' as const,
      shopId,
      categoryId: ids.get(p.category),
      brand: p.brand,
      name: p.name,
      description: p.description,
      priceFromMinor,
    };
    const product = await prisma.product.upsert({
      where: { slug: p.slug },
      update: data,
      create: { slug: p.slug, ...data },
    });
    for (const v of p.variants) {
      const variant = {
        options: v.options,
        priceMinor: v.price,
        compareAtMinor: v.compareAt ?? null,
        stock: v.stock,
      };
      await prisma.productVariant.upsert({
        where: { sku: v.sku },
        update: variant,
        create: { sku: v.sku, productId: product.id, ...variant },
      });
    }
  }
}

void main()
  .then(() => console.log('Seed complete'))
  .finally(() => prisma.$disconnect());
