import { formatMoney, type Currency, type ReturnStatus } from '@eco/shared';

import type { EmailLang } from '../orders/order-email-templates.js';

/** Return emails are plain text in the reader's language. Arabic is a first draft. */
const WORDS = {
  en: {
    hi: (name: string | null) => (name ? `Hi ${name},` : 'Hi,'),
    requestedSubject: (n: string) => `New return request ${n}`,
    requested: (shop: string, order: string) =>
      `A customer asked to return items from order ${order} (${shop}). Please approve or reject the request.`,
    reason: 'Reason',
    note: 'Customer note',
    open: 'Open the request',
    approvedSubject: (n: string) => `Your return ${n} was approved`,
    approved: (shop: string) =>
      `${shop} approved your return. Send the items back and the shop will refund you once they arrive.`,
    rejectedSubject: (n: string) => `Your return ${n} was rejected`,
    rejected: (shop: string) =>
      `${shop} rejected your return. If you disagree, you can ask ECO staff to look at it.`,
    refundedSubject: (n: string) => `Your refund for return ${n}`,
    refunded: (amount: string) =>
      `We refunded ${amount}. It can take a few days to show on your card.`,
    refundedNoCard: (amount: string) =>
      `Your return is complete (${amount}). This order was paid with the test payment, so no card was charged and nothing went back to a card.`,
    closedSubject: (n: string) => `Your return ${n} was closed`,
    closed: 'ECO staff reviewed your dispute and upheld the shop’s decision.',
    sellerNote: 'Note from the shop',
    staffNote: 'Note from ECO staff',
    disputedSubject: (n: string) => `Return ${n} was escalated to ECO staff`,
    disputed:
      'The customer disagrees with your rejection. ECO staff will decide.',
  },
  ar: {
    hi: (name: string | null) => (name ? `مرحبًا ${name}،` : 'مرحبًا،'),
    requestedSubject: (n: string) => `طلب إرجاع جديد ${n}`,
    requested: (shop: string, order: string) =>
      `طلب عميل إرجاع منتجات من الطلب ${order} (${shop}). يرجى قبول الطلب أو رفضه.`,
    reason: 'السبب',
    note: 'ملاحظة العميل',
    open: 'افتح الطلب',
    approvedSubject: (n: string) => `تمت الموافقة على إرجاعك ${n}`,
    approved: (shop: string) =>
      `وافق ${shop} على الإرجاع. أعد إرسال المنتجات وسيعيد المتجر المبلغ عند وصولها.`,
    rejectedSubject: (n: string) => `تم رفض إرجاعك ${n}`,
    rejected: (shop: string) =>
      `رفض ${shop} طلب الإرجاع. إذا لم توافق، يمكنك أن تطلب من فريق ECO مراجعته.`,
    refundedSubject: (n: string) => `استرداد المبلغ للإرجاع ${n}`,
    refunded: (amount: string) =>
      `تم استرداد ${amount}. قد يستغرق ظهوره في بطاقتك بضعة أيام.`,
    refundedNoCard: (amount: string) =>
      `اكتمل الإرجاع (${amount}). تم دفع هذا الطلب بالدفع التجريبي، لذلك لم يُسحب أي مبلغ من بطاقة.`,
    closedSubject: (n: string) => `تم إغلاق إرجاعك ${n}`,
    closed: 'راجع فريق ECO اعتراضك وأيّد قرار المتجر.',
    sellerNote: 'ملاحظة من المتجر',
    staffNote: 'ملاحظة من فريق ECO',
    disputedSubject: (n: string) => `تم تصعيد الإرجاع ${n} إلى فريق ECO`,
    disputed: 'العميل لا يوافق على الرفض. سيقرر فريق ECO.',
  },
} as const;

const REASONS = {
  en: {
    FAULTY: 'Faulty or damaged',
    WRONG_ITEM: 'Wrong item received',
    NOT_AS_DESCRIBED: 'Not as described',
    CHANGED_MIND: 'Changed my mind',
  },
  ar: {
    FAULTY: 'معيب أو تالف',
    WRONG_ITEM: 'منتج خاطئ',
    NOT_AS_DESCRIBED: 'لا يطابق الوصف',
    CHANGED_MIND: 'غيّرت رأيي',
  },
} as const;

type Base = { lang: EmailLang; returnNumber: string; link: string };
const tag = (lang: EmailLang) => (lang === 'ar' ? 'ar-AE' : 'en-AE');

/** To the shop owner when a customer asks to return something. */
export function returnRequested(
  i: Base & {
    shopName: string;
    orderNumber: string;
    reason: keyof (typeof REASONS)['en'];
    note: string;
  },
) {
  const w = WORDS[i.lang];
  return {
    subject: w.requestedSubject(i.returnNumber),
    text: [
      w.hi(null),
      '',
      w.requested(i.shopName, i.orderNumber),
      '',
      `${w.reason}: ${REASONS[i.lang][i.reason]}`,
      `${w.note}: ${i.note}`,
      '',
      `${w.open}: ${i.link}`,
    ].join('\n'),
  };
}

/** To the shop owner when the customer escalates a rejection. */
export function returnDisputed(i: Base) {
  const w = WORDS[i.lang];
  return {
    subject: w.disputedSubject(i.returnNumber),
    text: [w.hi(null), '', w.disputed, '', `${w.open}: ${i.link}`].join('\n'),
  };
}

/** To the customer when the return moves: approved, rejected, refunded or closed. */
export function returnDecision(
  i: Base & {
    status: Extract<
      ReturnStatus,
      'APPROVED' | 'REJECTED' | 'REFUNDED' | 'CLOSED'
    >;
    customerName: string | null;
    shopName: string;
    sellerNote: string | null;
    staffNote: string | null;
    refundMinor: number;
    currency: Currency;
    refundedToCard: boolean;
  },
) {
  const w = WORDS[i.lang];
  const amount = formatMoney(
    { amountMinor: i.refundMinor, currency: i.currency },
    tag(i.lang),
  );
  const [subject, body] = (
    {
      APPROVED: [w.approvedSubject, w.approved(i.shopName)],
      REJECTED: [w.rejectedSubject, w.rejected(i.shopName)],
      REFUNDED: [
        w.refundedSubject,
        i.refundedToCard ? w.refunded(amount) : w.refundedNoCard(amount),
      ],
      CLOSED: [w.closedSubject, w.closed],
    } as const
  )[i.status];
  const lines = [w.hi(i.customerName), '', body];
  if (i.sellerNote) lines.push('', `${w.sellerNote}: ${i.sellerNote}`);
  if (i.staffNote) lines.push('', `${w.staffNote}: ${i.staffNote}`);
  lines.push('', `${w.open}: ${i.link}`);
  return { subject: subject(i.returnNumber), text: lines.join('\n') };
}
