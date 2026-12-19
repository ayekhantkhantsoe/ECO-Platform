import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import type { Env } from '../config/env.js';
import { SupabaseStorageService } from './supabase-storage.service.js';

function service(over: Partial<Record<keyof Env, string>> = {}) {
  const values: Record<string, string> = {
    SUPABASE_URL: 'https://abc.supabase.co/',
    SUPABASE_SECRET_KEY: 'sb_secret_test',
    SUPABASE_STORAGE_BUCKET: 'product-images',
    ...over,
  };
  return new SupabaseStorageService({
    get: (key: string) => values[key],
  } as unknown as ConfigService<Env, true>);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const PATH = 'shops/s1/products/p1/0b9d2f6e-aaaa-4bbb-8ccc-0123456789ab.jpg';

describe('SupabaseStorageService', () => {
  it('builds the public address of a photo', () => {
    expect(service().publicUrl('shops/a b/x.jpg')).toBe(
      'https://abc.supabase.co/storage/v1/object/public/product-images/shops/a%20b/x.jpg',
    );
  });

  it('asks Storage for a one-time upload token with the secret key', async () => {
    fetchMock.mockResolvedValue(
      json({
        url: `/object/upload/sign/product-images/${PATH}?token=tok123`,
      }),
    );

    await expect(service().createSignedUpload(PATH)).resolves.toEqual({
      token: 'tok123',
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `https://abc.supabase.co/storage/v1/object/upload/sign/product-images/${PATH}`,
    );
    expect(init.method).toBe('POST');
    expect(init.headers.apikey).toBe('sb_secret_test');
    // sb_secret_… keys are not JWTs, so they must not be sent as a bearer token.
    expect(init.headers.authorization).toBeUndefined();
  });

  it('also sends a legacy service_role JWT as a bearer token', async () => {
    fetchMock.mockResolvedValue(
      json({ url: `/object/upload/sign/product-images/${PATH}?token=t` }),
    );
    await service({
      SUPABASE_SECRET_KEY: 'eyJhbGciOi.payload.sig',
    }).createSignedUpload(PATH);
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe(
      'Bearer eyJhbGciOi.payload.sig',
    );
  });

  it('answers 503 when Storage refuses or returns no token', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'nope' }, 403));
    await expect(service().createSignedUpload(PATH)).rejects.toMatchObject({
      response: { code: 'STORAGE_ERROR' },
    });
    fetchMock.mockResolvedValueOnce(json({ url: '/object/upload/sign/x' }));
    await expect(service().createSignedUpload(PATH)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it("reads a file's size and type, and returns null when it is missing", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ size: 1234, content_type: 'image/jpeg' }),
    );
    await expect(service().info(PATH)).resolves.toEqual({
      size: 1234,
      contentType: 'image/jpeg',
    });

    fetchMock.mockResolvedValueOnce(
      json({ metadata: { size: 99, mimetype: 'image/png' } }),
    );
    await expect(service().info(PATH)).resolves.toEqual({
      size: 99,
      contentType: 'image/png',
    });

    fetchMock.mockResolvedValueOnce(json({}));
    await expect(service().info(PATH)).resolves.toEqual({
      size: null,
      contentType: null,
    });

    // Storage reports a missing file as 404, or as 400 with a "not found" body.
    fetchMock.mockResolvedValueOnce(json({ message: 'Object not found' }, 404));
    await expect(service().info(PATH)).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(
      json({ statusCode: '404', error: 'not_found', message: 'x' }, 400),
    );
    await expect(service().info(PATH)).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(json({ message: 'boom' }, 500));
    await expect(service().info(PATH)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('deletes files by path', async () => {
    fetchMock.mockResolvedValue(json([]));
    await service().remove([PATH]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://abc.supabase.co/storage/v1/object/product-images',
    );
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body)).toEqual({ prefixes: [PATH] });

    fetchMock.mockClear();
    await service().remove([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is switched off until the URL and secret key are set', async () => {
    for (const s of [
      service({ SUPABASE_SECRET_KEY: '' }),
      service({ SUPABASE_URL: '' }),
    ]) {
      expect(s.configured).toBe(false);
      await expect(s.createSignedUpload(PATH)).rejects.toMatchObject({
        response: { code: 'STORAGE_NOT_CONFIGURED' },
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 503 when Storage cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));
    await expect(service().remove([PATH])).rejects.toMatchObject({
      response: { code: 'STORAGE_UNAVAILABLE' },
    });
  });
});
