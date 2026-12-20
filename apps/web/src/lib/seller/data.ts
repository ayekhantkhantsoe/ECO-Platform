import 'server-only';

import type {
  SellerApplicationReview,
  SellerApplicationView,
  SellerProductDetail,
  SellerProductRow,
} from '@eco/shared';

import { apiAsUser } from '@/lib/api-server';

/** The signed-in user's seller application, or null if they haven't applied. */
export async function getMyApplication(): Promise<SellerApplicationView | null> {
  // The API answers an empty body (not JSON) when there is none.
  const body = await apiAsUser<SellerApplicationView | ''>(
    '/seller/application',
  );
  return body || null;
}

/** Staff: applications waiting for a decision, oldest first. */
export function getPendingApplications(): Promise<SellerApplicationReview[]> {
  return apiAsUser<SellerApplicationReview[]>(
    '/admin/seller-applications?status=PENDING',
  );
}

/** The signed-in seller's products, newest first. */
export function getMyProducts(): Promise<SellerProductRow[]> {
  return apiAsUser<SellerProductRow[]>('/seller/products');
}

export function getMyProduct(id: string): Promise<SellerProductDetail> {
  return apiAsUser<SellerProductDetail>(`/seller/products/${id}`);
}
