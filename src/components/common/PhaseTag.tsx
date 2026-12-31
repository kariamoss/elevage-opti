import React from 'react';
import { useI18n, type TranslationKey } from '../../i18n';

export type PhaseId = 'stable' | 'enclosure' | 'mating' | 'cloning';

export const PHASE_META: Record<PhaseId, { num: string; label: string; key: TranslationKey }> = {
  stable: { num: '1', label: 'Étable', key: 'phase.stable' },
  enclosure: { num: '2', label: 'Enclos', key: 'phase.enclosure' },
  mating: { num: '3', label: 'Accoupler', key: 'phase.mating' },
  cloning: { num: '4', label: 'Cloner', key: 'phase.cloning' },
};

const PHASE_NUM_TO_ID: Record<string, PhaseId> = {
  '1': 'stable',
  '2': 'enclosure',
  '3': 'mating',
  '4': 'cloning',
};

export type PhaseTagVariant = 'inline' | 'bare' | 'onAccent';

interface PhaseTagProps {
  phase: PhaseId;
  variant?: PhaseTagVariant;
  className?: string;
}

export const PhaseTag: React.FC<PhaseTagProps> = ({
  phase,
  variant = 'inline',
  className = '',
}) => {
  const { t } = useI18n();
  const meta = PHASE_META[phase];
  const label = t(meta.key);

  if (variant === 'bare') {
    return (
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
        <span className="inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border border-white/20 bg-[#0c0d10] font-mono text-xs font-bold leading-none text-zinc-100">
          {meta.num}
        </span>
        <span>{label}</span>
      </span>
    );
  }

  if (variant === 'onAccent') {
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[#0c0d10]/30 bg-[#0c0d10]/15 font-mono text-[0.6875rem] font-bold leading-none text-[#0c0d10]">
          {meta.num}
        </span>
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border border-white/15 bg-[#1a1d24] py-[2px] pl-[2px] pr-1.5 align-baseline font-semibold leading-none text-[#f4f4f5] whitespace-nowrap ${className}`}
    >
      <span className="inline-flex h-[1.25em] min-w-[1.25em] shrink-0 items-center justify-center rounded-[3px] border border-white/20 bg-[#0c0d10] px-1 font-mono text-[0.85em] font-bold leading-none text-[#f4f4f5]">
        {meta.num}
      </span>
      <span className="text-[0.95em]">{label}</span>
    </span>
  );
};

// Matches optional French guillemets or English quotes around exact numbered phase references
const PHASE_TEXT_REGEX =
  /[«"]\s*(?:(1)\.?\s*(?:Étable|Stable)|(2)\.?\s*(?:Enclos|Paddock)|(3)\.?\s*(?:Accoupler|Mate)|(4)\.?\s*(?:Cloner|Clone))\s*[»"]|(?<![+\-−\w])(?:(1)\.?\s*(?:Étable|Stable)|(2)\.?\s*(?:Enclos|Paddock)|(3)\.?\s*(?:Accoupler|Mate)|(4)\.?\s*(?:Cloner|Clone))\b/g;

export function renderWithPhaseTags(
  text: string,
  variant: PhaseTagVariant = 'inline'
): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  PHASE_TEXT_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = PHASE_TEXT_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const num = match.slice(1).find(Boolean);
    const phase = num ? PHASE_NUM_TO_ID[num] : undefined;
    if (phase) {
      nodes.push(
        <PhaseTag key={`${match.index}-${phase}`} phase={phase} variant={variant} />
      );
    } else {
      nodes.push(match[0]);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex === 0) return text;
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}
