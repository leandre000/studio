import { LoaderCircle } from 'lucide-react';
import {
  useEffect,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';

type NativeProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'aria-disabled'>;

interface ActionProps extends NativeProps {
  /**
   * Turns the button off and says why, next to it. The reason is required because
   * people on touch screens cannot hover to find out (TDB 3.13).
   */
  disabledReason?: string | undefined;
  /** Locks the button while the action runs. */
  loading?: boolean;
}

export interface ButtonProps extends ActionProps {
  /** Use one `primary` action on each screen. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** Says what happens: "Submit for review", never "Submit" or "OK". */
  children: ReactNode;
  /** The label while loading, such as "Submitting...". */
  loadingLabel?: string;
  icon?: ReactNode;
  fullWidth?: boolean;
}

export interface IconButtonProps extends ActionProps {
  /** Read out by screen readers, since the button shows no text. */
  label: string;
  children: ReactNode;
}

const RETRY_HINT_AFTER_MS = 10_000;

const spinner = <LoaderCircle className="s-spinner" size={18} strokeWidth={1.75} aria-hidden />;

/** True once something has been loading for ten seconds. */
function useIsSlow(loading: boolean): boolean {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      setIsSlow(true);
    }, RETRY_HINT_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [loading]);
  return isSlow;
}

interface ActionShellProps extends ActionProps {
  variantClass: string;
  fullWidth?: boolean;
}

function Action({
  variantClass,
  fullWidth = false,
  disabledReason,
  loading = false,
  className,
  onClick,
  type = 'button',
  children,
  ...rest
}: ActionShellProps) {
  const hintId = useId();
  const isSlow = useIsSlow(loading);
  const hint =
    disabledReason ??
    (isSlow ? 'This is taking longer than usual. You can wait, or reload and try again.' : '');

  // Stays focusable, so screen readers can reach it and read the reason. That means
  // the click has to be stopped here, including the submit of a form.
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabledReason !== undefined || loading) event.preventDefault();
    else onClick?.(event);
  };

  return (
    <span className={`s-action${fullWidth ? ' s-action--full' : ''}`}>
      <button
        {...rest}
        type={type}
        className={['s-btn', variantClass, className].filter(Boolean).join(' ')}
        aria-disabled={disabledReason !== undefined || undefined}
        aria-busy={loading || undefined}
        aria-describedby={hint ? hintId : rest['aria-describedby']}
        onClick={handleClick}
      >
        {children}
      </button>
      <span role="status" id={hintId} className="s-hint" hidden={!hint}>
        {hint}
      </span>
    </span>
  );
}

export function Button({
  variant = 'secondary',
  children,
  loadingLabel,
  icon,
  loading = false,
  ...rest
}: ButtonProps) {
  return (
    <Action {...rest} loading={loading} variantClass={`s-btn--${variant}`}>
      <span className="s-btn__labels">
        <span className="s-btn__label" data-hidden={loading || undefined}>
          {icon}
          {children}
        </span>
        <span className="s-btn__label" data-hidden={!loading || undefined}>
          {spinner}
          {loadingLabel ?? children}
        </span>
      </span>
    </Action>
  );
}

export function IconButton({ label, children, loading = false, ...rest }: IconButtonProps) {
  return (
    <Action
      {...rest}
      loading={loading}
      aria-label={label}
      variantClass="s-btn--secondary s-btn--icon"
    >
      {loading ? spinner : children}
    </Action>
  );
}
