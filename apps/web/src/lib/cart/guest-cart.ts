import {
  guestCartSchema,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  type CartLineInput,
} from '@eco/shared';

/**
 * The guest bag, kept on this device (decision D04). Only variant ids, quantities and the
 * price seen when adding are stored; the API prices it again every time (POST /cart/quote).
 */
const KEY = 'eco.bag.v1';

export type GuestLine = CartLineInput & { savedForLater: boolean };

export function readGuestBag(): GuestLine[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = guestCartSchema.safeParse(JSON.parse(raw));
    return parsed.success
      ? parsed.data.items.map((l) => ({
          ...l,
          savedForLater: l.savedForLater ?? false,
        }))
      : [];
  } catch {
    // Storage can be blocked (private mode, settings). The bag then lives for this page only.
    return [];
  }
}

export function writeGuestBag(items: GuestLine[]): void {
  try {
    if (items.length)
      window.localStorage.setItem(KEY, JSON.stringify({ items }));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* see readGuestBag */
  }
}

export function clearGuestBag(): void {
  writeGuestBag([]);
}

/** Pure helpers, so the rules are the same as the API's and easy to test. */
export function addLine(
  items: GuestLine[],
  variantId: string,
  quantity: number,
  priceMinor?: number,
): GuestLine[] {
  const existing = items.find((l) => l.variantId === variantId);
  if (existing) {
    return items.map((l) =>
      l.variantId === variantId
        ? {
            ...l,
            quantity: Math.min(
              (l.savedForLater ? 0 : l.quantity) + quantity,
              MAX_LINE_QUANTITY,
            ),
            savedForLater: false,
          }
        : l,
    );
  }
  if (items.length >= MAX_CART_LINES) return items;
  return [
    ...items,
    {
      variantId,
      quantity: Math.min(quantity, MAX_LINE_QUANTITY),
      savedForLater: false,
      addedPriceMinor: priceMinor,
    },
  ];
}

export function updateLine(
  items: GuestLine[],
  variantId: string,
  change: { quantity?: number; savedForLater?: boolean },
): GuestLine[] {
  return items.map((l) =>
    l.variantId === variantId ? { ...l, ...change } : l,
  );
}

export function removeLine(items: GuestLine[], variantId: string): GuestLine[] {
  return items.filter((l) => l.variantId !== variantId);
}

export const GUEST_BAG_KEY = KEY;
