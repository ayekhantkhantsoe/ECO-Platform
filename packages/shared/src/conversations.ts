import { z } from 'zod';

import type { QuoteStatus, RequestStatus, RequestType } from './status.js';

/** A shop's quote can be accepted this long. */
export const QUOTE_TTL_HOURS = 24;
export const MAX_REQUEST_LINES = 10;
/** Open requests one customer may have at a time. */
export const MAX_OPEN_REQUESTS = 20;
export const MAX_QUOTE_UNIT_MINOR = 10_000_000;

/** F07 is about one item; F01 about at least two from the same shop (M6). */
export const CHAT_REQUEST_TYPES = ['NEGOTIATION', 'BUNDLE_OFFER'] as const;
export type ChatRequestType = (typeof CHAT_REQUEST_TYPES)[number];

const body = z.string().trim().min(1).max(1000);
const proposal = z.number().int().min(1).max(MAX_QUOTE_UNIT_MINOR);

export const createRequestSchema = z
  .object({
    type: z.enum(CHAT_REQUEST_TYPES),
    items: z
      .array(
        z.object({
          variantId: z.uuid(),
          quantity: z.number().int().min(1).max(10),
        }),
      )
      .min(1)
      .max(MAX_REQUEST_LINES)
      .refine((l) => new Set(l.map((i) => i.variantId)).size === l.length),
    /** What the customer offers to pay for the items, delivery not included. */
    proposalMinor: proposal.nullable().default(null),
    message: body,
  })
  .refine((r) =>
    r.type === 'NEGOTIATION' ? r.items.length === 1 : r.items.length >= 2,
  );
export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const requestMessageSchema = z.object({
  body,
  /** A counter-offer; it turns down the quote that is open. Customers only. */
  proposalMinor: proposal.nullable().default(null),
});
export type RequestMessageInput = z.infer<typeof requestMessageSchema>;

export const sendQuoteSchema = z.object({
  /** One price per requested line, in the same order. */
  unitPricesMinor: z.array(proposal).min(1).max(MAX_REQUEST_LINES),
  deliveryMinor: z.number().int().min(0).max(10_000),
  note: z.string().trim().max(500).default(''),
});
export type SendQuoteInput = z.infer<typeof sendQuoteSchema>;

export const acceptQuoteSchema = z.object({ addressId: z.uuid() });

export type RequestedItem = {
  variantId: string;
  productSlug: string;
  name: Record<string, string>;
  options: Record<string, string>;
  sku: string;
  imageUrl: string | null;
  listPriceMinor: number;
  quantity: number;
};

export type QuotedItem = RequestedItem & { unitPriceMinor: number };

export type RequestMessageView = {
  id: string;
  from: 'CUSTOMER' | 'SHOP';
  body: string;
  proposalMinor: number | null;
  createdAt: string;
};

export type QuoteView = {
  version: number;
  status: QuoteStatus;
  items: QuotedItem[];
  itemsMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  note: string;
  expiresAt: string;
  /** Set once accepted. */
  orderId: string | null;
  createdAt: string;
};

export type RequestRow = {
  id: string;
  number: string;
  type: RequestType;
  status: RequestStatus;
  shopName: string;
  customerName: string | null;
  updatedAt: string;
};

export type RequestView = RequestRow & {
  shopSlug: string;
  items: RequestedItem[];
  messages: RequestMessageView[];
  /** Oldest first. */
  quotes: QuoteView[];
};

export type SavedAddressRef = { id: string; label: string };

/** What a new request would be about, before it is sent. */
export type RequestDraft = {
  type: ChatRequestType;
  shopName: string;
  items: RequestedItem[];
};
