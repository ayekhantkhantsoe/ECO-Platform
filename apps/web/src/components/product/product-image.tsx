import type { ProductImage as Image } from '@eco/shared';
import { ImageOff } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Product photo with a calm placeholder when there is none (spec §6: "generic
 * unavailable-image copy, not a broken-image icon alone"). Uses <img> until the image host
 * (Supabase Storage) is chosen; then switch to next/image with remotePatterns.
 */
export function ProductImage({
  image,
  name,
  className,
}: {
  image: Image | null;
  name: string;
  className?: string;
}) {
  if (image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- see comment above
      <img
        src={image.url}
        alt={name}
        loading="lazy"
        className={cn('rounded-lg bg-muted object-cover', className)}
      />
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
