import { z } from 'zod';

import { DELIVERY_FEE_MINOR } from './orders.js';

/** The highest delivery fee a shop may charge (AED 100). */
export const MAX_DELIVERY_FEE_MINOR = 10_000;
/** The highest free-delivery threshold a shop may set (AED 100,000). */
export const MAX_FREE_DELIVERY_OVER_MINOR = 10_000_000;

export type DeliverySettings = {
  /** Null = the platform default. */
  deliveryFeeMinor: number | null;
  /** Null = delivery is never free. */
  freeDeliveryOverMinor: number | null;
};

/** What one shop charges to deliver an order with this subtotal (M3). */
export function deliveryFeeFor(
  settings: DeliverySettings,
  subtotalMinor: number,
): number {
  const free = settings.freeDeliveryOverMinor;
  if (free !== null && subtotalMinor >= free) return 0;
  return settings.deliveryFeeMinor ?? DELIVERY_FEE_MINOR;
}

export const shopSettingsSchema = z.object({
  deliveryFeeMinor: z.number().int().min(0).max(MAX_DELIVERY_FEE_MINOR),
  freeDeliveryOverMinor: z
    .number()
    .int()
    .min(100)
    .max(MAX_FREE_DELIVERY_OVER_MINOR)
    .nullable(),
});
export type ShopSettingsInput = z.infer<typeof shopSettingsSchema>;

export type ShopSettingsView = {
  shopName: string;
  /** The fee in force: the shop's own, or the platform default. */
  deliveryFeeMinor: number;
  freeDeliveryOverMinor: number | null;
};
