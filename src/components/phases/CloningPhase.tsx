import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ArrowRight,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
import {
  GUIDE_CHAPTER_META,
  useBreedingStore,
} from '../../store/useBreedingStore';
import {
  CloningPairPlan,
  EstimatedSterileItem,
  ExtractionItem,
  HeldCloningMount,
  MountNode,
  Sex,
} from '../../types/breeding';
import { MountBadge, MountIcon } from '../common/MountBadge';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { SexIcon } from '../common/SexIcon';
import { PhaseTag } from '../common/PhaseTag';
import { stabilizeOrderByKey } from '../../utils/stabilizeOrder';

const EMERALD_ACTION_BTN =
  'inline-flex min-h-8 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200';

/**
 * Preserves the visible order of cloning pairs during an active cloning wave so
 * clicking "Valider +1" on a multi-pair card never causes rows to jump under the cursor.
 */
export function stabilizeCloningPairsOrder(
  pairs: CloningPairPlan[],
  anchoredIds: string[] | undefined
): { orderedPairs: CloningPairPlan[]; nextAnchoredIds: string[] } {
  const { orderedItems, nextAnchoredKeys } = stabilizeOrderByKey(
    pairs,
    (p) => p.id,
    anchoredIds
  );
  return { orderedPairs: orderedItems, nextAnchoredIds: nextAnchoredKeys };
}

interface MountChoiceButtonProps {
  node: MountNode;
  sex: Sex;
  onClick: () => void;
  title: string;
  disabled?: boolean;
}

const MountChoiceButton: React.FC<MountChoiceButtonProps> = ({
  node,
  sex,
  onClick,
  title,
  disabled = false,
}) => {
  const { getMountName } = useI18n();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      className="inline-flex min-h-8 max-w-full min-w-0 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-[#1a1d24] px-2.5 py-1 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200 disabled:pointer-events-none disabled:opacity-60"
    >
      <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
      <MountIcon node={node} sizeClass="h-7 w-7" px={28} />
      <span className="truncate">{getMountName(node)}</span>
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded p-1 ${
          sex === 'M'
            ? 'bg-sky-500/20 text-sky-300'
            : 'bg-pink-500/20 text-pink-300'
        }`}
      >
        <SexIcon sex={sex} className="h-3.5 w-3.5" />
      </span>
    </button>
  );
};

interface HeldMountChipProps {
  item: HeldCloningMount;
  node: MountNode;
}

const HeldMountChip: React.FC<HeldMountChipProps> = ({ item, node }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const count = item.count ?? 1;
  const fullTitle = item.reason
    ? isEn
      ? `${item.reason} — held for the next cycle`
      : `${item.reason} — ${count > 1 ? 'conservées' : 'conservée'} pour le prochain cycle`
    : undefined;
  return (
    <span
      title={fullTitle}
      className="inline-flex flex-wrap items-center gap-1.5"
    >
      {count > 1 && (
        <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-xs font-bold text-zinc-200 tabular-nums">
          ×{count}
        </span>
      )}
      <MountBadge
        node={node}
        sex={item.sex}
        showGen={false}
        compact
      />
      {item.reason && (
        <span className="text-xs text-zinc-400">· {item.reason}</span>
      )}
    </span>
  );
};

interface HeldMountsLineProps {
  held: HeldCloningMount[];
  byId: Record<string, MountNode>;
  label: string;
}

const HeldMountsLine: React.FC<HeldMountsLineProps> = ({
  held,
  byId,
  label,
}) => {
  if (held.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-sm">
      <span className="text-zinc-400">{label}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {held.map((item, idx) => (
          <HeldMountChip
            key={`${item.nodeId}_${item.sex}_${idx}`}
            item={item}
            node={byId[item.nodeId]}
          />
        ))}
      </div>
    </div>
  );
};

interface CloningPairRowProps {
  pair: CloningPairPlan;
  byId: Record<string, MountNode>;
  onResolve: (pair: CloningPairPlan, chosen: 'left' | 'right') => void;
  highlightBeginnerCue?: boolean;
  disabled?: boolean;
}

const CloningPairRow: React.FC<CloningPairRowProps> = ({
  pair,
  byId,
  onResolve,
  highlightBeginnerCue = false,
  disabled = false,
}) => {
  const { locale, getMountName } = useI18n();
  const isEn = locale === 'en';
  const leftNode = byId[pair.left.nodeId];
  const rightNode = byId[pair.right.nodeId];
  const rowTitle = pair.decisionHint
    ? `${pair.explanation} · ${pair.decisionHint}`
    : pair.explanation;

  if (pair.kind === 'identical') {
    return (
      <div
        title={rowTitle}
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <MountBadge
            node={leftNode}
            sex={pair.left.sex}
            showGen={false}
            compact
          />
          {pair.repeatCount > 1 && (
            <span className="shrink-0 font-mono text-xs text-zinc-400 tabular-nums">
              {pair.repeatCount} {isEn ? 'pairs' : 'paires'}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onResolve(pair, 'left')}
          title={rowTitle}
          className={`${EMERALD_ACTION_BTN} shrink-0 font-mono tabular-nums disabled:pointer-events-none disabled:opacity-60 ${
            highlightBeginnerCue ? 'animate-beginner-cue' : ''
          }`}
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>{isEn ? 'Confirm +1' : 'Valider +1'}</span>
        </button>
      </div>
    );
  }

  if (pair.kind === 'same_color') {
    const maleSide: 'left' | 'right' = pair.left.sex === 'M' ? 'left' : 'right';
    const femaleSide: 'left' | 'right' = pair.left.sex === 'F' ? 'left' : 'right';

    return (
      <div
        title={rowTitle}
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <MountBadge node={leftNode} showGen={false} compact />
          <span
            className="inline-flex shrink-0 items-center gap-1 font-mono text-sm font-bold"
            aria-label={isEn ? 'Male plus Female' : 'Mâle plus Femelle'}
          >
            <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
            <span className="text-zinc-500">+</span>
            <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
          </span>
          <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-300 tabular-nums">
            50/50
          </span>
          {pair.repeatCount > 1 && (
            <span className="shrink-0 font-mono text-xs text-zinc-400 tabular-nums">
              {pair.repeatCount} {isEn ? 'pairs' : 'paires'}
            </span>
          )}
        </div>

        <div
          className={`flex shrink-0 items-center gap-2 ${
            highlightBeginnerCue ? 'rounded-md animate-beginner-cue' : ''
          }`}
        >
          <span className="text-sm text-zinc-400">
            {isEn ? 'Obtained:' : 'Obtenue :'}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onResolve(pair, maleSide)}
            title={
              isEn
                ? `${getMountName(leftNode)} ♂ obtained (consumes sterile ♂ + ♀)`
                : `${leftNode.name} ♂ obtenue (consomme ♂ + ♀ stériles)`
            }
            aria-label={
              isEn
                ? `${getMountName(leftNode)} male obtained`
                : `${leftNode.name} mâle obtenue`
            }
            className={`${EMERALD_ACTION_BTN} font-mono disabled:pointer-events-none disabled:opacity-60`}
          >
            <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onResolve(pair, femaleSide)}
            title={
              isEn
                ? `${getMountName(leftNode)} ♀ obtained (consumes sterile ♂ + ♀)`
                : `${leftNode.name} ♀ obtenue (consomme ♂ + ♀ stériles)`
            }
            aria-label={
              isEn
                ? `${getMountName(leftNode)} female obtained`
                : `${leftNode.name} femelle obtenue`
            }
            className={`${EMERALD_ACTION_BTN} font-mono disabled:pointer-events-none disabled:opacity-60`}
          >
            <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
          </button>
        </div>
      </div>
    );
  }

  const badgeLabel =
    pair.kind === 'salvage_50_50'
      ? isEn
        ? '50/50 Salvage'
        : 'Sauvetage 50/50'
      : '50/50';

  return (
    <div
      title={rowTitle}
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 ${
        highlightBeginnerCue ? 'animate-beginner-cue' : ''
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-300 tabular-nums">
          {badgeLabel}
        </span>
        <span className="text-sm text-zinc-400">
          {isEn ? 'Clone both · Click obtained' : 'Cloner les 2 · Cliquer l’obtenue'}
        </span>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <MountChoiceButton
          node={leftNode}
          sex={pair.left.sex}
          disabled={disabled}
          onClick={() => onResolve(pair, 'left')}
          title={
            isEn
              ? `Clone ${getMountName(leftNode)} + ${getMountName(rightNode)} — obtained: ${getMountName(leftNode)}`
              : `Cloner ${leftNode.name} + ${rightNode.name} — obtenue : ${leftNode.name}`
          }
        />
        <span className="shrink-0 font-mono text-sm font-bold text-zinc-500" aria-hidden="true">
          +
        </span>
        <MountChoiceButton
          node={rightNode}
          sex={pair.right.sex}
          disabled={disabled}
          onClick={() => onResolve(pair, 'right')}
          title={
            isEn
              ? `Clone ${getMountName(leftNode)} + ${getMountName(rightNode)} — obtained: ${getMountName(rightNode)}`
              : `Cloner ${leftNode.name} + ${rightNode.name} — obtenue : ${rightNode.name}`
          }
        />
      </div>
    </div>
  );
};

interface EstimatedSterileRowProps {
  item: EstimatedSterileItem;
  node: MountNode;
  onConfirmSplit: (males: number) => void;
  onCloneSameColor: (outcomeSex: Sex) => void;
}

const EstimatedSterileRow: React.FC<EstimatedSterileRowProps> = ({
  item,
  node,
  onConfirmSplit,
  onCloneSameColor,
}) => {
  const { locale, getMountName } = useI18n();
  const isEn = locale === 'en';
  const [draftMales, setDraftMales] = useState<number>(() =>
    Math.max(0, Math.min(item.total, item.estM))
  );

  useEffect(() => {
    setDraftMales(Math.max(0, Math.min(item.total, item.estM)));
  }, [item.estM, item.total]);

  if (item.total === 1) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <MountBadge node={node} showGen={false} compact />
          <span className="text-sm text-zinc-400">
            {isEn ? '1 sterile pending (unknown sex)' : '1 stérile en attente (sexe inconnu)'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onConfirmSplit(1)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
          >
            <span>{isEn ? 'It is' : 'C’est un'}</span>
            <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
          </button>
          <button
            type="button"
            onClick={() => onConfirmSplit(0)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
          >
            <span>{isEn ? 'It is' : 'C’est une'}</span>
            <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
          </button>
        </div>
      </div>
    );
  }

  const draftFemales = Math.max(0, item.total - draftMales);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <MountBadge node={node} showGen={false} compact />
        <span className="font-mono text-sm text-zinc-300 tabular-nums">
          {item.total} {isEn ? 'sterile' : 'stériles'}
        </span>

        <div className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#13151a] px-1.5 py-1 font-mono text-xs tabular-nums">
          <button
            type="button"
            disabled={draftMales <= 0}
            onClick={() => setDraftMales((m) => Math.max(0, m - 1))}
            aria-label={
              isEn
                ? `Decrease estimated males for ${getMountName(node)}`
                : `Diminuer le nombre de mâles estimés pour ${node.name}`
            }
            className="flex h-6 w-6 items-center justify-center rounded text-zinc-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
          >
            −
          </button>
          <span className="inline-flex items-center gap-1 px-1 whitespace-nowrap">
            <span className="inline-flex items-center gap-0.5 font-bold text-sky-300">
              {draftMales}
              <SexIcon sex="M" className="h-3 w-3" />
            </span>
            <span className="text-zinc-500">/</span>
            <span className="inline-flex items-center gap-0.5 font-bold text-pink-300">
              {draftFemales}
              <SexIcon sex="F" className="h-3 w-3" />
            </span>
          </span>
          <button
            type="button"
            disabled={draftMales >= item.total}
            onClick={() => setDraftMales((m) => Math.min(item.total, m + 1))}
            aria-label={
              isEn
                ? `Increase estimated males for ${getMountName(node)}`
                : `Augmenter le nombre de mâles estimés pour ${node.name}`
            }
            className="flex h-6 w-6 items-center justify-center rounded text-zinc-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => onConfirmSplit(draftMales)}
            title={
              isEn
                ? `Confirm ${draftMales}♂ / ${draftFemales}♀ split`
                : `Confirmer la répartition ${draftMales}♂ / ${draftFemales}♀`
            }
            aria-label={
              isEn
                ? `Confirm split ${draftMales} males and ${draftFemales} females for ${getMountName(node)}`
                : `Confirmer la répartition ${draftMales} mâles et ${draftFemales} femelles pour ${node.name}`
            }
            className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-emerald-400 transition hover:border-emerald-400/50 hover:bg-emerald-500/15"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <span className="text-xs text-zinc-400">
          {isEn ? 'Clone 2 → Obtained:' : 'Cloner 2 → Obtenue :'}
        </span>
        <button
          type="button"
          onClick={() => onCloneSameColor('M')}
          title={
            isEn
              ? `Clone 2 sterile ${getMountName(node)} → +1 fertile ${getMountName(node)} ♂`
              : `Cloner 2 ${node.name} stériles → +1 ${node.name} ♂ non féconde`
          }
          aria-label={
            isEn
              ? `Clone 2 ${getMountName(node)} male obtained`
              : `Cloner 2 ${node.name} mâle obtenue`
          }
          className={`${EMERALD_ACTION_BTN} font-mono`}
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
        </button>
        <button
          type="button"
          onClick={() => onCloneSameColor('F')}
          title={
            isEn
              ? `Clone 2 sterile ${getMountName(node)} → +1 fertile ${getMountName(node)} ♀`
              : `Cloner 2 ${node.name} stériles → +1 ${node.name} ♀ non féconde`
          }
          aria-label={
            isEn
              ? `Clone 2 ${getMountName(node)} female obtained`
              : `Cloner 2 ${node.name} femelle obtenue`
          }
          className={`${EMERALD_ACTION_BTN} font-mono`}
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
        </button>
      </div>
    </div>
  );
};

interface ExtractionItemRowProps {
  ext: ExtractionItem;
  node: MountNode;
  resourceName: string;
  onExtract: (ext: ExtractionItem) => void;
  highlightBeginnerCue?: boolean;
}

const ExtractionItemRow: React.FC<ExtractionItemRowProps> = ({
  ext,
  node,
  resourceName,
  onExtract,
  highlightBeginnerCue = false,
}) => {
  const { locale, getMountName } = useI18n();
  const isEn = locale === 'en';
  const isFertile = ext.status === 'fertile';
  const countClass = isFertile ? 'text-sky-300' : 'text-rose-300';
  const btnClass = isFertile
    ? 'inline-flex min-h-9 sm:min-h-8 w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800 hover:text-zinc-100'
    : 'inline-flex min-h-9 sm:min-h-8 w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-md border border-rose-400/35 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/15';

  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${countClass}`}
          >
            ×{ext.count}
          </span>
          <MountBadge node={node} sex={ext.sex} showGen compact />
          {ext.expectedResources > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-400 tabular-nums">
              <DofusAssetIcon
                src={`/assets/dofus/ressource-${node.species}.png`}
                alt=""
                size={16}
                className="h-4 w-4"
              />
              <span>
                +{ext.expectedResources} {resourceName}
              </span>
            </span>
          ) : (
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              {isEn ? '0 resources (release / sell)' : '0 ressource (libérer / vendre)'}
            </span>
          )}
        </div>
        <p className="text-xs text-zinc-400">{ext.reasonLabel}</p>
      </div>

      {ext.count > 1 ? (
        <ConfirmActionButton
          label={isEn ? 'Extract' : 'Extraire'}
          icon={
            <Check
              className={`h-4 w-4 ${isFertile ? 'text-zinc-300' : 'text-rose-400'}`}
              aria-hidden="true"
            />
          }
          confirmLabel={isEn ? `Extract ×${ext.count}` : `Extraire ×${ext.count}`}
          tone={isFertile ? 'neutral' : 'danger'}
          title={
            isEn
              ? `Remove ${ext.count} ${isFertile ? 'fertile' : 'sterile'} (${getMountName(node)})`
              : `Décrémenter ${ext.count} ${isFertile ? 'non fécondes' : 'stériles'} (${node.name})`
          }
          onConfirm={() => onExtract(ext)}
          className={`${btnClass} ${highlightBeginnerCue ? 'animate-beginner-cue' : ''}`}
        />
      ) : (
        <button
          type="button"
          onClick={() => onExtract(ext)}
          title={
            isEn
              ? `Remove 1 ${isFertile ? 'fertile' : 'sterile'} (${getMountName(node)})`
              : `Décrémenter 1 ${isFertile ? 'non féconde' : 'stérile'} (${node.name})`
          }
          className={`${btnClass} ${highlightBeginnerCue ? 'animate-beginner-cue' : ''}`}
        >
          <Check
            className={`h-4 w-4 ${isFertile ? 'text-zinc-300' : 'text-rose-400'}`}
            aria-hidden="true"
          />
          <span>{isEn ? 'Extract' : 'Extraire'}</span>
        </button>
      )}
    </div>
  );
};

export const CloningPhase: React.FC = () => {
  const {
    state,
    cloningPlans,
    confirmExtractionItem,
    confirmAllExtractions,
    confirmAllSterileExtractions,
    confirmAllFertileExtractions,
    resolveCloningPair,
    confirmSterileSexSplit,
    cloneEstimatedSameColor,
    setActiveTab,
    openStableCaptures,
    resumeGuide,
    dismissGuideProgress,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const { locale, getSpeciesName, getResourceName, getMountName } = useI18n();
  const isEn = locale === 'en';
  const guideProgress = state.onboarding.guideProgress;
  const isGuideBreadcrumbActive = Boolean(guideProgress?.active);
  const activeGuideMeta = guideProgress
    ? GUIDE_CHAPTER_META[guideProgress.lastChapter]
    : GUIDE_CHAPTER_META[1];
  const isBeginnerStep3 =
    state.onboarding.mode === 'beginner_guide' &&
    state.onboarding.status === 'in_progress' &&
    !guideProgress?.active &&
    !state.isDemo &&
    state.onboarding.beginnerStep === 3;
  const totalFertileCount = useMemo(
    () =>
      Object.values(state.stocks[sp] ?? {}).reduce(
        (sum, sc) => sum + sc.fertile.M + sc.fertile.F,
        0
      ),
    [state.stocks, sp]
  );
  const hasAnyStock = useMemo(
    () =>
      Object.values(state.stocks[sp] ?? {}).some(
        (sc) =>
          sc.fecond.M +
            sc.fecond.F +
            sc.fertile.M +
            sc.fertile.F +
            sc.sterile.M +
            sc.sterile.F >
          0
      ),
    [state.stocks, sp]
  );

  const anchoredOrderByGenRef = useRef<Record<string, string[]>>({});
  const lockTimersByGenRef = useRef<Record<number, number>>({});
  const [lockedGens, setLockedGens] = useState<Set<number>>(() => new Set());
  const lastSpeciesRef = useRef(sp);
  if (lastSpeciesRef.current !== sp) {
    anchoredOrderByGenRef.current = {};
    lastSpeciesRef.current = sp;
  }

  useEffect(() => {
    return () => {
      for (const timerId of Object.values(lockTimersByGenRef.current)) {
        window.clearTimeout(timerId);
      }
      lockTimersByGenRef.current = {};
    };
  }, []);

  const handleResolveCloningPair = (pair: CloningPairPlan, chosen: 'left' | 'right') => {
    if (lockedGens.has(pair.generation)) return;
    resolveCloningPair(pair, chosen);
    if (pair.repeatCount === 1) {
      const gen = pair.generation;
      setLockedGens((prev) => {
        const next = new Set(prev);
        next.add(gen);
        return next;
      });
      if (lockTimersByGenRef.current[gen]) {
        window.clearTimeout(lockTimersByGenRef.current[gen]);
      }
      lockTimersByGenRef.current[gen] = window.setTimeout(() => {
        delete lockTimersByGenRef.current[gen];
        setLockedGens((prev) => {
          if (!prev.has(gen)) return prev;
          const next = new Set(prev);
          next.delete(gen);
          return next;
        });
      }, 250);
    }
  };

  const stabilizedPairsByGen = useMemo(() => {
    const result: Record<number, { orderedPairs: CloningPairPlan[]; nextAnchoredIds: string[] }> = {};
    for (const genPlan of cloningPlans) {
      const key = `${sp}_${genPlan.generation}`;
      result[genPlan.generation] = stabilizeCloningPairsOrder(
        genPlan.pairs,
        anchoredOrderByGenRef.current[key]
      );
    }
    return result;
  }, [cloningPlans, sp]);

  useEffect(() => {
    for (const genPlan of cloningPlans) {
      const key = `${sp}_${genPlan.generation}`;
      const entry = stabilizedPairsByGen[genPlan.generation];
      if (entry) {
        anchoredOrderByGenRef.current[key] = entry.nextAnchoredIds;
      }
    }
  }, [cloningPlans, sp, stabilizedPairsByGen]);

  const totalSterileToDestroy = cloningPlans.reduce(
    (acc, g) => acc + g.extractions.reduce((s, e) => s + e.count, 0),
    0
  );
  const totalFertileToDestroy = cloningPlans.reduce(
    (acc, g) => acc + g.fertileExtractions.reduce((s, e) => s + e.count, 0),
    0
  );
  const totalToDestroy = totalSterileToDestroy + totalFertileToDestroy;
  const totalExpectedRes = cloningPlans.reduce(
    (acc, g) =>
      acc +
      g.extractions.reduce((s, e) => s + e.expectedResources, 0) +
      g.fertileExtractions.reduce((s, e) => s + e.expectedResources, 0),
    0
  );
  const totalEstimatedCloneOps = cloningPlans.reduce(
    (acc, g) =>
      acc + g.estimatedSteriles.reduce((s, item) => s + Math.floor(item.total / 2), 0),
    0
  );
  const totalCloneOperations =
    cloningPlans.reduce(
      (acc, g) => acc + g.pairs.reduce((s, p) => s + p.repeatCount, 0),
      0
    ) + totalEstimatedCloneOps;

  const allSterileExtractions = useMemo(
    () => cloningPlans.flatMap((g) => g.extractions),
    [cloningPlans]
  );
  const allFertileExtractions = useMemo(
    () => cloningPlans.flatMap((g) => g.fertileExtractions),
    [cloningPlans]
  );
  const cloningGenPlans = useMemo(
    () =>
      cloningPlans.filter(
        (g) =>
          g.pairs.length > 0 ||
          g.estimatedSteriles.length > 0 ||
          g.heldForNextCycle.length > 0
      ),
    [cloningPlans]
  );
  const firstPairsGen = useMemo(
    () => cloningGenPlans.find((g) => g.pairs.length > 0)?.generation ?? null,
    [cloningGenPlans]
  );

  const histClones = state.stats[sp].totalClones;
  const histResources = state.stats[sp].totalExtractedResources;
  const resourceName = getResourceName(sp);

  return (
    <div className="space-y-4">
      {/* Compact Header + Conditional Safety Strip */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3">
        <div
          data-tour="cloning-header"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="text-base font-bold text-zinc-100 mr-1">
              {isEn
                ? `Cloning & Extraction — ${getSpeciesName(sp, true)}`
                : `Clonage & Extraction — ${meta.labelPlural}`}
            </h1>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  totalToDestroy > 0 ? 'bg-rose-400' : 'bg-zinc-600'
                }`}
                aria-hidden="true"
              />
              <span className="text-zinc-400">{isEn ? 'To extract' : 'À extraire'}</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  totalToDestroy > 0 ? 'text-rose-300' : 'text-zinc-100'
                }`}
              >
                {totalToDestroy}
              </span>
              {totalExpectedRes > 0 && (
                <span className="font-mono text-xs text-zinc-400 tabular-nums">
                  (+{totalExpectedRes} {resourceName})
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  totalCloneOperations > 0 ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
                aria-hidden="true"
              />
              <span className="text-zinc-400">{isEn ? 'To clone' : 'À cloner'}</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  totalCloneOperations > 0 ? 'text-emerald-300' : 'text-zinc-100'
                }`}
              >
                {totalCloneOperations}
              </span>
              <span className="font-mono text-xs text-zinc-500 tabular-nums">
                (2 → +1)
              </span>
            </div>

            {(histClones > 0 || histResources > 0) && (
              <div
                title={isEn ? 'Cumulative history for this species' : 'Historique cumulé pour cette espèce'}
                className="hidden sm:flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-mono text-xs text-zinc-400 tabular-nums"
              >
                <span className="text-zinc-500">{isEn ? 'Total:' : 'Cumul :'}</span>
                {histClones > 0 && (
                  <span>
                    <strong className="font-bold text-zinc-200">{histClones}</strong>{' '}
                    {isEn ? (histClones > 1 ? 'clones done' : 'clone done') : histClones > 1 ? 'clonages faits' : 'clonage fait'}
                  </span>
                )}
                {histClones > 0 && histResources > 0 && (
                  <span className="text-zinc-600">·</span>
                )}
                {histResources > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <DofusAssetIcon
                      src={`/assets/dofus/ressource-${sp}.png`}
                      alt=""
                      size={16}
                      className="h-4 w-4"
                    />
                    <strong className="font-bold text-zinc-200">{histResources}</strong>{' '}
                    {resourceName}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            data-tutorial="cloning-go-enclosure"
            onClick={() => setActiveTab('enclosure')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
          >
            <span>{isEn ? 'Go to paddocks' : 'Passer aux enclos'}</span>
            <ArrowRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Grouped Extractions + Per-Generation Cloning Plans */}
      {cloningPlans.length === 0 ? (
        <section className="rounded-xl border border-dashed border-white/10 bg-[#13151a] p-10 text-center space-y-3">
          <p className="text-base font-semibold text-zinc-200">
            {isEn
              ? `No sterile or finished mounts pending for ${getSpeciesName(sp, true)}.`
              : `Aucune monture stérile ou terminée en attente pour les ${meta.labelPlural}.`}
          </p>
          <p className="text-sm leading-relaxed text-zinc-400">
            {hasAnyStock ? (
              isEn ? (
                <>
                  Once you confirm matings in <PhaseTag phase="mating" />, extractions and cloning
                  pairs will appear here.
                </>
              ) : (
                <>
                  Dès que tu valides des accouplements en <PhaseTag phase="mating" />, la liste des
                  extractions et paires à cloner apparaît ici.
                </>
              )
            ) : isEn ? (
              <>
                Start by capturing or importing your mounts in <PhaseTag phase="stable" /> before
                running your first matings.
              </>
            ) : (
              <>
                Commence par capturer ou importer tes montures en <PhaseTag phase="stable" /> avant
                de lancer tes premiers accouplements.
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {isGuideBreadcrumbActive ? (
              <>
                <button
                  type="button"
                  onClick={resumeGuide}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-2 text-sm font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span>
                    {isEn
                      ? `Resume Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`
                      : `Reprendre le Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={dismissGuideProgress}
                  className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                >
                  {isEn ? 'Dismiss guide' : 'Ignorer le guide'}
                </button>
              </>
            ) : (
              <>
                {totalFertileCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('enclosure')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-2 text-sm font-bold text-[#0c0d10] tabular-nums transition hover:bg-[#f7c54d]"
                  >
                    <PhaseTag phase="enclosure" variant="onAccent" />
                    <span>
                      ({totalFertileCount} {isEn ? (totalFertileCount > 1 ? 'mounts' : 'mount') : `monture${totalFertileCount > 1 ? 's' : ''}`})
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                {!hasAnyStock && (
                  <button
                    type="button"
                    onClick={openStableCaptures}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-100 transition hover:border-white/[0.28] hover:bg-zinc-800"
                  >
                    <PhaseTag phase="stable" variant="bare" />
                    <span>{isEn ? '→ G1 Captures' : '→ Captures G1'}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('mating')}
                  className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
                >
                  <PhaseTag phase="mating" variant="bare" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('stable')}
                  className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
                >
                  <PhaseTag phase="stable" variant="bare" />
                </button>
              </>
            )}
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* 1. ALL DESTRUCTIONS / EXTRACTIONS GROUPED TOGETHER */}
          {totalToDestroy > 0 && (
            <div
              data-tour="cloning-destroy-block"
              className="space-y-2.5"
            >
              <div
                data-tour="cloning-destroy-header"
                className="flex flex-wrap items-center justify-between gap-2.5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="w-9 h-9 flex items-center justify-center shrink-0">
                    <DofusAssetIcon
                      src="/assets/dofus/ui-extraction.png"
                      alt=""
                      size={28}
                      className="w-7 h-7 object-contain"
                    />
                  </span>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-100 tabular-nums">
                    {isEn ? `1. To extract (${totalToDestroy})` : `1. À extraire (${totalToDestroy})`}
                  </h2>
                  {totalExpectedRes > 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-zinc-200 tabular-nums">
                      <DofusAssetIcon
                        src={`/assets/dofus/ressource-${sp}.png`}
                        alt=""
                        size={14}
                        className="h-3.5 w-3.5"
                      />
                      <span>
                        +{totalExpectedRes} {resourceName}
                      </span>
                    </span>
                  )}
                  {totalSterileToDestroy > 0 && totalFertileToDestroy > 0 && (
                    <span className="font-mono text-xs text-zinc-400 tabular-nums">
                      {isEn
                        ? `${totalSterileToDestroy} sterile · ${totalFertileToDestroy} fertile`
                        : `${totalSterileToDestroy} stérile${totalSterileToDestroy > 1 ? 's' : ''} · ${totalFertileToDestroy} non féconde${totalFertileToDestroy > 1 ? 's' : ''}`}
                    </span>
                  )}
                </div>

                <ConfirmActionButton
                  label={isEn ? `Extract all (${totalToDestroy})` : `Tout extraire (${totalToDestroy})`}
                  confirmLabel={isEn ? `Extract ${totalToDestroy}` : `Extraire ${totalToDestroy}`}
                  title={
                    isEn
                      ? 'Extract all flagged mounts across all generations (undoable with Ctrl+Z)'
                      : 'Extraire toutes les montures à retirer de toutes les générations (annulable avec Ctrl+Z)'
                  }
                  onConfirm={confirmAllExtractions}
                  className="rounded-md border border-rose-400/35 bg-[#1a1d24] px-3 py-1 text-xs font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/15"
                />
              </div>

              <section
                data-tutorial="cloning-first-gen-destroy"
                className="rounded-xl border border-rose-400/30 bg-[#13151a] overflow-hidden"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  <p className="text-xs text-zinc-400">
                    {isEn ? (
                      totalSterileToDestroy > 0 && totalFertileToDestroy > 0 ? (
                        <>
                          In-game: filter <strong className="text-rose-200">&ldquo;Sterile&rdquo;</strong>{' '}
                          to extract before cloning, and{' '}
                          <strong className="text-sky-200">&ldquo;Fertile&rdquo;</strong> to sell or
                          extract without paddock training.
                        </>
                      ) : totalFertileToDestroy > 0 ? (
                        <>
                          In-game: filter <strong className="text-sky-200">&ldquo;Fertile&rdquo;</strong>{' '}
                          — these mounts are no longer needed for any achievement, sell or extract them
                          directly.
                        </>
                      ) : (
                        <>
                          In-game: filter <strong className="text-rose-200">&ldquo;Sterile&rdquo;</strong>{' '}
                          — extract this list first to avoid cloning useless mounts.
                        </>
                      )
                    ) : totalSterileToDestroy > 0 && totalFertileToDestroy > 0 ? (
                      <>
                        En jeu : filtre <strong className="text-rose-200">« Stérile »</strong> pour
                        extraire avant de cloner, et{' '}
                        <strong className="text-sky-200">« Non féconde »</strong> pour vendre ou
                        extraire hors enclos.
                      </>
                    ) : totalFertileToDestroy > 0 ? (
                      <>
                        En jeu : filtre <strong className="text-sky-200">« Non féconde »</strong> —
                        ces montures ne servent plus à aucun succès, vends-les ou extrais-les sans
                        les mettre en enclos.
                      </>
                    ) : (
                      <>
                        En jeu : filtre <strong className="text-rose-200">« Stérile »</strong> —
                        extrais d’abord cette liste pour éviter de cloner des montures inutiles.
                      </>
                    )}
                  </p>

                  {allSterileExtractions.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-rose-300/90 tabular-nums">
                          {isEn
                            ? `"Sterile" filter (${totalSterileToDestroy})`
                            : `Filtre « Stérile » (${totalSterileToDestroy})`}
                        </p>
                        {allFertileExtractions.length > 0 && (
                          <ConfirmActionButton
                            label={
                              isEn
                                ? `Extract sterile (${totalSterileToDestroy})`
                                : `Extraire stériles (${totalSterileToDestroy})`
                            }
                            confirmLabel={
                              isEn
                                ? `Extract ${totalSterileToDestroy}`
                                : `Extraire ${totalSterileToDestroy}`
                            }
                            tone="danger"
                            title={
                              isEn
                                ? 'Extract all sterile mounts (undoable with Ctrl+Z)'
                                : 'Extraire toutes les montures stériles (annulable avec Ctrl+Z)'
                            }
                            onConfirm={confirmAllSterileExtractions}
                            className="rounded-md border border-rose-400/35 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/15"
                          />
                        )}
                      </div>
                      <div className="grid gap-2.5 lg:grid-cols-2">
                        {allSterileExtractions.map((ext, extIdx) => (
                          <ExtractionItemRow
                            key={`sterile_${ext.generation}_${ext.nodeId}_${ext.sex}`}
                            ext={ext}
                            node={meta.byId[ext.nodeId]}
                            resourceName={resourceName}
                            onExtract={confirmExtractionItem}
                            highlightBeginnerCue={isBeginnerStep3 && extIdx === 0}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {allFertileExtractions.length > 0 && (
                    <div
                      className={`space-y-2.5 ${
                        allSterileExtractions.length > 0 ? 'border-t border-white/10 pt-4' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-sky-300/90 tabular-nums">
                          {isEn
                            ? `"Fertile" filter — sell / extract, skip paddock (${totalFertileToDestroy})`
                            : `Filtre « Non féconde » — à vendre / extraire, hors enclos (${totalFertileToDestroy})`}
                        </p>
                        {allSterileExtractions.length > 0 && (
                          <ConfirmActionButton
                            label={
                              isEn
                                ? `Extract fertile (${totalFertileToDestroy})`
                                : `Extraire non fécondes (${totalFertileToDestroy})`
                            }
                            confirmLabel={
                              isEn
                                ? `Extract ${totalFertileToDestroy}`
                                : `Extraire ${totalFertileToDestroy}`
                            }
                            tone="neutral"
                            title={
                              isEn
                                ? 'Extract all unneeded fertile mounts (undoable with Ctrl+Z)'
                                : 'Extraire toutes les montures non fécondes terminées (annulable avec Ctrl+Z)'
                            }
                            onConfirm={confirmAllFertileExtractions}
                            className="rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800"
                          />
                        )}
                      </div>
                      <div className="grid gap-2.5 lg:grid-cols-2">
                        {allFertileExtractions.map((ext, extIdx) => (
                          <ExtractionItemRow
                            key={`fertile_${ext.generation}_${ext.nodeId}_${ext.sex}`}
                            ext={ext}
                            node={meta.byId[ext.nodeId]}
                            resourceName={resourceName}
                            onExtract={confirmExtractionItem}
                            highlightBeginnerCue={
                              isBeginnerStep3 && allSterileExtractions.length === 0 && extIdx === 0
                            }
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* 2. CLONING & HELD MOUNTS BY GENERATION */}
          {cloningGenPlans.length > 0 && (
            <div className="space-y-2.5">
              <div
                data-tour="cloning-pairs-heading"
                className="flex flex-wrap items-center justify-between gap-2.5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="w-9 h-9 flex items-center justify-center shrink-0">
                    <DofusAssetIcon
                      src="/assets/dofus/ui-clonage.png"
                      alt=""
                      size={36}
                      className="w-9 h-9 object-contain"
                    />
                  </span>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-100 tabular-nums">
                    {totalToDestroy > 0 ? '2. ' : ''}
                    {isEn ? 'Pairs to clone' : 'Paires à cloner'}
                    {totalCloneOperations > 0 ? ` (${totalCloneOperations})` : ''}
                  </h2>
                </div>
                <span className="font-mono text-xs text-zinc-500 tabular-nums">
                  {isEn
                    ? '2 sterile of the same generation → 1 fertile'
                    : '2 stériles de même génération → 1 non féconde'}
                </span>
              </div>

              <div className="space-y-3">
          {cloningGenPlans.map((genPlan) => {
            const gen = genPlan.generation;
            const totalGenPairs = genPlan.pairs.reduce((s, p) => s + p.repeatCount, 0);
            const totalGenEstClones = genPlan.estimatedSteriles.reduce(
              (s, item) => s + Math.floor(item.total / 2),
              0
            );
            const hasPairs = genPlan.pairs.length > 0;
            const hasEstimated = genPlan.estimatedSteriles.length > 0;

            if (!hasPairs && totalGenEstClones === 0) {
              return (
                <section
                  key={gen}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-white/10 bg-[#13151a] px-4 py-3 sm:px-5"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums">
                      {isEn ? `Generation ${gen}` : `Génération ${gen}`}
                    </span>
                    <span className="font-mono text-xs text-zinc-400 tabular-nums">
                      {isEn ? '· No cloning' : '· Aucun clonage'}
                    </span>
                  </div>

                  {(genPlan.heldForNextCycle.length > 0 || genPlan.estimatedSteriles.length > 0) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                      <span className="text-xs text-zinc-400">
                        {isEn ? 'On hold (do not clone):' : 'En attente (ne pas cloner) :'}
                      </span>
                      {genPlan.heldForNextCycle.map((held, idx) => (
                        <HeldMountChip
                          key={`${held.nodeId}_${held.sex}_${idx}`}
                          item={held}
                          node={meta.byId[held.nodeId]}
                        />
                      ))}
                      {genPlan.estimatedSteriles.map((est) => {
                        const estNode = meta.byId[est.nodeId];
                        return (
                          <div
                            key={est.nodeId}
                            className="inline-flex flex-wrap items-center gap-1.5"
                          >
                            <MountBadge node={estNode} showGen={false} compact />
                            <button
                              type="button"
                              onClick={() => confirmSterileSexSplit(sp, est.nodeId, 1)}
                              title={
                                isEn
                                  ? `Confirm ${getMountName(estNode)} as male (♂)`
                                  : `Confirmer ${estNode.name} comme mâle (♂)`
                              }
                              aria-label={
                                isEn
                                  ? `Confirm ${getMountName(estNode)} male`
                                  : `Confirmer ${estNode.name} mâle`
                              }
                              className="inline-flex items-center justify-center rounded border border-white/10 bg-[#1a1d24] px-2 py-1 text-sky-300 transition hover:border-sky-400/50 hover:bg-sky-500/15"
                            >
                              <SexIcon sex="M" className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSterileSexSplit(sp, est.nodeId, 0)}
                              title={
                                isEn
                                  ? `Confirm ${getMountName(estNode)} as female (♀)`
                                  : `Confirmer ${estNode.name} comme femelle (♀)`
                              }
                              aria-label={
                                isEn
                                  ? `Confirm ${getMountName(estNode)} female`
                                  : `Confirmer ${estNode.name} femelle`
                              }
                              className="inline-flex items-center justify-center rounded border border-white/10 bg-[#1a1d24] px-2 py-1 text-pink-300 transition hover:border-pink-400/50 hover:bg-pink-500/15"
                            >
                              <SexIcon sex="F" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            }

            return (
              <section
                key={gen}
                data-tour={gen === firstPairsGen ? 'cloning-pairs-block' : undefined}
                className="rounded-xl border border-emerald-400/25 bg-[#13151a] overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums">
                      {isEn ? `Generation ${gen}` : `Génération ${gen}`}
                    </span>
                    {totalGenPairs > 0 && (
                      <span className="font-mono text-sm text-zinc-300 tabular-nums">
                        {isEn
                          ? `${totalGenPairs} pair${totalGenPairs > 1 ? 's' : ''} to clone`
                          : `${totalGenPairs} paire${totalGenPairs > 1 ? 's' : ''} à cloner`}
                      </span>
                    )}
                    {totalGenEstClones > 0 && (
                      <span className="font-mono text-xs text-zinc-400 tabular-nums">
                        {totalGenPairs > 0 ? '· ' : ''}
                        {isEn ? `+${totalGenEstClones} to confirm` : `+${totalGenEstClones} à confirmer`}
                      </span>
                    )}
                  </div>

                  {totalToDestroy === 0 && gen === firstPairsGen && (
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      {isEn ? '2 sterile → 1 fertile' : '2 stériles → 1 non féconde'}
                    </span>
                  )}
                </div>

                <div className="p-4 sm:p-5 space-y-3">
                  {hasPairs && (
                    <div
                      data-tutorial={gen === firstPairsGen ? 'cloning-first-gen-pairs' : undefined}
                      className="grid gap-2.5 lg:grid-cols-2"
                    >
                      {(stabilizedPairsByGen[gen]?.orderedPairs ?? genPlan.pairs).map(
                        (pair, pairIdx) => (
                          <CloningPairRow
                            key={pair.id}
                            pair={pair}
                            byId={meta.byId}
                            disabled={lockedGens.has(gen)}
                            onResolve={handleResolveCloningPair}
                            highlightBeginnerCue={
                              isBeginnerStep3 &&
                              totalToDestroy === 0 &&
                              gen === firstPairsGen &&
                              pairIdx === 0
                            }
                          />
                        )
                      )}
                    </div>
                  )}

                  {hasEstimated && (
                    <div
                      className={`space-y-3 ${
                        hasPairs ? 'border-t border-white/10 pt-3' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-zinc-200">
                          {isEn
                            ? 'Estimated sexes (import without ♂ filter)'
                            : 'Sexes estimés (import sans filtre ♂)'}
                        </h3>
                        <span className="font-mono text-xs text-zinc-500 tabular-nums">
                          {genPlan.estimatedSteriles.reduce((s, e) => s + e.total, 0)}{' '}
                          {isEn
                            ? 'sterile'
                            : `stérile${genPlan.estimatedSteriles.reduce((s, e) => s + e.total, 0) > 1 ? 's' : ''}`}
                        </span>
                      </div>

                      <div className="grid gap-2.5 lg:grid-cols-2">
                        {genPlan.estimatedSteriles.map((item) => (
                          <EstimatedSterileRow
                            key={item.nodeId}
                            item={item}
                            node={meta.byId[item.nodeId]}
                            onConfirmSplit={(males) =>
                              confirmSterileSexSplit(sp, item.nodeId, males)
                            }
                            onCloneSameColor={(outcomeSex) =>
                              cloneEstimatedSameColor(sp, item.nodeId, outcomeSex)
                            }
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  <HeldMountsLine
                    held={genPlan.heldForNextCycle}
                    byId={meta.byId}
                    label={
                      isEn
                        ? 'On hold (next cycle, do not clone):'
                        : 'En attente (prochain cycle, ne pas cloner) :'
                    }
                  />
                </div>
              </section>
            );
          })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

