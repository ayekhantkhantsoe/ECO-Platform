import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ResetPasswordForm } from '@/components/auth/reset-password-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.reset');
  return { title: t('metaTitle'), robots: { index: false } };
}

/** A8 — set a new password (reached from the reset email via auth/confirm). */
export default function Page() {
  return <ResetPasswordForm />;
}
