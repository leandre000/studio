'use client';

import { Field } from '@studio/ui';

const LENGTH = 6;

/**
 * Six boxes on screen, but one text box underneath, so that pasting, filling in from the
 * phone and screen readers all work.
 */
export function CodeField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (code: string) => void;
  error: string | undefined;
}) {
  return (
    <Field label={label} error={error}>
      {(ids) => (
        <span className="group relative block">
          <input
            {...ids}
            className="peer absolute inset-0 z-10 size-full cursor-text opacity-0"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            title="The 6 digits from your authenticator app"
            required
            value={value}
            onChange={(event) => {
              onChange(event.target.value.replace(/\D/g, '').slice(0, LENGTH));
            }}
          />
          <span aria-hidden className="grid grid-cols-6 gap-2.5">
            {Array.from({ length: LENGTH }, (_, index) => (
              <span
                key={index}
                data-invalid={error !== undefined || undefined}
                data-next={index === Math.min(value.length, LENGTH - 1) || undefined}
                className="code-box"
              >
                {value[index]}
              </span>
            ))}
          </span>
        </span>
      )}
    </Field>
  );
}
