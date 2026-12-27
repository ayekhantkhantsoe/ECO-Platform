import {
  addressLines,
  formatMoney,
  type AddressLike,
  type Currency,
} from '@eco/shared';

/** Order emails are plain text, in the reader's language (English or Arabic). Arabic is a first draft. */
export type EmailLang = 'en' | 'ar';

export function emailLang(locale: string | null | undefined): EmailLang {
  return locale === 'ar' ? 'ar' : 'en';
}

export type MailItem = {
  name: unknown;
  options: unknown;
  quantity: number;
  lineTotalMinor: number;
};

type Money = { currency: Currency };

const WORDS = {
  en: {
    hi: (name: string | null) => (name ? `Hi ${name},` : 'Hi,'),
    receiptSubject: (n: string) => `Your ECO order ${n} is confirmed`,
    receiptIntro:
      'Thanks for your order. We have received your payment. Each shop will pack and ship its part.',
    fromShop: (shop: string) => `From ${shop}`,
    quantity: (n: number) => `x ${n}`,
    items: 'Items',
    delivery: 'Delivery',
    total: 'Total',
    vat: (amount: string) => `Includes VAT of ${amount}`,
    deliveringTo: 'Delivering to',
    viewOrder: 'View your order',
    sellerSubject: (n: string) => `New paid order ${n} to pack`,
    sellerIntro: (shop: string) =>
      `${shop} has a new paid order. Please pack it and mark it as shipped in your shop orders.`,
    shipTo: 'Ship to',
    yourPart: 'Your part of the order',
    openShopOrders: 'Open your shop orders',
    shippedSubject: (n: string) => `Your ECO order ${n} has been shipped`,
    deliveredSubject: (n: string) => `Your ECO order ${n} was delivered`,
    shipped: (shop: string) => `${shop} has shipped your items.`,
    delivered: (shop: string) => `${shop} marked your items as delivered.`,
  },
  ar: {
    hi: (name: string | null) => (name ? `مرحبًا ${name}،` : 'مرحبًا،'),
    receiptSubject: (n: string) => `تم تأكيد طلبك ${n} على ECO`,
    receiptIntro:
      'شكرًا لطلبك. استلمنا دفعتك. سيجهّز كل متجر الجزء الخاص به ويشحنه.',
    fromShop: (shop: string) => `من ${shop}`,
    quantity: (n: number) => `× ${n}`,
    items: 'المنتجات',
    delivery: 'التوصيل',
    total: 'الإجمالي',
    vat: (amount: string) => `يشمل ضريبة القيمة المضافة ${amount}`,
    deliveringTo: 'التوصيل إلى',
    viewOrder: 'عرض طلبك',
    sellerSubject: (n: string) => `طلب جديد مدفوع ${n} للتجهيز`,
    sellerIntro: (shop: string) =>
      `لدى ${shop} طلب جديد مدفوع. جهّزه وحدّد أنه شُحن من صفحة طلبات المتجر.`,
    shipTo: 'الشحن إلى',
    yourPart: 'الجزء الخاص بك من الطلب',
    openShopOrders: 'افتح طلبات متجرك',
    shippedSubject: (n: string) => `تم شحن طلبك ${n} على ECO`,
    deliveredSubject: (n: string) => `تم تسليم طلبك ${n} على ECO`,
    shipped: (shop: string) => `قام ${shop} بشحن منتجاتك.`,
    delivered: (shop: string) => `حدّد ${shop} أن منتجاتك سُلّمت.`,
  },
} as const;

function localeTag(lang: EmailLang) {
  return lang === 'ar' ? 'ar-AE' : 'en-AE';
}

function money(amountMinor: number, currency: Currency, lang: EmailLang) {
  return formatMoney({ amountMinor, currency }, localeTag(lang));
}

function localizedText(value: unknown, lang: EmailLang): string {
  if (!value || typeof value !== 'object') return '';
  const map = value as Record<string, unknown>;
  const own = map[lang] ?? map.en ?? Object.values(map)[0];
  return typeof own === 'string' ? own : '';
}

function optionText(options: unknown): string {
  if (!options || typeof options !== 'object') return '';
  return Object.values(options as Record<string, unknown>)
    .filter((v): v is string => typeof v === 'string')
    .join(' · ');
}

function itemLines(items: MailItem[], currency: Currency, lang: EmailLang) {
  const w = WORDS[lang];
  return items.map((i) => {
    const options = optionText(i.options);
    return `- ${localizedText(i.name, lang)}${options ? ` (${options})` : ''} ${w.quantity(i.quantity)}  ${money(i.lineTotalMinor, currency, lang)}`;
  });
}

function addressText(address: AddressLike, lang: EmailLang): string {
  let country = address.countryCode;
  try {
    country =
      new Intl.DisplayNames([lang], { type: 'region' }).of(country) ?? country;
  } catch {
    // keep the code
  }
  return [address.recipient, ...addressLines(address), country, address.phone]
    .filter(Boolean)
    .join('\n');
}

export type ReceiptInput = Money & {
  lang: EmailLang;
  customerName: string | null;
  orderNumber: string;
  shops: {
    name: string;
    items: MailItem[];
    subtotalMinor: number;
    deliveryMinor: number;
  }[];
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  vatMinor: number;
  address: AddressLike;
  link: string;
};

/** To the customer once the payment has succeeded. */
export function customerReceipt(input: ReceiptInput) {
  const { lang, currency } = input;
  const w = WORDS[lang];
  const m = (n: number) => money(n, currency, lang);
  const text = [
    w.hi(input.customerName),
    '',
    w.receiptIntro,
    '',
    ...input.shops.flatMap((s) => [
      w.fromShop(s.name),
      ...itemLines(s.items, currency, lang),
      '',
    ]),
    `${w.items}: ${m(input.subtotalMinor)}`,
    `${w.delivery}: ${m(input.deliveryMinor)}`,
    `${w.total}: ${m(input.totalMinor)}`,
    w.vat(m(input.vatMinor)),
    '',
    `${w.deliveringTo}:`,
    addressText(input.address, lang),
    '',
    `${w.viewOrder}: ${input.link}`,
  ].join('\n');
  return { subject: w.receiptSubject(input.orderNumber), text };
}

export type SellerInput = Money & {
  lang: EmailLang;
  shopName: string;
  orderNumber: string;
  items: MailItem[];
  subtotalMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  address: AddressLike;
  link: string;
};

/** To a shop owner when an order that includes the shop's products has been paid. */
export function sellerNewOrder(input: SellerInput) {
  const { lang, currency } = input;
  const w = WORDS[lang];
  const m = (n: number) => money(n, currency, lang);
  const text = [
    w.sellerIntro(input.shopName),
    '',
    `${w.yourPart} (${input.orderNumber}):`,
    ...itemLines(input.items, currency, lang),
    '',
    `${w.items}: ${m(input.subtotalMinor)}`,
    `${w.delivery}: ${m(input.deliveryMinor)}`,
    `${w.total}: ${m(input.totalMinor)}`,
    '',
    `${w.shipTo}:`,
    addressText(input.address, lang),
    '',
    `${w.openShopOrders}: ${input.link}`,
  ].join('\n');
  return { subject: w.sellerSubject(input.orderNumber), text };
}

export type ShipmentInput = {
  lang: EmailLang;
  customerName: string | null;
  orderNumber: string;
  shopName: string;
  status: 'SHIPPED' | 'DELIVERED';
  link: string;
};

/** To the customer when a shop ships or delivers its part. */
export function shipmentUpdate(input: ShipmentInput) {
  const w = WORDS[input.lang];
  const shipped = input.status === 'SHIPPED';
  const text = [
    w.hi(input.customerName),
    '',
    (shipped ? w.shipped : w.delivered)(input.shopName),
    '',
    `${w.viewOrder}: ${input.link}`,
  ].join('\n');
  return {
    subject: (shipped ? w.shippedSubject : w.deliveredSubject)(
      input.orderNumber,
    ),
    text,
  };
}

/** To the customer when a shop cancels its part of a paid order. */
export function shopCancelled(
  input: Money & {
    lang: EmailLang;
    customerName: string | null;
    orderNumber: string;
    shopName: string;
    reason: string;
    refundMinor: number;
    refundedToCard: boolean;
    link: string;
  },
) {
  const ar = input.lang === 'ar';
  const amount = money(input.refundMinor, input.currency, input.lang);
  const hi = WORDS[input.lang].hi(input.customerName);
  const body = ar
    ? `ألغى ${input.shopName} الجزء الخاص به من طلبك ${input.orderNumber}.`
    : `${input.shopName} cancelled its part of your order ${input.orderNumber}.`;
  const refund = input.refundedToCard
    ? ar
      ? `تم استرداد ${amount} إلى بطاقتك.`
      : `We refunded ${amount} to your card.`
    : ar
      ? `تم الدفع بالدفع التجريبي، لذلك لم يُسحب أي مبلغ من بطاقة (${amount}).`
      : `This order was paid with the test payment, so no card was charged (${amount}).`;
  return {
    subject: ar
      ? `إلغاء جزء من طلبك ${input.orderNumber}`
      : `Part of your ECO order ${input.orderNumber} was cancelled`,
    text: [
      hi,
      '',
      body,
      `${ar ? 'السبب' : 'Reason'}: ${input.reason}`,
      '',
      refund,
      '',
      `${WORDS[input.lang].viewOrder}: ${input.link}`,
    ].join('\n'),
  };
}
