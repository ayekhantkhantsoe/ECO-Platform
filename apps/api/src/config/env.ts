import { PRODUCT_IMAGE_BUCKET } from '@eco/shared';
import { z } from 'zod';

/** Validated at boot by ConfigModule — the API refuses to start with bad config. */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.url(),
  SUPABASE_URL: z.union([z.url(), z.literal('')]).default(''),
  /**
   * Supabase secret key (or the legacy service_role key). Server only: it can read and write
   * every Storage object, so it is used for signed upload URLs and deletes and nothing else.
   * Empty = photo upload is switched off (the API answers 503 STORAGE_NOT_CONFIGURED).
   */
  SUPABASE_SECRET_KEY: z.string().default(''),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default(PRODUCT_IMAGE_BUCKET),
  /**
   * Lets the "Pay (test)" button mark an order paid without a card. Defaults to on outside
   * production. Replaced by Stripe (webhook-confirmed payments) later.
   */
  ALLOW_TEST_PAYMENTS: z.enum(['true', 'false']).optional(),
  /**
   * Order emails go out through Resend when this key is set. Empty = emails are not sent
   * (outside production they are printed to the API log instead).
   */
  RESEND_API_KEY: z.string().default(''),
  /** Sender shown on order emails. Resend only lets its sample sender mail your own address until you verify a domain. */
  EMAIL_FROM: z.string().default('ECO <onboarding@resend.dev>'),
  STRIPE_SECRET_KEY: z.string().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().default(''),
  /** Signing secret of the separate webhook endpoint for connected accounts, if there is one. */
  STRIPE_CONNECT_WEBHOOK_SECRET: z.string().default(''),
  /** Kind of seller account to create. Which ones are allowed depends on the platform's country. */
  STRIPE_CONNECT_ACCOUNT_TYPE: z.enum(['express', 'custom']).default('express'),
});

export type Env = z.infer<typeof envSchema>;
