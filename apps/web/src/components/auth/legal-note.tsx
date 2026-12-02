import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';

/** "By continuing you agree to the Terms and Privacy Policy." Both point to /policies for now. */
export function LegalNote() {
  const t = useTranslations('auth');
  const link = (chunks: ReactNode) => (
    <Link
      href="/policies"
      className="text-primary underline underline-offset-4"
    >
      {chunks}
    </Link>
  );
  return (
    <p className="text-sm leading-relaxed text-muted-foreground">
      {t.rich('legal.agree', { terms: link, privacy: link })}
    </p>
  );
}
