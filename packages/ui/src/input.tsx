import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes, type Ref, type TextareaHTMLAttributes } from 'react';
import { Field, type FieldText } from './field.tsx';

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'disabled' | 'id' | 'className'>;

export interface InputProps extends NativeProps, FieldText {
  ref?: Ref<HTMLInputElement>;
}

export function Input({ label, hint, error, disabledReason, type = 'text', ...rest }: InputProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  const isPassword = type === 'password';
  const isDisabled = disabledReason !== undefined;
  return (
    <Field label={label} hint={hint} error={error} disabledReason={disabledReason}>
      {(ids) => (
        <span className="s-input-wrap">
          <input
            {...rest}
            {...ids}
            type={isPassword && isRevealed ? 'text' : type}
            className={isPassword ? 's-input s-input--trailing' : 's-input'}
            readOnly={isDisabled || rest.readOnly}
            aria-disabled={isDisabled || undefined}
          />
          {isPassword && !isDisabled && (
            <button
              type="button"
              className="s-input__trailing"
              aria-label={isRevealed ? 'Hide password' : 'Show password'}
              onClick={() => {
                setIsRevealed(!isRevealed);
              }}
            >
              {isRevealed ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
            </button>
          )}
        </span>
      )}
    </Field>
  );
}

export interface TextareaProps
  extends
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'disabled' | 'id' | 'className'>,
    FieldText {
  ref?: Ref<HTMLTextAreaElement>;
}

/** For a few sentences. It grows with the text, and can be made larger by hand. */
export function Textarea({ label, hint, error, disabledReason, rows = 3, ...rest }: TextareaProps) {
  const isDisabled = disabledReason !== undefined;
  return (
    <Field label={label} hint={hint} error={error} disabledReason={disabledReason}>
      {(ids) => (
        <textarea
          {...rest}
          {...ids}
          rows={rows}
          className="s-input s-textarea"
          readOnly={isDisabled || rest.readOnly}
          aria-disabled={isDisabled || undefined}
        />
      )}
    </Field>
  );
}
