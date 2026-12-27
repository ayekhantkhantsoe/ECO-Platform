# Architecture

Decisions behind this layout are in the project decision log (D01–D04). This file is the
working agreement for the code; change it in the same PR as the code it describes.

## Shape

```
apps/web  ──HTTP (Bearer Supabase token)──▶  apps/api  ──Prisma──▶  Postgres (Supabase)
   │                                            │
   └── Supabase Auth (sign-in UI)               └── Stripe (PaymentProvider adapter)
          packages/shared  ◀── imported by both (money, locales, statuses)
```

- **The API is the authority** for prices, totals, stock, quote acceptance and payment state.
  The web app displays what the API returns and never computes a payable amount itself.
- **Auth:** users sign in with Supabase Auth in the web app. The API verifies the access token
  against Supabase's JWKS (`AuthGuard`, global). Routes are private unless marked `@Public()`.
  Staff routes use `@Roles('STAFF', 'ADMIN')`; roles come from our `User` table, never the client.

## Feature modules

Each module lives in `apps/api/src/modules/<name>` with a matching area in `apps/web`.
One owner per module; shared contracts (money, statuses, quote, address) are reviewed together.

| Module        | Scope                                                     | Web routes                                                   | Spec   |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------------ | ------ |
| users         | Profile, addresses, roles                                 | `/account/*`                                                 | §2     |
| catalog       | Shops, categories, products, variants, stock              | `/shop`, `/shops`, `/category`, `/product`, `/admin/catalog` | S2, S9 |
| cart          | Account cart, guest-cart merge                            | `/cart`                                                      | S5     |
| checkout      | Ordinary checkout attempts (idempotent)                   | `/checkout`                                                  | S5     |
| orders        | Orders, receipts, F09 add-ons                             | `/account/orders`, `/admin/orders`                           | §4     |
| payments      | `PaymentProvider` port, Stripe adapter, webhooks, refunds | —                                                            | §7     |
| conversations | Threads + versioned quotes for F01/F05/F06/F07            | `/account/conversations`, `/admin/inbox`                     | S4, S8 |
| boards        | Mix & Match boards                                        | `/mix-match`                                                 | S3     |
| campaigns     | Group buy                                                 | `/buy-together`                                              | S6     |
| gifts         | Gift links, claims, gift balance                          | `/gifts`, `/gift/[token]`                                    | S7     |
| returns       | Returns + refunds                                         | `/account/returns`, `/admin/returns`, `/admin/refunds`       | §3     |

Suggested split from spec §8 — **Developer A:** customer shell, catalog, boards, localization.
**Developer B:** account/checkout, conversations/quotes, campaigns, gifts, staff workflows.
Build order: tokens + EN/AR shell → catalog/PDP/cart → account/address/Stripe checkout →
quotes + staff inbox → boards/assisted requests → campaigns/refunds → gifts → order add-ons.

## Rules

**Money** (`packages/shared/src/money.ts`)

- Integer minor units + currency on every amount (`priceMinor: Int`, `currency: Currency`). 1 AED = 100 fils.
- Use the helpers (`parseMajor`, `addMoney`, `formatMoney`); never float math, never assume 2 decimals.
- Prices are stored VAT-inclusive (design assumption, pending sign-off). Stripe minimum: AED 2.00.

**Locale, destination, currency are three separate settings** (spec §7). Locale = UI language only.

**Addresses** (`packages/shared/src/address.ts`)

- `ADDRESS_FORMATS` decides, per country, which fields a form shows, which are required, their
  labels, postcode rules and the printed order. The API validates with it and the web form is
  built from it, so they can't drift. Unknown countries use a generic format.
- Fields a country doesn't use are stored as NULL (never a fake `00000`). Phones are stored in E.164.
- Any country can be saved; only `DELIVERY_COUNTRIES` (today `AE`) can be chosen at checkout.
- At most 10 addresses and exactly one default per user (moved in a transaction by `AddressesService`).

**Marketplace (decision D01a)**

- ECO is a marketplace: every `Product` belongs to a `Shop` (`shopId`, required). A shop has an
  optional `ownerId` (the seller, one shop per user for now; NULL for shops ECO runs itself and the
  demo shops) and a `status`: `PENDING`, `ACTIVE`, `SUSPENDED`, `CLOSED`.
- Customers only see products that are `ACTIVE` in an `ACTIVE` shop (`VISIBLE_PRODUCT` in
  `catalog.service.ts`). Changing a shop's status hides or shows all its products at once; bag lines of a
  hidden shop show as `UNAVAILABLE`.
- `Role` gains `SELLER`. `STAFF`/`ADMIN` stay ECO's own team.
- Product cards, product detail and bag lines carry `shop: ShopRef` ("Sold by …"). `CartView.groups`
  lists active bag lines per shop with each shop's subtotal; each shop's delivery fee is
  added at checkout (see Shop settings below). `/shops/<slug>` is the shop's own product list
  (`?shop=<slug>` on the list API).
- Not built yet: shop team members (v2, decision M7).

**Catalog and bag**

- Lists (`GET /api/catalog/products`) take `q`, `category` (includes sub-categories), `shop`, `priceMin/priceMax`
  (fils), `size`, `color`, `brand`, `inStock`, `sort`, `page`. "Show more" grows the list by 24
  (page N = first N×24). Facets are counted on search + category only, so picking one size keeps the others visible.
- Search matches English and Arabic names, brand, shop name and category name (case-insensitive). With no
  results the API suggests a spelling from the catalog's own words. Matches are sorted in memory,
  capped at 2,000 — move sorting and paging into SQL (and add `pg_trgm`) if the catalog outgrows that.
- `Product.priceFromMinor` is a denormalized "from" price for sorting; call
  `CatalogService.refreshPriceFrom()` whenever variant prices change (the seed sets it directly).
- The bag never reserves stock. Every bag response is the whole priced bag (`CartView`) with per-line
  `issue` (`UNAVAILABLE`, `OUT_OF_STOCK`, `QUANTITY_REDUCED`) and `previousPrice`, so the UI shows
  changes instead of applying them silently. Max 10 units per line, 50 lines per bag.
- Guests: lines in `localStorage` (`eco.bag.v1`), priced by `POST /api/cart/quote`. After sign-in,
  `CartProvider` (web, app-wide) calls `POST /api/cart/merge` once, then clears the device bag;
  the merge report drives the A9 notice. Response shapes live in `packages/shared` (`catalog-types.ts`, `cart-types.ts`).

**i18n / RTL**

- Every route lives under `app/[locale]`; `<html lang dir>` is set in the root layout.
- Use logical utilities only: `ms-/me-`, `ps-/pe-`, `start-/end-`, `border-s/e`, `text-start`. No `ml-/mr-/left-/right-`.
- Wrap Latin/number fragments inside Arabic text in `<bdi>`. Mirror directional icons only.
- Add every string to `messages/en.json` **and** `messages/ar.json` (keys are type-checked against `en.json`).
  Arabic copy needs review by a fluent speaker before launch.
- Import `Link`/`useRouter` from `@/i18n/navigation`, not from `next/link` / `next/navigation`.

**Status vocabularies** live in `packages/shared/src/status.ts` and mirror Prisma enums.
Request, quote, campaign, payment, fulfillment and refund statuses are separate — never merge them.

**Quotes** (spec §3): immutable versioned snapshots; only the newest, unexpired, payable version can be
accepted; acceptance is an atomic server check; accepted ≠ paid; quote checkout is separate from the cart.

**Payments**: feature code depends on `PAYMENT_PROVIDER` (interface), never on the Stripe SDK.
"Paid" comes from verified webhooks, not from the client. Every create/refund call carries an idempotency key.

**Database**: edit `apps/api/prisma/schema.prisma`, then `pnpm db:migrate --name <change>` and commit
the migration. Timestamps are UTC (`timestamptz`). `User.id` = Supabase auth user id.

## Environments

|     | Local            | Deployed                                                                                                                          |
| --- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Web | `pnpm dev` :3000 | Vercel (root dir `apps/web`)                                                                                                      |
| API | `pnpm dev` :4000 | Render (build `pnpm install && pnpm --filter @eco/api... build`, start `pnpm --filter @eco/api start:prod`, health `/api/health`) |
| DB  | Docker Postgres  | Supabase (`DATABASE_URL` = pooler :6543, `DIRECT_URL` = :5432). Not Render's free Postgres.                                       |

## Product photos

Photos upload straight from the browser to a public Supabase Storage bucket using a one-time token the API issues after checking who may edit the product; the API then verifies and registers the file. See `docs/STORAGE.md`.

## Becoming a seller

A customer applies at `/account/sell` (shop name, individual or company, phone, optional trade licence number, categories, 3–5 example products, acceptance of the prohibited-items rules). The API creates their `Shop` as `PENDING` plus a `SellerApplication`. Staff review at `/admin/sellers`: **approve** makes the shop `ACTIVE`, stores the approved categories in `Shop.allowedCategoryIds` and turns a `CUSTOMER` into a `SELLER`; **reject** closes the shop and records a reason, and the applicant can fix and resubmit. Anyone may apply (decision M1); Stripe Connect handles identity checks later. Stripe onboarding is under Seller payouts below. Not built yet: restricting products to the approved categories, product review before going live, and reporting; per decision M4 products currently go live straight away.

## Seller products

An approved seller manages their own products at `/account/shop` (list), `/account/shop/products/new` and `/account/shop/products/<id>` (edit), with photos at `.../images`. API: `GET/POST /seller/products`, `GET/PUT /seller/products/:id`. A product has a name and description (English required, Arabic optional), a category, optional brand, a status (`DRAFT`, `ACTIVE` = live, `ARCHIVED`) and one or more variants (options such as size/colour, price in fils, optional genuine former price, stock, SKU). Updating replaces the variant list: variants left out are deleted together with any bag lines holding them (revisit once orders exist: a variant that was ever bought must be kept). Products go live as soon as the seller sets them `ACTIVE` (decision M4); `Shop.allowedCategoryIds` is recorded on approval but not enforced.

## Moderation (decision M4)

Products go live straight away, so staff act afterwards. Staff (STAFF/ADMIN) open `/admin/catalog` to search every product and hide one with a reason, and `/admin/shops` to suspend or reactivate a shop with a reason. API: `GET /admin/products` (`?q=`, `?hidden=1`), `POST /admin/products/:id/hide|restore`, `GET /admin/shops`, `POST /admin/shops/:id/suspend|reactivate` (409 `INVALID_STATE` when the shop is in the wrong state). A hidden product keeps `Product.hiddenAt` and `hiddenReason`; this is separate from the seller's own `status`, so the seller cannot publish it again. Customers only see products with `status = ACTIVE`, `hiddenAt = null` and an ACTIVE shop (`VISIBLE_PRODUCT`; the bag uses the same rule, so such lines become unavailable). The seller sees the reason on their product list and edit page; a suspended shop (`Shop.suspendedReason`) shows the reason on `/account/shop` and cannot edit products until reactivated. There is no audit log yet: who acted and when is not recorded.

## Checkout and orders

Flow (spec S5, decisions M3 and M9): bag → `/checkout` (pick a saved address, review per-shop lines, delivery and total) → **Place order** → `/checkout/pay/<orderId>` → `/account/orders/<orderId>`. `GET /checkout/summary` calculates everything on the server; `POST /checkout` (`addressId`, `idempotencyKey`, `expectedTotalMinor`) places the order in one transaction: it re-checks every line (available, not hidden, shop active, not your own shop, enough stock), refuses if the total differs from what the customer saw (409 `PRICE_CHANGED`), takes stock with a conditional update so it cannot oversell, writes one `Order` with one `ShopOrder` per seller and `OrderItem` copies of name, options, SKU, image and price, and empties those bag lines. Repeating the same `idempotencyKey` returns the same order. Delivery is a flat AED 15 per shop, VAT included (`DELIVERY_FEE_MINOR`); a per-shop fee comes with shop settings.

Two separate tracks, never one badge: `Order.paymentStatus` (REQUIRES_PAYMENT → SUCCEEDED, or CANCELED) and `ShopOrder.fulfillmentStatus` (UNFULFILLED → PACKING → SHIPPED → DELIVERED). Customers: `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel` (unpaid only; gives the stock back). Sellers: `GET /seller/orders` (paid orders of their shop only) and `POST /seller/orders/:id/advance` (one step forward, guarded against double clicks).

**Payment is a stand-in for now.** `POST /orders/:id/test-pay` marks an order paid; it is on outside production and controlled by `ALLOW_TEST_PAYMENTS`. Stripe replaces it: the payment form creates a PaymentIntent through the `PaymentProvider` adapter and only a verified webhook may set `SUCCEEDED`.

Delivery fees, commission, seller cancel and payouts are described at the end of this file.

## Home page and navigation

The home page (`/`, spec S1) is built on the existing catalog API, with no endpoint of its own: `components/home/home-sections.tsx` shows a hero (text on one side, the three newest product photos on the other), a category grid (each tile on a photo of one of that category's newest products, name always visible) and "A few good finds" (the eight newest in-stock products). The hero and the rail share one request through `getNewest()` (`home-data.ts`, wrapped in React `cache`). Everything uses `VISIBLE_PRODUCT`, so hidden products and suspended shops never show. Each block loads on its own behind `Suspense`: an empty feed hides the rail, a failed load shows only that block's error (the rail has Retry and Browse the shop), never a blank page.

Not built from S1: the Buy Together feature, Shop My Budget, Find It for Me, the gift strip, "Make a bundle" and the header search suggestions. Product photos stand in for the editorial hero photograph.

Two shared UI pieces came with it. `NavLink` (`components/layout/nav-link.tsx`) marks the current page with `aria-current="page"` and an active style; the desktop header uses it (Shop also covers category, product, shop and search pages) and so do the staff sidebar and phone strip. The current path is runtime data, so it streams in behind `Suspense` and the prerendered link has no marker, the same pattern as the mobile bottom nav. `Select` (`components/ui/select.tsx`) wraps a native `<select>` with our own arrow at the end edge (right in English, left in Arabic); the language switcher and the catalog sort use it. Use it for any new dropdown instead of a bare `<select>`.

## Unpaid orders, order emails and staff orders

**Unpaid orders expire.** An order that is not paid within 30 minutes (`UNPAID_ORDER_TTL_MINUTES`) is cancelled and its stock goes back on sale. `OrdersExpiryJob` runs `OrdersService.expireUnpaid()` once a minute (a plain timer, off under test, so no scheduler package). Each order is claimed with a conditional update (`REQUIRES_PAYMENT` and old enough), so it is safe on several API instances and cannot race with a payment or the customer's own cancel: whichever update lands first wins and stock is returned exactly once. Paying an order that is already too old answers `409 EXPIRED` (and cancels it). `OrderView.expiresAt` carries the deadline; the pay page and the order page show the minutes left. A future Stripe webhook must apply the same rule: only an order still `REQUIRES_PAYMENT` can become paid.

**Order emails.** `EmailService` (global `NotificationsModule`) is the only place that knows the provider: Resend over HTTP when `RESEND_API_KEY` is set, otherwise nothing is sent (printed to the log outside production). `OrderEmails` sends plain-text mail in the reader's `User.locale` (English or Arabic): a receipt to the customer and a "pack this" notice to each shop owner when an order is paid, and a note to the customer when a shop marks its part shipped or delivered. Email is a courtesy and never throws, so a mail problem cannot undo a payment; failures are logged without addresses. Customers who signed in by phone have no email and get none. Text lives in `order-email-templates.ts`.

**Staff orders.** `GET /admin/orders` (search by order number, customer email or name; payment filter; 25 per page) and `GET /admin/orders/:id` for STAFF/ADMIN, shown at `/admin/orders` and `/admin/orders/<id>`. Read only: cancelling and refunding a paid order belong to returns and refunds (M8). The customer's receipt and the staff view share `OrderBody`.

**Returns and refunds (M8).** A customer can return items from a shop's part of an order that is delivered, paid and still inside 7 days of delivery (`RETURN_WINDOW_DAYS`; `ShopOrder.deliveredAt` is set when the shop marks it delivered). Four reasons: faulty, wrong item and not as described are the seller's fault (the shop pays return shipping); change of mind is the customer's (the customer pays). `POST /returns` takes `shopOrderId`, reason, a note and item quantities; quantities already used by an open or refunded return are not available again (checked in a Serializable transaction). Status path: `REQUESTED` → shop approves (`APPROVED`) or rejects (`REJECTED`, note required) → when the shop confirms the items are back (`POST /seller/returns/:id/received`) the return becomes `REFUNDED`. The customer can cancel while `REQUESTED` or `APPROVED`; a `REJECTED` return can be escalated (`DISPUTED`, note required) and STAFF/ADMIN settle it with `POST /admin/returns/:id/resolve` (`REFUND`, or `UPHOLD` which closes it; note required). Every move is one conditional update from the status that was read, so repeated clicks do nothing twice. **The refund** is the price of the returned items, plus the shop's delivery fee when the reason is the seller's fault and the whole shop order goes back. It is sent through `PaymentProvider.refund` with the idempotency key `return-<id>` _before_ the status changes, so a failed call (502 `REFUND_FAILED`) leaves the return `APPROVED` and a retry cannot refund twice. `Order.providerPaymentId` (stored by the webhook) is what the refund targets; an order paid with the labelled test payment has none, so the return is recorded as refunded without a provider call and the UI says no card was charged. Emails (en/ar): new request and dispute go to the shop owner; approved, rejected, refunded and closed go to the customer. Pages: `/account/returns` (list, `/new/<shopOrderId>` form, `/<id>` detail with cancel and escalate), `/account/shop/returns` (and `/<id>` to approve, reject or confirm receipt), `/admin/returns` (and `/<id>` for the decision). When the shop confirms receipt it can put the items back on sale (`restock`), and the refund gives back the matching commission. A rejected return can no longer be escalated once the shop has been paid (`409 PAID_OUT`). Known limits: a shop that never answers is not timed out, and staff cannot set a custom refund amount.

## Card payment (Stripe Checkout)

The customer pays on Stripe's hosted page, so ECO never touches card data and `apps/web` holds no Stripe key. `POST /orders/:id/checkout-session` (owner only, unpaid, not expired) asks the `PaymentProvider` for a page with return links in the customer's language and returns its address; the web action redirects there. **Only the webhook marks an order paid:** `POST /payments/webhooks/stripe` verifies the signature against the raw body (`STRIPE_WEBHOOK_SECRET`), and `OrderPayments.handle` flips the order with a conditional update (`REQUIRES_PAYMENT` → `SUCCEEDED`), so receiving the same event twice does nothing. It refuses to mark an order paid when the amount differs. A payment that arrives after the order was cancelled (expired) is refunded automatically (idempotency key `late-<orderId>`). The page the customer returns to shows a "confirming" note until the webhook lands. `GET /payments/options` tells the pay page whether card payment (both Stripe keys set) and the labelled test payment are on. Locally: `stripe listen --events checkout.session.completed,checkout.session.expired,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed --forward-to localhost:4000/api/payments/webhooks/stripe` (add `account.updated` to the list for seller payouts). Stripe's page lists each item and the delivery fee; if the rows do not add up to the order total it shows one row instead.

## Shop settings (M3)

A shop owner sets a flat delivery fee (AED 0–100) and an optional free-delivery threshold at `/account/shop/settings` (`GET/PUT /seller/shop/settings`). Without a setting the platform default (AED 15) applies. Checkout works the fee out per shop with `deliveryFeeFor`; orders already placed keep what they were charged.

## Commission (M2)

10% of the item price, never of delivery. The rate is a constant (`COMMISSION_RATE_BPS` in `packages/shared/src/commission.ts`), not yet an admin setting. Each `OrderItem` stores the rate and amount at purchase. A refund gives back commission in proportion, using a running total so several partial returns never drift by rounding.

## Seller cancel

A shop can cancel its part of a paid order while it is `UNFULFILLED` or `PACKING` (`POST /seller/orders/:id/cancel`, reason required). The customer gets the items and delivery back (idempotency key `cancel-<shopOrderId>`), stock returns and they are emailed. If the refund call fails the order goes back to its old status (`502 REFUND_FAILED`).

## Seller payouts (M1, M5)

- **Account.** An active shop starts at `/account/shop/payouts`; `POST /seller/shop/payouts/onboarding` creates a Stripe connected account once and returns Stripe's onboarding link. `account.updated` (and a check when the page is opened) sets `Shop.payoutsEnabled`.
- **Payout job.** Hourly. A shop order is paid when it is `DELIVERED` for more than 7 days, was paid by card, has no open return (a rejected one also holds it for 7 days so it can be escalated) and the shop can receive money. Amount = shop total − refunds − net commission. The order is claimed (`paidOutAt`) before the transfer; the transfer uses `source_transaction` and the key `payout-<shopOrderId>`; a failure releases the claim.
- **Before live use.** Stripe limits Connect for UAE platforms. Its Express docs say UAE platforms cannot self-serve Express accounts (contact sales), and its UAE support article lists only Custom accounts, requires a UAE trade licence (so no unlicensed individuals) and does not allow the platform to be liable for connected accounts' losses. This conflicts with decision M1 and must be confirmed with Stripe. `STRIPE_CONNECT_ACCOUNT_TYPE` (`express` or `custom`) switches the account kind, but that alone may not be enough.
- **Known limits.** Chargebacks after a payout are not handled. If the API stops between claiming and transferring, the order stays claimed with no transfer id and needs a person. Retrying a transfer whose answer was lost is only protected for as long as Stripe keeps the idempotency key (24 hours).

## Staff records

Staff actions (hide/restore product, suspend/reactivate shop, approve/reject seller, settle a return) are recorded with who and when and shown at `/admin/audit`. `/admin/refunds` lists refunded returns and shop cancellations; `/admin/customers` lists customers with their paid orders.

## Offers and requests (F01, F07)

A customer asks one shop for a better price: **Negotiate a deal** (one item, from the product page) or **Make a bundle offer** (two or more lines of one shop, from the bag). The shop answers in `/account/shop/inbox`; staff can only read (`/admin/inbox`). This differs from spec S8, which assumed ECO staff write the quotes.

- `RequestThread` holds the requested items, `RequestMessage` the chat (a customer message may carry a counter-offer, which turns down the open quote), `Quote` one immutable version per shop offer. A new version supersedes the open one.
- A quote can be accepted for 24 hours. Accepting takes the stock and creates an ordinary unpaid order at the quoted prices, so the 30-minute payment window, Stripe, commission, returns and payouts apply unchanged. A repeated click returns the same order. If that order expires unpaid, the quote shows as expired and the shop can send another.
- Not built: attachments, live updates (reload to see new messages), Find It for Me and Shop My Budget, unread markers and assignees.
