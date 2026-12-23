import { Dialog as Radix } from 'radix-ui';
import type { ReactNode } from 'react';

export interface MomentProps {
  title: string;
  text: string;
  /** The big sign above the title. */
  sign: ReactNode;
  /** What is behind everything, such as a landscape. */
  scene?: ReactNode;
  children?: ReactNode;
  /** One button, which should call `onClose`. */
  action: ReactNode;
  onClose: () => void;
}

/** Fills the screen for a moment worth stopping for. It is a dialog, so Escape closes it. */
export function Moment({ title, text, sign, scene, children, action, onClose }: MomentProps) {
  return (
    <Radix.Root open onOpenChange={onClose}>
      <Radix.Portal>
        <Radix.Content className="s-moment">
          {scene}
          <div className="s-moment__body">
            <span className="s-moment__sign">{sign}</span>
            <Radix.Title className="s-display">{title}</Radix.Title>
            <Radix.Description className="s-moment__text">{text}</Radix.Description>
            {children}
            <div className="s-moment__action">{action}</div>
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
