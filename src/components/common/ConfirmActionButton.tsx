import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { useI18n } from '../../i18n';

interface ConfirmActionButtonProps {
  label: React.ReactNode;
  icon?: React.ReactNode;
  confirmLabel?: string;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
  tone?: 'danger' | 'amber' | 'neutral';
  className?: string;
  onConfirm: () => void;
}

/**
 * Two-step inline confirmation button:
 * First click arms the action for 4s (showing explicit Confirm + Cancel),
 * preventing accidental mass deletions or overwrites without blocking modals.
 */
export const ConfirmActionButton: React.FC<ConfirmActionButtonProps> = ({
  label,
  icon,
  confirmLabel,
  title,
  ariaLabel,
  disabled = false,
  tone = 'danger',
  className = '',
  onConfirm,
}) => {
  const { t } = useI18n();
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArmed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armed]);

  if (armed) {
    const confirmStyle =
      tone === 'danger'
        ? 'bg-rose-500 text-white hover:bg-rose-400 border-rose-400'
        : tone === 'amber'
        ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300 border-amber-300'
        : 'bg-zinc-200 text-zinc-950 hover:bg-white border-zinc-200';

    return (
      <div className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-950 p-0.5 shadow-lg">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
            onConfirm();
          }}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[0.7rem] font-bold transition ${confirmStyle}`}
        >
          {tone === 'danger' ? (
            <AlertTriangle className="h-3 w-3" />
          ) : (
            <Check className="h-3 w-3" />
          )}
          <span>{confirmLabel ?? t('common.confirm')}</span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
          }}
          aria-label={t('common.cancelConfirmAria')}
          title={t('common.cancel')}
          className="inline-flex items-center justify-center rounded-md p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        setArmed(true);
      }}
      className={className}
    >
      {icon}
      {label}
    </button>
  );
};
