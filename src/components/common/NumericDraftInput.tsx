import React, { useEffect, useState } from 'react';

interface NumericDraftInputProps {
  id?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel: string;
  className?: string;
  liveCommit?: boolean;
  onCommit: (nextValue: number) => void;
}

/**
 * Number input that preserves intermediate editing drafts (including empty strings)
 * and commits cleanly on blur or Enter without triggering undo-spam per keystroke.
 * Set `liveCommit` when the caller updates live without undo-spam (e.g. number spinners).
 */
export const NumericDraftInput: React.FC<NumericDraftInputProps> = ({
  id,
  value,
  min = 0,
  max,
  step,
  ariaLabel,
  className = '',
  liveCommit = false,
  onCommit,
}) => {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      const fallback = min ?? 0;
      setDraft(String(fallback));
      if (fallback !== value) onCommit(fallback);
      return;
    }
    const parsed = Math.floor(Number(trimmed));
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    let clamped = Math.max(min, parsed);
    if (max !== undefined) clamped = Math.min(max, clamped);
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const rawText = e.target.value;
        setDraft(rawText);
        if (liveCommit) {
          const trimmed = rawText.trim();
          if (!trimmed || trimmed === '-') return;
          const parsed = Math.floor(Number(trimmed));
          if (!Number.isFinite(parsed)) return;
          if (parsed < min) return;
          if (max !== undefined && parsed > max) return;
          if (parsed !== value) onCommit(parsed);
        }
      }}
      onBlur={(e) => {
        setFocused(false);
        commitDraft(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft((e.target as HTMLInputElement).value);
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};
