import { X } from 'lucide-react';
import { Dialog as Radix } from 'radix-ui';
import { startTransition, useRef, type ReactNode } from 'react';
import { IconButton } from './button.tsx';

export interface DialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The button that opens it. Focus returns there when it closes. */
  trigger?: ReactNode;
  title: string;
  /** What this is about, or what will happen. */
  description: string;
  /** Room for something to look at, such as slides. */
  wide?: boolean;
  children?: ReactNode;
  /** The main action first, then the way out. Wrap a button in `DialogClose` to close on press. */
  actions: ReactNode;
}

/** A sheet from the bottom on phones, and a centred window on larger screens. */
export function Dialog({
  trigger,
  title,
  description,
  wide,
  children,
  actions,
  onOpenChange,
  ...rest
}: DialogProps) {
  // Without a trigger, Radix leaves the keyboard at the top of the page when it closes.
  const cameFrom = useRef<Element>(null);
  const change = (open: boolean) => {
    if (!open) onOpenChange?.(false);
    // On a slow phone the button shows first that it was pressed, and the window follows.
    else
      startTransition(() => {
        onOpenChange?.(true);
      });
  };
  return (
    <Radix.Root {...rest} onOpenChange={change}>
      {trigger && <Radix.Trigger asChild>{trigger}</Radix.Trigger>}
      <Radix.Portal>
        <Radix.Overlay className="s-scrim" />
        <Radix.Content
          className="s-dialog"
          data-wide={wide || undefined}
          onOpenAutoFocus={() => {
            cameFrom.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            if (trigger) return;
            event.preventDefault();
            const before = cameFrom.current;
            const isThere = before?.isConnected && before !== document.body;
            const target = isThere ? before : document.querySelector('main');
            if (target instanceof HTMLElement) target.focus();
          }}
        >
          <Radix.Title className="s-dialog__title s-h2">{title}</Radix.Title>
          <Radix.Description className="s-dialog__text">{description}</Radix.Description>
          {children}
          <div className="s-dialog__actions">{actions}</div>
          <div className="s-dialog__close">
            <Radix.Close asChild>
              <IconButton label="Close">
                <X size={20} aria-hidden />
              </IconButton>
            </Radix.Close>
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

export function DialogClose({ children }: { children: ReactNode }) {
  return <Radix.Close asChild>{children}</Radix.Close>;
}
