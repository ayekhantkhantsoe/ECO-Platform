import { describe, expect, it, vi } from 'vitest';

import { AuditInterceptor } from './audit.js';

const meta = { action: 'shop.suspend', targetType: 'shop' };
const request = {
  user: {
    id: 'staff1',
    email: 's@eco.ae',
    phone: null,
    role: 'STAFF' as const,
  },
  params: { id: 'shop1' },
  body: { reason: 'fake goods' },
};

describe('AuditInterceptor', () => {
  it('records who did what to which thing', async () => {
    const create = vi.fn().mockResolvedValue({});
    const audit = new AuditInterceptor(
      {} as never,
      { auditLog: { create } } as never,
    );
    await audit.record(meta, request);
    expect(create).toHaveBeenCalledWith({
      data: {
        actorId: 'staff1',
        actorEmail: 's@eco.ae',
        action: 'shop.suspend',
        targetType: 'shop',
        targetId: 'shop1',
        detail: 'fake goods',
      },
    });
  });

  it('swallows a database error', async () => {
    const audit = new AuditInterceptor(
      {} as never,
      {
        auditLog: { create: vi.fn().mockRejectedValue(new Error('x')) },
      } as never,
    );
    await expect(audit.record(meta, request)).resolves.toBeUndefined();
  });
});
