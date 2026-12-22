'use client';

import { Input } from '@studio/ui';
import { PasswordRules } from './form-parts.tsx';

export function NewPasswordField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (password: string) => void;
  error: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Input
        label={label}
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={256}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        error={error}
      />
      <PasswordRules password={value} />
    </div>
  );
}
