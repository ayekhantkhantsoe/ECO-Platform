import { redirect } from '@/i18n/navigation';
import { getLocale } from 'next-intl/server';

/** /account opens on the profile (U1). */
export default async function AccountPage() {
  redirect({ href: '/account/profile', locale: await getLocale() });
}
