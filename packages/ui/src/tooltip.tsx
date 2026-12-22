import { Tooltip as Radix } from 'radix-ui';
import type { ReactNode } from 'react';

/**
 * A short extra, such as a keyboard shortcut. Touch screens never show it, so it must
 * not hold anything a person needs.
 */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <Radix.Provider delayDuration={400}>
      <Radix.Root>
        <Radix.Trigger asChild>{children}</Radix.Trigger>
        <Radix.Portal>
          <Radix.Content className="s-tooltip" sideOffset={8} collisionPadding={12}>
            {text}
            <Radix.Arrow className="s-tooltip__arrow" />
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </Radix.Provider>
  );
}
