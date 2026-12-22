import { CircleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export interface FieldText {
  label: string;
  hint?: string | undefined;
  /** Says what is wrong and how to fix it. */
  error?: string | undefined;
  /** Turns the field off and says why. */
  disabledReason?: string | undefined;
}

export interface FieldIds {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

/** Label, control and messages, joined up for screen readers. */
export function Field({
  label,
  hint,
  error,
  disabledReason,
  children,
}: FieldText & { children: (ids: FieldIds) => ReactNode }) {
  const id = useId();
  const note = disabledReason ?? hint;
  const describedBy = [note && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="s-field">
      <label className="s-field__label" htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {note && (
        <p className="s-hint" id={`${id}-hint`}>
          {note}
        </p>
      )}
      {/* Always present, so a new message is read out when it appears. */}
      <div aria-live="polite">
        {error && (
          <p className="s-error" id={`${id}-error`}>
            <CircleAlert size={16} strokeWidth={2} aria-hidden />
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
