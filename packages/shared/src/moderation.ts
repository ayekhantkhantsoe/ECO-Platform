import { z } from 'zod';

import type { Localized } from './catalog-types.js';

/** Staff must give a reason; the seller sees it. */
export const moderationReasonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type ModerationReason = z.infer<typeof moderationReasonSchema>;

/** A product as staff see it (any shop, any status). */
export type AdminProductRow = {
  id: string;
  slug: string;
  name: Localized;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  priceFromMinor: number;
  cover: string | null;
  shop: { id: string; name: string; status: AdminShopStatus };
  /** Set while staff keep the product hidden. */
  hiddenAt: string | null;
  hiddenReason: string | null;
};

export type AdminShopStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';

/** A shop as staff see it. */
export type AdminShopRow = {
  id: string;
  slug: string;
  name: string;
  status: AdminShopStatus;
  suspendedReason: string | null;
  owner: { email: string | null; fullName: string | null } | null;
  productCount: number;
  createdAt: string;
};
