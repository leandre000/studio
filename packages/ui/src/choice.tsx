import { Check } from 'lucide-react';
import { Checkbox as RadixCheckbox, Switch as RadixSwitch } from 'radix-ui';
import { useId, type MouseEvent } from 'react';

export interface ChoiceProps {
  label: string;
  hint?: string | undefined;
  /** Turns the control off and says why. */
  disabledReason?: string | undefined;
  name?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

function useChoice(hint: string | undefined, disabledReason: string | undefined) {
  const id = useId();
  const note = disabledReason ?? hint;
  const isDisabled = disabledReason !== undefined;
  return {
    note,
    noteId: `${id}-hint`,
    controlProps: {
      id,
      'aria-describedby': note ? `${id}-hint` : undefined,
      'aria-disabled': isDisabled || undefined,
      // Radix leaves the control alone when the click was already handled.
      onClick: (event: MouseEvent) => {
        if (isDisabled) event.preventDefault();
      },
    },
  };
}

function ChoiceText({
  label,
  note,
  noteId,
  htmlFor,
}: {
  label: string;
  note: string | undefined;
  noteId: string;
  htmlFor: string;
}) {
  return (
    <span className="s-choice__text">
      <label className="s-choice__label" htmlFor={htmlFor}>
        {label}
      </label>
      {note && (
        <span className="s-hint" id={noteId}>
          {note}
        </span>
      )}
    </span>
  );
}

/** For agreeing to something, or picking several from a list. */
export function Checkbox({ label, hint, disabledReason, onCheckedChange, ...rest }: ChoiceProps) {
  const { note, noteId, controlProps } = useChoice(hint, disabledReason);
  return (
    <div className="s-choice">
      <RadixCheckbox.Root
        {...rest}
        {...controlProps}
        className="s-checkbox"
        onCheckedChange={(checked) => onCheckedChange?.(checked === true)}
      >
        <span className="s-checkbox__box">
          <RadixCheckbox.Indicator asChild>
            <Check size={18} strokeWidth={3.5} aria-hidden />
          </RadixCheckbox.Indicator>
        </span>
      </RadixCheckbox.Root>
      <ChoiceText label={label} note={note} noteId={noteId} htmlFor={controlProps.id} />
    </div>
  );
}

/** For a setting that takes effect at once. */
export function Switch({ label, hint, disabledReason, onCheckedChange, ...rest }: ChoiceProps) {
  const { note, noteId, controlProps } = useChoice(hint, disabledReason);
  return (
    <div className="s-choice s-choice--switch">
      <ChoiceText label={label} note={note} noteId={noteId} htmlFor={controlProps.id} />
      <RadixSwitch.Root
        {...rest}
        {...controlProps}
        className="s-switch"
        onCheckedChange={(checked) => onCheckedChange?.(checked)}
      >
        <span className="s-switch__track">
          <RadixSwitch.Thumb className="s-switch__thumb" />
        </span>
      </RadixSwitch.Root>
    </div>
  );
}
