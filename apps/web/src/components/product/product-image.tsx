import type { ProductImage as Image } from '@eco/shared';
import { ImageOff } from 'lucide-react';
import NextImage from 'next/image';

import { publicEnv } from '@/lib/env';
import { cn } from '@/lib/utils';

/** Fits the catalog grid: 2 columns on phones, 3 on tablets, 4 on desktop. */
const GRID_SIZES = '(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 46vw';

/**
 * Product photo with a calm placeholder when there is none (spec §6: "generic
 * unavailable-image copy, not a broken-image icon alone").
 *
 * Photos come from our public Supabase Storage bucket and go through next/image (resized,
 * lazy-loaded). `className` sizes the box (e.g. `aspect-[4/5] w-full`); the photo fills it.
 * Pass `sizes` when the box isn't a grid card, so phones don't download a desktop-sized file,
 * and `priority` for the one big photo at the top of a page.
 */
export function ProductImage({
  image,
  name,
  className,
  sizes = GRID_SIZES,
  priority = false,
}: {
  image: Image | null;
  name: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  if (image) {
    return (
      <div
        className={cn(
          'relative overflow-hidden rounded-lg bg-muted',
          className,
        )}
      >
        <NextImage
          src={image.url}
          alt={name}
          fill
          sizes={sizes}
          priority={priority}
          // next/image only resizes files from the configured Storage host; a photo from
          // anywhere else (e.g. hand-entered demo data) is shown as it is instead of erroring.
          unoptimized={!isStorageUrl(image.url)}
          className="object-cover"
        />
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={name}
      className={cn(
        'flex items-center justify-center rounded-lg bg-muted text-muted-foreground',
        className,
      )}
    >
      <ImageOff aria-hidden className="size-6 opacity-60" />
    </div>
  );
}

function isStorageUrl(url: string): boolean {
  try {
    const host = new URL(publicEnv.supabaseUrl).hostname;
    return Boolean(host) && new URL(url).hostname === host;
  } catch {
    return false;
  }
}
