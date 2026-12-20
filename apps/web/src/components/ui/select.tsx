import { ChevronDown } from 'lucide-react';
import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Native <select> (so phones keep their own picker and it works without JavaScript) with
 * the browser's arrow replaced by ours: the arrow sits at the end edge (right in English,
 * left in Arabic) with room for it, so text and arrow never crowd each other.
 * `className` styles the select itself (e.g. its height); `wrapperClassName` the box around it.
 */
function Select({
  className,
  wrapperClassName,
  children,
  ...props
}: React.ComponentProps<'select'> & { wrapperClassName?: string }) {
  return (
    <div className={cn('relative inline-block', wrapperClassName)}>
      <select
        data-slot="select"
        className={cn(
          'h-11 w-full min-w-36 appearance-none rounded-md border border-input bg-card ps-3 pe-10 text-sm font-medium text-foreground outline-none transition-colors duration-(--eco-motion-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}

export { Select };
