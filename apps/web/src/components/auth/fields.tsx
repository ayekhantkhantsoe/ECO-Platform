'use client';

import { AlertCircle, Check, Circle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';

import { passwordChecks, type AuthErrorKey } from '@/lib/auth/validation';
import { cn } from '@/lib/utils';

const inputClass =
  'h-12 w-full rounded-md border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive';

type FieldProps = Omit<ComponentProps<'input'>, 'id'> & {
  label: string;
  error?: AuthErrorKey;
  /** Extra content under the input (rules, hints). */
  hint?: ReactNode;
  /** Right-aligned content on the label row, e.g. "Forgot password?". */
  labelAside?: ReactNode;
};

/** Labelled input with an error message wired to aria-describedby. */
export function TextField({
  label,
  error,
  hint,
  labelAside,
  className,
  ...input
}: FieldProps) {
  const t = useTranslations('auth.errors');
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {labelAside}
      </div>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(inputClass, className)}
        {...input}
      />
      {error ? (
        <p
          id={errorId}
          className="flex items-start gap-1.5 text-sm text-destructive"
        >
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t(error)}
        </p>
      ) : null}
      {hint ? <div id={hintId}>{hint}</div> : null}
    </div>
  );
}

/** Password input with a Show/Hide toggle. Paste and password managers always work. */
export function PasswordField({
  className,
  ...props
}: Omit<FieldProps, 'type'>) {
  const t = useTranslations('auth.fields');
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <TextField
        {...props}
        type={visible ? 'text' : 'password'}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn('pe-20', className)}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        aria-label={visible ? t('hidePasswordLabel') : t('showPasswordLabel')}
        // Sits over the input's end edge; top offset = label row (20px) + gap (6px) + 4px.
        className="absolute end-1 top-[30px] h-10 rounded-md px-3 text-sm font-semibold text-primary hover:bg-muted"
      >
        {visible ? t('hide') : t('show')}
      </button>
    </div>
  );
}

/** Live checklist under a new-password field. Text says done/not yet, never color alone. */
export function PasswordRules({ password }: { password: string }) {
  const t = useTranslations('auth.rules');
  const checks = passwordChecks(password);
  const rows = [
    { key: 'length', ok: checks.length },
    { key: 'letterAndNumber', ok: checks.letterAndNumber },
  ] as const;

  return (
    <ul className="mt-1 flex flex-col gap-1 text-sm">
      {rows.map(({ key, ok }) => (
        <li
          key={key}
          className={cn(
            'flex items-center gap-2',
            ok ? 'text-success' : 'text-muted-foreground',
          )}
        >
          {ok ? (
            <Check aria-hidden className="size-4" />
          ) : (
            <Circle aria-hidden className="size-4" />
          )}
          {t(key)}
          <span className="sr-only">· {ok ? t('done') : t('notYet')}</span>
        </li>
      ))}
    </ul>
  );
}

/** Form-level message. `tone="error"` is announced as an alert. */
export function FormMessage({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm leading-relaxed',
        tone === 'error' &&
          'border-destructive/30 bg-destructive-surface text-destructive',
        tone === 'success' &&
          'border-success/30 bg-success-surface text-success',
        tone === 'info' && 'border-border bg-card text-foreground',
      )}
    >
      {tone === 'error' ? (
        <AlertCircle aria-hidden className="mt-0.5 size-5 shrink-0" />
      ) : (
        <Check aria-hidden className="mt-0.5 size-5 shrink-0" />
      )}
      <div>{children}</div>
    </div>
  );
}

export function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {children}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
