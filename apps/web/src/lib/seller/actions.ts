'use server';

import {
  SELLER_SAMPLES_MAX,
  sellerApplicationSchema,
  type SellerApplicationInput,
} from '@eco/shared';
import { refresh } from 'next/cache';

import { ApiError } from '@/lib/api-client';
import { apiAsUser, errorCode } from '@/lib/api-server';

// The API validates everything again; these actions translate form data and errors.

export type ApplyState = {
  error?: 'invalid' | 'exists' | 'category' | 'failed' | 'signedOut';
  /** What was typed, so a failed submit keeps it. */
  values?: Record<string, string | string[]>;
};

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** Apply to sell on ECO. */
export async function applyToSell(
  _prev: ApplyState,
  formData: FormData,
): Promise<ApplyState> {
  const categoryIds = formData
    .getAll('categoryIds')
    .filter((v): v is string => typeof v === 'string');

  const values: Record<string, string | string[]> = {
    shopName: text(formData, 'shopName'),
    phone: text(formData, 'phone'),
    businessType: text(formData, 'businessType') || 'INDIVIDUAL',
    licenseNumber: text(formData, 'licenseNumber'),
    categoryIds,
  };
  const samples: SellerApplicationInput['samples'] = [];
  for (let i = 0; i < SELLER_SAMPLES_MAX; i++) {
    const name = text(formData, `sampleName${i}`);
    const description = text(formData, `sampleDescription${i}`);
    const price = text(formData, `samplePrice${i}`);
    values[`sampleName${i}`] = name;
    values[`sampleDescription${i}`] = description;
    values[`samplePrice${i}`] = price;
    if (!name) continue;
    samples.push({
      name,
      ...(description ? { description } : {}),
      ...(price && Number.isFinite(Number(price))
        ? { priceAed: Number(price) }
        : {}),
    });
  }

  const parsed = sellerApplicationSchema.safeParse({
    shopName: values.shopName,
    phone: values.phone,
    businessType: values.businessType,
    ...(values.licenseNumber ? { licenseNumber: values.licenseNumber } : {}),
    categoryIds,
    samples,
    acceptedTerms: formData.get('acceptedTerms') === 'on',
  });
  if (!parsed.success) return { error: 'invalid', values };

  try {
    await apiAsUser('/seller/application', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { error: 'signedOut', values };
    }
    const code = errorCode(error);
    if (code === 'APPLICATION_EXISTS') return { error: 'exists', values };
    if (code === 'INVALID_CATEGORY') return { error: 'category', values };
    return { error: 'failed', values };
  }
  refresh();
  return {};
}

/** Staff: approve an application (shop goes live, applicant becomes a seller). */
export async function approveApplication(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  if (!id) return;
  await apiAsUser(`/admin/seller-applications/${id}/approve`, {
    method: 'POST',
    body: '{}',
  }).catch(ignoreDecided);
  refresh();
}

/** Staff: reject an application with a reason the applicant will see. */
export async function rejectApplication(formData: FormData): Promise<void> {
  const id = text(formData, 'id');
  const reason = text(formData, 'reason');
  if (!id || reason.length < 3) return;
  await apiAsUser(`/admin/seller-applications/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  }).catch(ignoreDecided);
  refresh();
}

/** Someone else decided first: nothing to do, the refreshed list shows it. */
function ignoreDecided(error: unknown) {
  if (errorCode(error) === 'ALREADY_DECIDED') return;
  throw error;
}
