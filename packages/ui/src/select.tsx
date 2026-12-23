import { getNonce } from 'get-nonce';
import { Check, ChevronDown } from 'lucide-react';
import { Select as Radix } from 'radix-ui';
import { Field, type FieldText } from './field.tsx';

export interface SelectProps extends FieldText {
  options: readonly { value: string; label: string }[];
  placeholder?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

export function Select({
  label,
  hint,
  error,
  disabledReason,
  options,
  placeholder = 'Choose one',
  ...rest
}: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} disabledReason={disabledReason}>
      {(ids) => (
        <Radix.Root {...rest} disabled={disabledReason !== undefined}>
          <Radix.Trigger {...ids} className="s-input s-select">
            <Radix.Value placeholder={placeholder} />
            <Radix.Icon asChild>
              <ChevronDown size={20} aria-hidden />
            </Radix.Icon>
          </Radix.Trigger>
          <Radix.Portal>
            <Radix.Content className="s-select__list" position="popper" sideOffset={8}>
              {/* It adds a style of its own, which a strict security policy needs the nonce for. */}
              <Radix.Viewport nonce={getNonce()}>
                {options.map((option) => (
                  <Radix.Item key={option.value} value={option.value} className="s-select__option">
                    <Radix.ItemText>{option.label}</Radix.ItemText>
                    <Radix.ItemIndicator>
                      <Check size={18} strokeWidth={2.5} aria-hidden />
                    </Radix.ItemIndicator>
                  </Radix.Item>
                ))}
              </Radix.Viewport>
            </Radix.Content>
          </Radix.Portal>
        </Radix.Root>
      )}
    </Field>
  );
}
