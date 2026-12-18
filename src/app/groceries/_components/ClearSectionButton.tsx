"use client";
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';

/** How long the armed state waits for the second tap before resetting. */
const ARM_WINDOW_MS = 3000;
/** Second taps sooner than this are treated as an accidental double-tap. */
const MIN_CONFIRM_DELAY_MS = 350;

/**
 * Two-tap, in-place confirmation for clearing a section — no modal.
 *
 * The first tap arms the button: it turns red and reads "Clear N?".
 * A second tap within a few seconds clears; otherwise it quietly resets. A
 * second tap that lands almost instantly is ignored, so a fumbled double-tap
 * can't wipe a section. The caller still offers Undo afterwards.
 *
 * Armed state is tied to the item count it was armed for: if the section
 * changes in the meantime (an item added, moved, or synced from another
 * device), the button disarms rather than confirming a number you never saw.
 */
export default function ClearSectionButton({
  count,
  sectionTitle,
  onConfirm,
}: {
  count: number;
  sectionTitle: string;
  onConfirm: () => void;
}) {
  const [armedFor, setArmedFor] = useState<number | null>(null);
  const armedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const armed = armedFor !== null && armedFor === count;
  const noun = `${count} item${count === 1 ? '' : 's'}`;

  const disarm = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setArmedFor(null);
  };

  const handleClick = () => {
    if (!armed) {
      armedAt.current = Date.now();
      setArmedFor(count);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(disarm, ARM_WINDOW_MS);
      return;
    }
    if (Date.now() - armedAt.current < MIN_CONFIRM_DELAY_MS) return;
    disarm();
    onConfirm();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={armed ? `Tap again to delete all ${noun} from ${sectionTitle}` : `Delete all items from ${sectionTitle}`}
      aria-live="polite"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
        padding: '6px 10px', fontSize: '0.8rem', fontWeight: 600,
        borderRadius: 999,
        border: `1px solid ${armed ? 'var(--danger-color)' : 'var(--hairline-strong)'}`,
        background: armed ? 'var(--danger-color)' : 'transparent',
        color: armed ? '#fff' : 'var(--danger-color)',
        cursor: 'pointer', touchAction: 'manipulation',
        transition: 'background 150ms ease, color 150ms ease, border-color 150ms ease',
        whiteSpace: 'nowrap',
      }}
    >
      {/* Kept short on purpose: anything longer than "Clear all" pushed the
          section title onto a second line on 375–393px iPhones, so the whole
          section jumped down while armed. The red fill and "?" carry the
          "tap again" cue; the full sentence is in aria-label. */}
      <Trash2 size={14} /> {armed ? `Clear ${count}?` : 'Clear all'}
    </button>
  );
}
