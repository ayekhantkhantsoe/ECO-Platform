import {
  customerReceipt,
  emailLang,
  sellerNewOrder,
  shipmentUpdate,
} from './order-email-templates.js';

const ADDRESS = {
  countryCode: 'AE',
  recipient: 'Mona Ali',
  phone: '+971501234567',
  emirate: 'Dubai',
  area: 'Marina',
  streetBuilding: 'Tower 1',
} as never;

const item = {
  name: { en: 'Linen shirt', ar: 'قميص كتان' },
  options: { color: 'Sand', size: 'M' },
  quantity: 2,
  lineTotalMinor: 19800,
};

describe('emailLang', () => {
  it('uses Arabic only for ar and English for everything else', () => {
    expect(emailLang('ar')).toBe('ar');
    expect(emailLang('en')).toBe('en');
    expect(emailLang('fr')).toBe('en');
    expect(emailLang(null)).toBe('en');
  });
});

describe('customerReceipt', () => {
  const input = {
    lang: 'en' as const,
    currency: 'AED' as const,
    customerName: 'Mona',
    orderNumber: 'ECO-3F9A21C4',
    shops: [
      {
        name: 'Casa Lino',
        items: [item],
        subtotalMinor: 19800,
        deliveryMinor: 1500,
      },
    ],
    subtotalMinor: 19800,
    deliveryMinor: 1500,
    totalMinor: 21300,
    vatMinor: 1014,
    address: ADDRESS,
    link: 'https://eco.test/en/account/orders/abc',
  };

  it('names the order, the shop, the item, the address and links to the order', () => {
    const { subject, text } = customerReceipt(input);
    expect(subject).toContain('ECO-3F9A21C4');
    expect(text).toContain('Hi Mona,');
    expect(text).toContain('Casa Lino');
    expect(text).toContain('Linen shirt (Sand · M)');
    expect(text).toContain('Mona Ali');
    expect(text).toContain('https://eco.test/en/account/orders/abc');
  });

  it('is written in Arabic for Arabic readers, with the Arabic item name', () => {
    const { subject, text } = customerReceipt({ ...input, lang: 'ar' });
    expect(subject).toContain('ECO-3F9A21C4');
    expect(subject).toMatch(/[\u0600-\u06FF]/);
    expect(text).toContain('قميص كتان');
  });
});

describe('sellerNewOrder', () => {
  it('tells the shop what to pack and where to ship it', () => {
    const { subject, text } = sellerNewOrder({
      lang: 'en',
      currency: 'AED',
      shopName: 'Casa Lino',
      orderNumber: 'ECO-3F9A21C4',
      items: [item],
      subtotalMinor: 19800,
      deliveryMinor: 1500,
      totalMinor: 21300,
      address: ADDRESS,
      link: 'https://eco.test/en/account/shop/orders',
    });
    expect(subject).toContain('ECO-3F9A21C4');
    expect(text).toContain('Linen shirt');
    expect(text).toContain('Mona Ali');
    expect(text).toContain('/account/shop/orders');
  });
});

describe('shipmentUpdate', () => {
  const base = {
    lang: 'en' as const,
    customerName: null,
    orderNumber: 'ECO-1',
    shopName: 'Casa Lino',
    link: 'https://eco.test/en/account/orders/abc',
  };

  it('says shipped or delivered', () => {
    expect(shipmentUpdate({ ...base, status: 'SHIPPED' }).subject).toContain(
      'shipped',
    );
    expect(shipmentUpdate({ ...base, status: 'DELIVERED' }).subject).toContain(
      'delivered',
    );
  });

  it('greets without a name when there is none', () => {
    expect(shipmentUpdate({ ...base, status: 'SHIPPED' }).text).toMatch(/^Hi,/);
  });
});
