import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';

/** Up, down and away. Buttons, so that it works without dragging. */
export function OrderTools({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <span className="flex">
      <button
        type="button"
        className="builder__tool"
        aria-label={`Move up: ${name}`}
        aria-disabled={index === 0}
        onClick={() => {
          if (index > 0) onMove(-1);
        }}
      >
        <ChevronUp size={20} strokeWidth={1.75} aria-hidden />
      </button>
      <button
        type="button"
        className="builder__tool"
        aria-label={`Move down: ${name}`}
        aria-disabled={index === count - 1}
        onClick={() => {
          if (index < count - 1) onMove(1);
        }}
      >
        <ChevronDown size={20} strokeWidth={1.75} aria-hidden />
      </button>
      <button
        type="button"
        className="builder__tool"
        aria-label={`Remove: ${name}`}
        onClick={onRemove}
      >
        <Trash2 size={18} strokeWidth={1.75} aria-hidden />
      </button>
    </span>
  );
}
