/**
 * Public (browser-safe) configuration. Only NEXT_PUBLIC_* values belong here;
 * server secrets must never be imported into client components.
 */
export const publicEnv = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api',
  /** This app's own origin. Used to build email links (sign-up confirmation, password reset). */
  siteUrl: (
    process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  ).replace(/\/+$/, ''),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabasePublishableKey:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  /** Show "Continue with Google". Turn on only after the Google provider is set up in Supabase. */
  authGoogleEnabled: process.env.NEXT_PUBLIC_AUTH_GOOGLE === 'true',
  /** Show "Continue with phone number". Needs Supabase's Phone provider + an SMS provider. */
  authPhoneEnabled: process.env.NEXT_PUBLIC_AUTH_PHONE === 'true',
  stripePublishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
};

/** False until the Supabase URL and publishable key are set in .env.local. */
export const isSupabaseConfigured = Boolean(
  publicEnv.supabaseUrl && publicEnv.supabasePublishableKey,
);
