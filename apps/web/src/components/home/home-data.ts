import { cache } from 'react';

import { getProducts } from '@/lib/catalog-api';

/** The newest in-stock products. Hero and rail share one request per page render. */
export const getNewest = cache(() =>
  getProducts({
    size: [],
    color: [],
    brand: [],
    inStock: true,
    sort: 'newest',
    page: 1,
  }),
);
