import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { fieldClass, fieldErrorClass } from '../../primitives/field-styles';
import type { CmsFieldError } from '../../../lib/cms-api';
import type { FormOption } from '../../../lib/exercise-library-api';
import { cn } from '../../../lib/utils';

/**
 * The small pieces every Periodization form is built from: a labelled field
 * that shows the service's errors under its input, a section heading, a
 * dropdown for a short list, and toggles for a short list of several.
 */

/** A labelled input, with the service's errors and an optional hint under it. */
export function Field({
  label,
  htmlFor,
  errors,
  hint,
  optional,
  wide,
  children,
}: {
  label: string;
  htmlFor?: string;
  errors?: CmsFieldError[];
  hint?: string;
  optional?: boolean;
  /** Spans both columns. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn(wide && 'sm:col-span-2')}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-muted">
        {label} {optional && <span className="font-normal text-faint">(optional)</span>}
      </label>
      {children}
      {errors?.map((e, i) => (
        <p
          key={`${e.level}:${e.field}:${e.code}:${i}`}
          className={cn('mt-1.5 text-xs', e.level === 'error' ? 'text-danger' : 'text-warning')}
        >
          {e.message}
        </p>
      ))}
      {hint && <p className="mt-1.5 text-xs text-faint">{hint}</p>}
    </div>
  );
}

/** A heading between groups of fields. */
export function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 pt-1.5 sm:col-span-2">
      <span className="label text-faint">{children}</span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

/** One pick from a short list. Retired rows show only when already held. */
export function ChoiceSelect({
  id,
  options,
  value,
  onChange,
  placeholder = 'None',
  hasError,
}: {
  id: string;
  options: readonly FormOption[];
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  placeholder?: string;
  hasError?: boolean;
}) {
  const shown = options.filter((o) => o.active || o.code === value);
  return (
    <div className="relative">
      <select
        id={id}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        className={cn(fieldClass, 'cursor-pointer appearance-none pr-9', hasError && fieldErrorClass)}
      >
        <option value="">{placeholder}</option>
        {shown.map((o) => (
          <option key={o.code} value={o.code}>
            {o.name}
            {o.active ? '' : ' (retired)'}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden
        size={16}
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-faint"
      />
    </div>
  );
}

/** Several picks from a short list, as toggles. */
export function ChoiceToggles({
  label,
  options,
  value,
  onToggle,
}: {
  label: string;
  options: readonly FormOption[];
  value: readonly string[];
  onToggle: (code: string) => void;
}) {
  const shown = options.filter((o) => o.active || value.includes(o.code));
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {shown.map((o) => {
        const isOn = value.includes(o.code);
        return (
          <button
            key={o.code}
            type="button"
            aria-pressed={isOn}
            onClick={() => onToggle(o.code)}
            className={cn(
              'h-9 rounded-md border px-3 text-[13px] transition-colors',
              isOn
                ? 'border-primary bg-primary-bg text-ink'
                : 'border-border bg-surface-2 text-muted hover:border-faint hover:text-ink',
            )}
          >
            {o.name}
            {!o.active && <span className="ml-1 text-faint">(retired)</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The status of an exercise or a row, as a small coloured tag. */
export function StatusTag({ status }: { status: string }) {
  const tone =
    status === 'published' || status === 'active'
      ? 'text-primary border-primary/40'
      : status === 'draft'
        ? 'text-warning border-warning/40'
        : 'text-faint border-border';
  return (
    <span className={cn('rounded-sm border px-1.5 py-0.5 font-mono text-[11px] uppercase', tone)}>
      {status}
    </span>
  );
}

/** A dismissible banner for an error that is not about one field. */
export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <p
      role="alert"
      className="flex items-start justify-between gap-4 rounded-md border border-danger/40 bg-danger/8 px-3.5 py-3 text-[13px]"
    >
      {message}
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="shrink-0 text-muted hover:text-ink">
          Dismiss
        </button>
      )}
    </p>
  );
}
