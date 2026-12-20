import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../config/env.js';

/** What Storage knows about a stored file. A field is null when Storage didn't report it. */
export type StoredObjectInfo = {
  size: number | null;
  contentType: string | null;
};

const TIMEOUT_MS = 10_000;

/**
 * Supabase Storage over its REST API (no extra dependency). Uses the secret key, so it only
 * ever runs on the server: it hands out one-time upload URLs, checks what was uploaded and
 * deletes files. Reading photos needs no key — the bucket is public.
 *
 * Errors from Storage are logged (status and body, never the key) and surface to callers as
 * 503 with a `code`, because a Storage problem is never the customer's or seller's fault.
 */
@Injectable()
export class SupabaseStorageService {
  private readonly log = new Logger(SupabaseStorageService.name);
  private readonly base: string;
  private readonly secretKey: string;
  readonly bucket: string;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('SUPABASE_URL', { infer: true }).replace(/\/+$/, '');
    this.base = url ? `${url}/storage/v1` : '';
    this.secretKey = config.get('SUPABASE_SECRET_KEY', { infer: true });
    this.bucket = config.get('SUPABASE_STORAGE_BUCKET', { infer: true });
  }

  get configured(): boolean {
    return Boolean(this.base && this.secretKey);
  }

  /** Address customers' browsers load a photo from (public bucket, no key needed). */
  publicUrl(path: string): string {
    return `${this.base}/object/public/${this.bucket}/${encodePath(path)}`;
  }

  /**
   * A one-time token that lets the browser upload exactly one file to `path` (valid for two
   * hours, set by Storage). Storage's own bucket limits still apply to what is uploaded.
   */
  async createSignedUpload(path: string): Promise<{ token: string }> {
    const res = await this.request(
      'POST',
      `/object/upload/sign/${this.bucket}/${encodePath(path)}`,
      {},
    );
    if (!res.ok) throw await this.failed('sign upload', res);
    const body = (await res.json().catch(() => null)) as {
      url?: unknown;
    } | null;
    const token =
      typeof body?.url === 'string'
        ? new URL(this.base + body.url).searchParams.get('token')
        : null;
    if (!token) {
      this.log.error('Storage did not return an upload token');
      throw new ServiceUnavailableException({ code: 'STORAGE_ERROR' });
    }
    return { token };
  }

  /** null when the file doesn't exist. */
  async info(path: string): Promise<StoredObjectInfo | null> {
    const res = await this.request(
      'GET',
      `/object/info/${this.bucket}/${encodePath(path)}`,
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      if (isNotFound(res.status, text)) return null;
      throw await this.failed('read file info', res, text);
    }
    const body = (await res.json().catch(() => ({}))) as {
      size?: unknown;
      content_type?: unknown;
      contentType?: unknown;
      metadata?: { size?: unknown; mimetype?: unknown } | null;
    };
    const size = body.size ?? body.metadata?.size;
    const type =
      body.content_type ?? body.contentType ?? body.metadata?.mimetype;
    return {
      size: typeof size === 'number' ? size : null,
      contentType: typeof type === 'string' ? type : null,
    };
  }

  async remove(paths: string[]): Promise<void> {
    if (!paths.length) return;
    const res = await this.request('DELETE', `/object/${this.bucket}`, {
      prefixes: paths,
    });
    if (!res.ok) throw await this.failed('delete files', res);
  }

  private async request(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<Response> {
    if (!this.configured) {
      throw new ServiceUnavailableException({ code: 'STORAGE_NOT_CONFIGURED' });
    }
    try {
      return await fetch(this.base + path, {
        method,
        headers: {
          apikey: this.secretKey,
          // The legacy service_role key is a JWT and is also sent as a bearer token; the new
          // secret keys (sb_secret_…) are not JWTs and go in `apikey` only.
          ...(this.secretKey.startsWith('eyJ')
            ? { authorization: `Bearer ${this.secretKey}` }
            : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.log.error(`Storage request failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException({ code: 'STORAGE_UNAVAILABLE' });
    }
  }

  private async failed(
    action: string,
    res: Response,
    text?: string,
  ): Promise<ServiceUnavailableException> {
    const detail = (text ?? (await res.text().catch(() => ''))).slice(0, 300);
    this.log.error(`Storage could not ${action}: HTTP ${res.status} ${detail}`);
    return new ServiceUnavailableException({ code: 'STORAGE_ERROR' });
  }
}

/** Storage answers a missing file with 404, or with 400 and a "not found" body. */
function isNotFound(status: number, body: string): boolean {
  if (status === 404) return true;
  return /"(statusCode|status)"\s*:\s*"?404"?|not[_ ]found|NoSuchKey/i.test(
    body,
  );
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}
