/** Message keys under `auth.errors` in messages/*.json. */
export type AuthErrorKey =
  | 'invalidCredentials'
  | 'emailInvalid'
  | 'passwordRequired'
  | 'passwordWeak'
  | 'passwordMismatch'
  | 'samePassword'
  | 'nameRequired'
  | 'rateLimited'
  | 'linkExpired'
  | 'accountMayExist'
  | 'notConfigured'
  | 'phoneInvalid'
  | 'codeInvalid'
  | 'smsFailed'
  | 'generic';

export type AuthField =
  'fullName' | 'email' | 'password' | 'confirmPassword' | 'phone' | 'code';

/** Returned by every auth Server Action and rendered by the form that called it. */
export type AuthFormState = {
  /** Form-level error, shown in an alert above the fields. */
  error?: AuthErrorKey;
  fieldErrors?: Partial<Record<AuthField, AuthErrorKey>>;
  /** Echo of what the user typed, so a failed submit doesn't wipe the form. */
  values?: Partial<Record<'fullName' | 'email', string>>;
  /** A link or email was sent (reset / resend). */
  sent?: boolean;
};

export const PASSWORD_MIN_LENGTH = 8;

/**
 * Same rule as Supabase → Authentication → Providers → Email:
 * minimum length 8, "letters and digits" required. Keep both in step.
 */
export function passwordChecks(password: string) {
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    // Supabase's "letters and digits" rule counts Latin letters only.
    letterAndNumber: /[a-z]/i.test(password) && /\d/.test(password),
  };
}

export function isStrongPassword(password: string): boolean {
  const checks = passwordChecks(password);
  return checks.length && checks.letterAndNumber;
}

export function isEmail(value: string): boolean {
  // Deliberately loose: Supabase does the real check and sends the confirmation email.
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/** Maps Supabase Auth error codes to our message keys. Unknown codes fall back to "generic". */
export function authErrorKey(code: string | undefined): AuthErrorKey {
  switch (code) {
    case 'invalid_credentials':
      return 'invalidCredentials';
    case 'weak_password':
      return 'passwordWeak';
    case 'same_password':
      return 'samePassword';
    case 'email_address_invalid':
      return 'emailInvalid';
    case 'sms_send_failed':
      return 'smsFailed';
    case 'phone_provider_disabled':
      return 'notConfigured';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
    case 'over_sms_send_rate_limit':
      return 'rateLimited';
    case 'otp_expired':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_code_verifier':
      return 'linkExpired';
    // Say nothing that confirms an account exists for this email.
    case 'user_already_exists':
    case 'email_exists':
      return 'accountMayExist';
    default:
      return 'generic';
  }
}
