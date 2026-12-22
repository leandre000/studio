import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { Toast as Radix } from 'radix-ui';
import { createContext, use, useCallback, useState, type ReactNode } from 'react';
import { IconButton } from './button.tsx';

export interface ToastMessage {
  kind: 'success' | 'info' | 'problem';
  title: string;
  detail?: string;
}

const ICONS = { success: CircleCheck, info: Info, problem: CircleAlert };

const ToastContext = createContext<((message: ToastMessage) => void) | null>(null);

/** Shows a short message that goes away by itself. Not for anything people must act on. */
export function useToast(): (message: ToastMessage) => void {
  const show = use(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it');
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<(ToastMessage & { id: string; open: boolean })[]>([]);

  const show = useCallback((message: ToastMessage) => {
    const id = crypto.randomUUID();
    // Closed ones have finished fading by now, so this is a good moment to drop them.
    setToasts((all) => [...all.filter((toast) => toast.open), { ...message, id, open: true }]);
  }, []);
  const close = (id: string) => {
    setToasts((all) => all.map((toast) => (toast.id === id ? { ...toast, open: false } : toast)));
  };

  return (
    <ToastContext value={show}>
      <Radix.Provider duration={6000} label="Message">
        {children}
        {toasts.map(({ id, open, kind, title, detail }) => {
          const Icon = ICONS[kind];
          return (
            <Radix.Root
              key={id}
              open={open}
              type={kind === 'problem' ? 'foreground' : 'background'}
              className={`s-toast s-toast--${kind}`}
              onOpenChange={() => {
                close(id);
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
    </ToastContext>
  );
}
