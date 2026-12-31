import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { CaptureTravelCommands } from '../../data';
import { useI18n } from '../../i18n';
import { useBreedingStore } from '../../store/useBreedingStore';

interface CaptureTravelCommandProps {
  travel: CaptureTravelCommands;
}

/**
 * Clickable Dofus /travel command chip.
 * Copies the /travel command on click (Dofus automatically teleports to the nearest zaap).
 */
export const CaptureTravelCommand: React.FC<CaptureTravelCommandProps> = ({ travel }) => {
  const { notifyToast } = useBreedingStore();
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(travel.copy);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
      notifyToast(t('common.commandCopied', { cmd: travel.copy }), 'success', false);
    } catch {
      notifyToast(t('common.clipboardDenied'), 'error', false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={t('common.copyCommandTitle', { cmd: travel.copy })}
      aria-label={t('common.copyCommandAria', { cmd: travel.display })}
      className={`inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[0.6875rem] font-semibold tabular-nums transition ${
        copied
          ? 'border-emerald-400/45 bg-[#1a1d24] text-emerald-200'
          : 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/30 hover:bg-[#27272a] hover:text-zinc-100'
      }`}
    >
      {copied ? (
        <Check className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
      )}
      <span className="truncate">{travel.display}</span>
      {copied && (
        <span className="font-sans text-[0.625rem] font-semibold text-emerald-300">
          {t('common.copied')}
        </span>
      )}
    </button>
  );
};
