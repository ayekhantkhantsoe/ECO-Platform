'use client';

import type { CartView, MergeReport } from '@eco/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { api, ApiError } from '@/lib/api-client';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

import {
  addLine,
  clearGuestBag,
  GUEST_BAG_KEY,
  readGuestBag,
  removeLine,
  updateLine,
  writeGuestBag,
  type GuestLine,
} from './guest-cart';

/** Error codes the bag UI knows how to explain (messages `bag.errors.*`). */
export type BagError =
  | 'VARIANT_UNAVAILABLE'
  | 'NOT_ENOUGH_STOCK'
  | 'CART_FULL'
  | 'OWN_PRODUCT'
  | 'NETWORK';

type Result = { ok: true } | { ok: false; error: BagError };

type CartState = {
  status: 'loading' | 'ready' | 'error';
  /** Guests keep the bag on this device; signed-in customers have it on their account. */
  mode: 'guest' | 'account';
  cart: CartView | null;
  /** What happened to the device bag at sign-in (A9). Shown once on the bag page. */
  merge: MergeReport | null;
  add: (
    variantId: string,
    quantity: number,
    priceMinor?: number,
  ) => Promise<Result>;
  setQuantity: (variantId: string, quantity: number) => Promise<Result>;
  setSaved: (variantId: string, savedForLater: boolean) => Promise<Result>;
  remove: (variantId: string) => Promise<Result>;
  dismissMerge: () => void;
  reload: () => void;
};

const CartContext = createContext<CartState | null>(null);
const MERGE_KEY = 'eco.bag.merge';

const EMPTY: CartView = {
  lines: [],
  groups: [],
  itemCount: 0,
  subtotal: { amountMinor: 0, currency: 'AED' },
  vatIncluded: { amountMinor: 0, currency: 'AED' },
};

/**
 * One bag for the whole app. Guests: lines in localStorage, priced by POST /cart/quote.
 * Signed in: the account bag through the API. On sign-in the device bag is merged once
 * (POST /cart/merge) and cleared from the device.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<CartState['status']>('loading');
  const [mode, setMode] = useState<CartState['mode']>('guest');
  const [cart, setCart] = useState<CartView | null>(null);
  const [merge, setMerge] = useState<MergeReport | null>(null);
  const token = useRef<string | undefined>(undefined);
  const supabase = useMemo(
    () => (isSupabaseConfigured ? createSupabaseBrowserClient() : null),
    [],
  );

  const quoteGuest = useCallback(async (items: GuestLine[]) => {
    if (!items.length) return EMPTY;
    return api<CartView>('/cart/quote', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  }, []);

  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const loadOnce = useCallback(async () => {
    try {
      const session = supabase
        ? (await supabase.auth.getSession()).data.session
        : null;
      token.current = session?.access_token;

      if (!token.current) {
        setMode('guest');
        setCart(await quoteGuest(readGuestBag()));
        setStatus('ready');
        return;
      }

      setMode('account');
      const guest = readGuestBag();
      if (guest.length) {
        // Take the lines off the device first, so another tab (or a second sign-in event)
        // can't merge the same lines twice. They go back if the merge fails.
        clearGuestBag();
        let result: { cart: CartView; merge: MergeReport };
        try {
          result = await api('/cart/merge', {
            method: 'POST',
            accessToken: token.current,
            body: JSON.stringify({ items: guest }),
          });
        } catch (error) {
          writeGuestBag(guest);
          throw error;
        }
        setCart(result.cart);
        setMerge(result.merge);
        try {
          window.sessionStorage.setItem(
            MERGE_KEY,
            JSON.stringify(result.merge),
          );
        } catch {
          /* storage blocked: the notice shows on this page only */
        }
      } else {
        setCart(await api<CartView>('/cart', { accessToken: token.current }));
        try {
          const saved = window.sessionStorage.getItem(MERGE_KEY);
          if (saved) setMerge(JSON.parse(saved) as MergeReport);
        } catch {
          /* ignore */
        }
      }
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [quoteGuest, supabase]);

  /** One load at a time; a request that arrives meanwhile runs once more afterwards. */
  const load = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    running.current = (async () => {
      do {
        again.current = false;
        await loadOnce();
      } while (again.current);
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [loadOnce]);

  useEffect(() => {
    // Loading the bag syncs with storage and the API (external systems), so it's an effect.
    void load();
    const auth = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') void load();
    });
    // Another tab changed the guest bag.
    const onStorage = (e: StorageEvent) => {
      if (e.key === GUEST_BAG_KEY && !token.current) void load();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      auth?.data.subscription.unsubscribe();
      window.removeEventListener('storage', onStorage);
    };
  }, [load, supabase]);

  /** Runs a change on the device bag (guest) or the API (account) and shows the new bag. */
  const change = useCallback(
    async (
      guest: (items: GuestLine[]) => GuestLine[] | BagError,
      account: () => Promise<CartView>,
    ): Promise<Result> => {
      try {
        if (!token.current) {
          const next = guest(readGuestBag());
          if (typeof next === 'string') return { ok: false, error: next };
          writeGuestBag(next);
          setCart(await quoteGuest(next));
        } else {
          setCart(await account());
        }
        return { ok: true };
      } catch (error) {
        return { ok: false, error: toBagError(error) };
      }
    },
    [quoteGuest],
  );

  const authed = useCallback(
    (path: string, method: string, body?: unknown) =>
      api<CartView>(path, {
        method,
        accessToken: token.current,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    [],
  );

  const value = useMemo<CartState>(
    () => ({
      status,
      mode,
      cart,
      merge,
      add: (variantId, quantity, priceMinor) =>
        change(
          (items) => {
            const next = addLine(items, variantId, quantity, priceMinor);
            return next === items ? 'CART_FULL' : next;
          },
          () => authed('/cart/items', 'POST', { variantId, quantity }),
        ),
      setQuantity: (variantId, quantity) =>
        change(
          (items) => updateLine(items, variantId, { quantity }),
          () => authed(`/cart/items/${variantId}`, 'PATCH', { quantity }),
        ),
      setSaved: (variantId, savedForLater) =>
        change(
          (items) => updateLine(items, variantId, { savedForLater }),
          () => authed(`/cart/items/${variantId}`, 'PATCH', { savedForLater }),
        ),
      remove: (variantId) =>
        change(
          (items) => removeLine(items, variantId),
          () => authed(`/cart/items/${variantId}`, 'DELETE'),
        ),
      dismissMerge: () => {
        setMerge(null);
        try {
          window.sessionStorage.removeItem(MERGE_KEY);
        } catch {
          /* ignore */
        }
      },
      reload: () => void load(),
    }),
    [authed, cart, change, load, merge, mode, status],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside <CartProvider>');
  return context;
}

function toBagError(error: unknown): BagError {
  if (error instanceof ApiError) {
    const code = (error.body as { code?: unknown } | null)?.code;
    if (
      code === 'VARIANT_UNAVAILABLE' ||
      code === 'NOT_ENOUGH_STOCK' ||
      code === 'CART_FULL' ||
      code === 'OWN_PRODUCT'
    ) {
      return code;
    }
  }
  return 'NETWORK';
}
