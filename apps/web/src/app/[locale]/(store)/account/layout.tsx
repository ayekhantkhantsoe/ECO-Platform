import { AccountNav } from '@/components/account/account-nav';

/** Account area (U1/U2): side navigation on desktop, a scrolling tab row on phones. */
export default function AccountLayout({
  children,
}: LayoutProps<'/[locale]/account'>) {
  return (
    <div className="flex flex-col gap-6 py-6 lg:flex-row lg:gap-10 lg:py-8">
      <aside className="lg:w-60 lg:shrink-0">
        <AccountNav />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
