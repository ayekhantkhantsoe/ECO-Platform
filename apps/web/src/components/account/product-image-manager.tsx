'use client';

import {
  imageUploadRequestSchema,
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  type ImageUploadTicket,
  type ManagedImage,
} from '@eco/shared';
import { ImagePlus, Star, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { ProductImage } from '@/components/product/product-image';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api-client';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const ACCEPT = Object.keys(PRODUCT_IMAGE_TYPES).join(',');

/** Seller/staff photo manager: add (uploaded straight to Storage), set cover, remove. */
export function ProductImageManager({
  productId,
  initial,
}: {
  productId: string;
  initial: ManagedImage[];
}) {
  const t = useTranslations('account.productImages');
  const [images, setImages] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const base = `/products/${productId}/images`;

  /** The signed-in user's token, read when needed so it is never stale. */
  async function token() {
    const supabase = createSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new ApiError(401, null);
    return { supabase, accessToken: data.session.access_token };
  }

  function message(e: unknown): string {
    const code = (e as ApiError | undefined)?.body as { code?: string } | null;
    const known = [
      'IMAGE_LIMIT',
      'IMAGE_REJECTED',
      'IMAGE_NOT_UPLOADED',
      'STORAGE_NOT_CONFIGURED',
      'STORAGE_UNAVAILABLE',
      'STORAGE_ERROR',
    ];
    if (e instanceof ApiError && code?.code && known.includes(code.code)) {
      return t(`errors.${code.code}` as 'errors.generic');
    }
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      return t('errors.forbidden');
    }
    return t('errors.generic');
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function onPick(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (input.current) input.current.value = '';
    if (list.length === 0) return;

    await run(async () => {
      let count = images.length;
      for (const file of list) {
        if (count >= MAX_PRODUCT_IMAGES) {
          setError(t('errors.IMAGE_LIMIT'));
          break;
        }
        const check = imageUploadRequestSchema.safeParse({
          contentType: file.type,
          size: file.size,
        });
        if (!check.success) {
          setError(
            t(
              file.size > PRODUCT_IMAGE_MAX_BYTES
                ? 'errors.tooBig'
                : 'errors.wrongType',
              { name: file.name },
            ),
          );
          continue;
        }
        const { supabase, accessToken } = await token();
        const ticket = await api<ImageUploadTicket>(`${base}/upload-url`, {
          method: 'POST',
          accessToken,
          body: JSON.stringify({ contentType: file.type, size: file.size }),
        });
        const { error: uploadError } = await supabase.storage
          .from(ticket.bucket)
          .uploadToSignedUrl(ticket.path, ticket.token, file, {
            contentType: file.type,
          });
        if (uploadError) throw uploadError;
        const next = await api<ManagedImage[]>(base, {
          method: 'POST',
          accessToken,
          body: JSON.stringify({ path: ticket.path }),
        });
        setImages(next);
        count = next.length;
      }
    });
  }

  function makeCover(id: string) {
    const ids = [id, ...images.filter((i) => i.id !== id).map((i) => i.id)];
    return run(async () => {
      const { accessToken } = await token();
      setImages(
        await api<ManagedImage[]>(`${base}/order`, {
          method: 'PUT',
          accessToken,
          body: JSON.stringify({ ids }),
        }),
      );
    });
  }

  function remove(id: string) {
    if (!window.confirm(t('confirmRemove'))) return Promise.resolve();
    return run(async () => {
      const { accessToken } = await token();
      setImages(
        await api<ManagedImage[]>(`${base}/${id}`, {
          method: 'DELETE',
          accessToken,
        }),
      );
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        {t('hint', {
          max: MAX_PRODUCT_IMAGES,
          mb: PRODUCT_IMAGE_MAX_BYTES / 1024 / 1024,
        })}
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {images.map((image, index) => (
          <li key={image.id} className="flex flex-col gap-2">
            <ProductImage
              image={{ url: image.url, alt: image.alt }}
              name={t('title')}
              sizes="(min-width: 1024px) 20vw, 45vw"
              className="aspect-[4/5] w-full"
            />
            <div className="flex items-center gap-2">
              {index === 0 ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium">
                  <Star aria-hidden className="size-4" />
                  {t('cover')}
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  disabled={busy}
                  onClick={() => makeCover(image.id)}
                >
                  {t('makeCover')}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="compact"
                disabled={busy}
                onClick={() => remove(image.id)}
                aria-label={t('remove')}
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <div>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => onPick(e.target.files)}
        />
        <Button
          type="button"
          disabled={busy || images.length >= MAX_PRODUCT_IMAGES}
          onClick={() => input.current?.click()}
        >
          <ImagePlus aria-hidden />
          {busy ? t('uploading') : t('add')}
        </Button>
      </div>
    </div>
  );
}
