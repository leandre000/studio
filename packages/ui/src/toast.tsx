import {
  createContext,
  use,
  useCallback,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import type { ShownToast, ToastList } from './toast-list.tsx';

export interface ToastMessage {
  kind: 'success' | 'info' | 'problem';
  title: string;
  detail?: string;
}

type List = ComponentType<Parameters<typeof ToastList>[0]>;

const ToastContext = createContext<((message: ToastMessage) => void) | null>(null);

/** Loads what shows the messages, for a page that has to work without a connection later. */
export const loadToastList = () => import('./toast-list.tsx');

/** Long enough for the page itself to load first, also on a slow connection. */
const LOAD_AFTER_MS = 2_000;

/** Shows a short message that goes away by itself. Not for anything people must act on. */
export function useToast(): (message: ToastMessage) => void {
  const show = use(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it');
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ShownToast[]>([]);
  const [List, setList] = useState<List | null>(null);

  const load = useCallback(async () => {
    try {
      const { ToastList } = await loadToastList();
      setList(() => ToastList);
    } catch {
      // The connection is gone. The message waits, and the next one tries again.
    }
  }, []);
  useEffect(() => {
    // Before the first message, so that one about a lost connection can be shown too.
    const later = setTimeout(() => void load(), LOAD_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, [load]);

  const show = useCallback(
    (message: ToastMessage) => {
      const id = crypto.randomUUID();
      // The newest good news replaces the one before, so that they never cover half a page.
      setToasts((all) => [
        ...all.filter(({ open, kind }) => open && kind === 'problem'),
        { ...message, id, open: true },
      ]);
      void load();
    },
    [load],
  );
  const close = useCallback((id: string) => {
    setToasts((all) => all.map((toast) => (toast.id === id ? { ...toast, open: false } : toast)));
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      {List && <List toasts={toasts} onClose={close} />}
    </ToastContext>
  );
}
