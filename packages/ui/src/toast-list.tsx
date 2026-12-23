import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { Toast as Radix } from 'radix-ui';
import { IconButton } from './button.tsx';
import type { ToastMessage } from './toast.tsx';

export interface ShownToast extends ToastMessage {
  id: string;
  open: boolean;
}

const ICONS = { success: CircleCheck, info: Info, problem: CircleAlert };

/** The messages on the screen. A file of its own, so that it can load after the page. */
export function ToastList({
  toasts,
  onClose,
}: {
  toasts: readonly ShownToast[];
  onClose: (id: string) => void;
}) {
  return (
    <Radix.Provider duration={6000} label="Message">
      {toasts.map(({ id, open, kind, title, detail }) => {
        const Icon = ICONS[kind];
        return (
          <Radix.Root
            key={id}
            open={open}
            type={kind === 'problem' ? 'foreground' : 'background'}
            className={`s-toast s-toast--${kind}`}
            onOpenChange={() => {
              onClose(id);
            }}
          >
            <Icon size={24} aria-hidden />
            <div>
              <Radix.Title className="s-toast__title">{title}</Radix.Title>
              {detail && <Radix.Description className="s-hint">{detail}</Radix.Description>}
            </div>
            <Radix.Close asChild>
              <IconButton label="Close message">
                <X size={20} aria-hidden />
              </IconButton>
            </Radix.Close>
          </Radix.Root>
        );
      })}
      <Radix.Viewport className="s-toasts" />
    </Radix.Provider>
  );
}
