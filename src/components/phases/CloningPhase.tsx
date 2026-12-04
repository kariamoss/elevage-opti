import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Recycle,
  Check,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useBreedingStore } from '../../store/useBreedingStore';
import {
  CloningPairPlan,
  CloningSide,
  EstimatedSterileItem,
  ExtractionItem,
  MountNode,
  Sex,
} from '../../types/breeding';
import { MountBadge } from '../common/MountBadge';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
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
}

const MountChoiceButton: React.FC<MountChoiceButtonProps> = ({
  node,
  sex,
  onClick,
  title,
}) => {
  const isBicolor = node.colors.length === 2;
  const swatchStyle: React.CSSProperties = isBicolor
    ? {
        background: `linear-gradient(135deg, ${node.colors[0]} 0%, ${node.colors[0]} 49%, ${node.colors[1]} 51%, ${node.colors[1]} 100%)`,
      }
    : {
        backgroundColor: node.colors[0],
      };

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="inline-flex min-h-8 max-w-full min-w-0 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-[#1a1d24] px-2.5 py-1 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200"
    >
      <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
      <span
        className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/25"
        style={swatchStyle}
      />
      <span className="truncate">{node.name}</span>
      <span
        className={`shrink-0 rounded px-1.5 font-mono text-xs font-bold ${
          sex === 'M'
            ? 'bg-sky-500/20 text-sky-300'
            : 'bg-pink-500/20 text-pink-300'
        }`}
      >
        {sex === 'M' ? '♂' : '♀'}
      </span>
    </button>
  );
};

interface HeldMountsLineProps {
  held: CloningSide[];
  byId: Record<string, MountNode>;
  label: string;
  showClock?: boolean;
}

const HeldMountsLine: React.FC<HeldMountsLineProps> = ({
  held,
  byId,
  label,
  showClock = false,
}) => {
  if (held.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-sm">
      <span className="inline-flex items-center gap-1.5 text-zinc-400">
        {showClock && (
          <Clock className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
        )}
        <span>{label}</span>
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {held.map((item, idx) => (
          <MountBadge
            key={`${item.nodeId}_${item.sex}_${idx}`}
            node={byId[item.nodeId]}
            sex={item.sex}
            showGen={false}
            compact
          />
        ))}
      </div>
    </div>
  );
};

function formatNeutralPriorityLabel(hint?: string): string | null {
  if (!hint) return null;
  if (hint.startsWith('0 ')) return '· 0 non stérile';
  if (hint.toLowerCase().startsWith('équilibre')) return '· équilibre';
  return null;
}

interface CloningPairRowProps {
  pair: CloningPairPlan;
  byId: Record<string, MountNode>;
  onResolve: (pair: CloningPairPlan, chosen: 'left' | 'right') => void;
}

const CloningPairRow: React.FC<CloningPairRowProps> = ({
  pair,
  byId,
  onResolve,
}) => {
  const leftNode = byId[pair.left.nodeId];
  const rightNode = byId[pair.right.nodeId];
  const rowTitle = pair.decisionHint
    ? `${pair.explanation} · ${pair.decisionHint}`
    : pair.explanation;

  if (pair.kind === 'identical') {
    const priorityLabel = formatNeutralPriorityLabel(pair.priorityHint);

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
              {pair.repeatCount} paires
            </span>
          )}
          {priorityLabel && (
            <span className="shrink-0 text-xs text-zinc-400 tabular-nums">
              {priorityLabel}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onResolve(pair, 'left')}
          title={rowTitle}
          className={`${EMERALD_ACTION_BTN} shrink-0 font-mono tabular-nums`}
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>Valider +1</span>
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
            aria-label="Mâle plus Femelle"
          >
            <span className="text-sky-300">♂</span>
            <span className="text-zinc-500">+</span>
            <span className="text-pink-300">♀</span>
          </span>
          <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-300 tabular-nums">
            50/50
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="text-sm text-zinc-400">Obtenue :</span>
          <button
            type="button"
            onClick={() => onResolve(pair, maleSide)}
            title={`${leftNode.name} ♂ obtenue (consomme ♂ + ♀ stériles)`}
            aria-label={`${leftNode.name} mâle obtenue`}
            className={`${EMERALD_ACTION_BTN} font-mono`}
          >
            <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span className="font-bold text-sky-300">♂</span>
          </button>
          <button
            type="button"
            onClick={() => onResolve(pair, femaleSide)}
            title={`${leftNode.name} ♀ obtenue (consomme ♂ + ♀ stériles)`}
            aria-label={`${leftNode.name} femelle obtenue`}
            className={`${EMERALD_ACTION_BTN} font-mono`}
          >
            <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span className="font-bold text-pink-300">♀</span>
          </button>
        </div>
      </div>
    );
  }

  const badgeLabel = pair.kind === 'salvage_50_50' ? 'Sauvetage 50/50' : '50/50';

  return (
    <div
      title={rowTitle}
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-300 tabular-nums">
          {badgeLabel}
        </span>
        <span className="text-sm text-zinc-400">
          Cloner les 2 · Cliquer l’obtenue
        </span>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <MountChoiceButton
          node={leftNode}
          sex={pair.left.sex}
          onClick={() => onResolve(pair, 'left')}
          title={`Cloner ${leftNode.name} + ${rightNode.name} — obtenue : ${leftNode.name}`}
        />
        <span className="shrink-0 font-mono text-sm font-bold text-zinc-500" aria-hidden="true">
          +
        </span>
        <MountChoiceButton
          node={rightNode}
          sex={pair.right.sex}
          onClick={() => onResolve(pair, 'right')}
          title={`Cloner ${leftNode.name} + ${rightNode.name} — obtenue : ${rightNode.name}`}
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
            1 stérile en attente (sexe inconnu)
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onConfirmSplit(1)}
            className="min-h-8 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
          >
            C’est un <span className="font-mono font-bold text-sky-300">♂</span>
          </button>
          <button
            type="button"
            onClick={() => onConfirmSplit(0)}
            className="min-h-8 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
          >
            C’est une <span className="font-mono font-bold text-pink-300">♀</span>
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
          {item.total} stériles
        </span>

        <div className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#13151a] px-1.5 py-1 font-mono text-xs tabular-nums">
          <button
            type="button"
            disabled={draftMales <= 0}
            onClick={() => setDraftMales((m) => Math.max(0, m - 1))}
            aria-label={`Diminuer le nombre de mâles estimés pour ${node.name}`}
            className="flex h-6 w-6 items-center justify-center rounded text-zinc-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
          >
            −
          </button>
          <span className="px-1 whitespace-nowrap">
            <span className="font-bold text-sky-300">{draftMales}♂</span>
            <span className="mx-1 text-zinc-500">/</span>
            <span className="font-bold text-pink-300">{draftFemales}♀</span>
          </span>
          <button
            type="button"
            disabled={draftMales >= item.total}
            onClick={() => setDraftMales((m) => Math.min(item.total, m + 1))}
            aria-label={`Augmenter le nombre de mâles estimés pour ${node.name}`}
            className="flex h-6 w-6 items-center justify-center rounded text-zinc-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => onConfirmSplit(draftMales)}
            title={`Confirmer la répartition ${draftMales}♂ / ${draftFemales}♀`}
            aria-label={`Confirmer la répartition ${draftMales} mâles et ${draftFemales} femelles pour ${node.name}`}
            className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-emerald-400 transition hover:border-emerald-400/50 hover:bg-emerald-500/15"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <span className="text-xs text-zinc-400">Cloner 2 → Obtenue :</span>
        <button
          type="button"
          onClick={() => onCloneSameColor('M')}
          title={`Cloner 2 ${node.name} stériles → +1 ${node.name} ♂ non féconde`}
          aria-label={`Cloner 2 ${node.name} mâle obtenue`}
          className={`${EMERALD_ACTION_BTN} font-mono`}
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span className="font-bold text-sky-300">♂</span>
        </button>
        <button
          type="button"
          onClick={() => onCloneSameColor('F')}
          title={`Cloner 2 ${node.name} stériles → +1 ${node.name} ♀ non féconde`}
          aria-label={`Cloner 2 ${node.name} femelle obtenue`}
          className={`${EMERALD_ACTION_BTN} font-mono`}
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span className="font-bold text-pink-300">♀</span>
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
}

const ExtractionItemRow: React.FC<ExtractionItemRowProps> = ({
  ext,
  node,
  resourceName,
  onExtract,
}) => {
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
          <MountBadge node={node} sex={ext.sex} showGen={false} compact />
          {isFertile ? (
            <span
              title="Filtre en jeu : Non féconde — à vendre ou extraire, ne pas mettre en enclos"
              className="rounded border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-xs font-semibold text-sky-300"
            >
              Non féconde
            </span>
          ) : (
            <span
              title="Filtre en jeu : Stérile — à purger AVANT clonage"
              className="rounded border border-rose-400/25 bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-300"
            >
              Stérile
            </span>
          )}
          {ext.expectedResources > 0 && (
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              +{ext.expectedResources} {resourceName}
            </span>
          )}
        </div>
        <p className="text-xs text-zinc-400">{ext.reasonLabel}</p>
      </div>

      {ext.count > 1 ? (
        <ConfirmActionButton
          label="Retirer / Extraire"
          confirmLabel={`Retirer ×${ext.count}`}
          tone={isFertile ? 'neutral' : 'danger'}
          title={`Décrémenter ${ext.count} ${isFertile ? 'non fécondes' : 'stériles'} (${node.name})`}
          onConfirm={() => onExtract(ext)}
          className={btnClass}
        />
      ) : (
        <button
          type="button"
          onClick={() => onExtract(ext)}
          title={`Décrémenter 1 ${isFertile ? 'non féconde' : 'stérile'} (${node.name})`}
          className={btnClass}
        >
          <Check
            className={`h-4 w-4 ${isFertile ? 'text-zinc-300' : 'text-rose-400'}`}
            aria-hidden="true"
          />
          <span>Retirer / Extraire</span>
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
    confirmAllExtractionsForGen,
    resolveCloningPair,
    confirmSterileSexSplit,
    cloneEstimatedSameColor,
    setActiveTab,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];

  const anchoredOrderByGenRef = useRef<Record<string, string[]>>({});
  const lastSpeciesRef = useRef(sp);
  if (lastSpeciesRef.current !== sp) {
    anchoredOrderByGenRef.current = {};
    lastSpeciesRef.current = sp;
  }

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

  const histClones = state.stats[sp].totalClones;
  const histResources = state.stats[sp].totalExtractedResources;
  const resourceName = meta.extractionResource.split(' ')[0];

  return (
    <div className="space-y-4">
      {/* Compact Header + Conditional Safety Strip */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="text-base font-bold text-zinc-100 mr-1">
              Clonage &amp; Purge — {meta.labelPlural}
            </h1>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  totalToDestroy > 0 ? 'bg-rose-400' : 'bg-zinc-600'
                }`}
                aria-hidden="true"
              />
              <span className="text-zinc-400">À détruire</span>
              <span className="font-mono font-bold text-zinc-100 tabular-nums">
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
              <span className="text-zinc-400">À cloner</span>
              <span className="font-mono font-bold text-zinc-100 tabular-nums">
                {totalCloneOperations}
              </span>
              <span className="font-mono text-xs text-zinc-500 tabular-nums">
                (2 → +1)
              </span>
            </div>

            {(histClones > 0 || histResources > 0) && (
              <div
                title="Historique cumulé pour cette espèce"
                className="hidden sm:flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-mono text-xs text-zinc-400 tabular-nums"
              >
                <span className="text-zinc-500">Cumul :</span>
                {histClones > 0 && (
                  <span>
                    <strong className="font-bold text-zinc-200">{histClones}</strong>{' '}
                    {histClones > 1 ? 'clonages faits' : 'clonage fait'}
                  </span>
                )}
                {histClones > 0 && histResources > 0 && (
                  <span className="text-zinc-600">·</span>
                )}
                {histResources > 0 && (
                  <span>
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
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-amber-400 px-3.5 py-1.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-300"
          >
            <span>Enclos & Captures</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {totalToDestroy > 0 && (
          <div className="flex items-center gap-2.5 rounded-md border border-rose-400/35 bg-[#0c0d10] px-3.5 py-2.5 text-sm text-zinc-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>
              {totalSterileToDestroy > 0 && totalFertileToDestroy > 0 ? (
                <>
                  En jeu, utilise le filtre <strong className="text-rose-200">« Stérile »</strong>{' '}
                  pour purger <em>avant</em> clonage, et{' '}
                  <strong className="text-sky-200">« Non féconde »</strong> pour vendre ou extraire
                  les branches terminées sans les mettre en enclos.
                </>
              ) : totalFertileToDestroy > 0 ? (
                <>
                  En jeu, vérifie le filtre{' '}
                  <strong className="text-sky-200">« Non féconde »</strong> : ces montures ont une
                  branche terminée — vends-les ou extrais-les directement sans les mettre en enclos.
                </>
              ) : (
                <>
                  En jeu, vérifie le filtre <strong className="text-rose-200">« Stérile »</strong>{' '}
                  avant d’extraire : purge d’abord la liste à détruire pour éviter de cloner des
                  montures inutiles.
                </>
              )}
            </span>
          </div>
        )}
      </section>

      {/* Per-Generation Plans */}
      {cloningPlans.length === 0 ? (
        <section className="rounded-xl border border-dashed border-white/10 bg-[#13151a] p-10 text-center space-y-2.5">
          <p className="text-base font-semibold text-zinc-200">
            Aucune monture stérile ou terminée en attente pour les {meta.labelPlural}.
          </p>
          <p className="text-sm text-zinc-400">
            Dès que tu valides des accouplements en <strong>2. Accoupler</strong>, la liste exacte
            des destructions et paires à cloner apparaît ici.
          </p>
        </section>
      ) : (
        cloningPlans.map((genPlan, genIdx) => {
          const gen = genPlan.generation;
          const totalSterileDestroy = genPlan.extractions.reduce((s, e) => s + e.count, 0);
          const totalFertileDestroy = genPlan.fertileExtractions.reduce(
            (s, e) => s + e.count,
            0
          );
          const totalGenDestroy = totalSterileDestroy + totalFertileDestroy;
          const totalGenPairs = genPlan.pairs.reduce((s, p) => s + p.repeatCount, 0);
          const totalGenEstClones = genPlan.estimatedSteriles.reduce(
            (s, item) => s + Math.floor(item.total / 2),
            0
          );
          const hasSterileExtractions = genPlan.extractions.length > 0;
          const hasFertileExtractions = genPlan.fertileExtractions.length > 0;
          const hasExtractions = hasSterileExtractions || hasFertileExtractions;
          const hasPairs = genPlan.pairs.length > 0;
          const hasEstimated = genPlan.estimatedSteriles.length > 0;
          const isSplit = hasExtractions && (hasPairs || hasEstimated);

          if (!hasExtractions && !hasPairs && totalGenEstClones === 0) {
            return (
              <section
                key={gen}
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#13151a] px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums">
                    Génération {gen}
                  </span>
                  <span className="font-mono text-xs text-zinc-400 tabular-nums">
                    · {genPlan.totalSterile} stérile{genPlan.totalSterile > 1 ? 's' : ''} · Aucun
                    clonage
                  </span>
                </div>

                {(genPlan.heldForNextCycle.length > 0 || genPlan.estimatedSteriles.length > 0) && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-xs text-zinc-400">En attente (ne pas cloner) :</span>
                    {genPlan.heldForNextCycle.map((held, idx) => (
                      <MountBadge
                        key={`${held.nodeId}_${held.sex}_${idx}`}
                        node={meta.byId[held.nodeId]}
                        sex={held.sex}
                        showGen={false}
                        compact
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
                            title={`Confirmer ${estNode.name} comme mâle (♂)`}
                            aria-label={`Confirmer ${estNode.name} mâle`}
                            className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-sky-300 transition hover:border-sky-400/50 hover:bg-sky-500/15"
                          >
                            ♂
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmSterileSexSplit(sp, est.nodeId, 0)}
                            title={`Confirmer ${estNode.name} comme femelle (♀)`}
                            aria-label={`Confirmer ${estNode.name} femelle`}
                            className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-pink-300 transition hover:border-pink-400/50 hover:bg-pink-500/15"
                          >
                            ♀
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
              data-tutorial={genIdx === 0 ? 'cloning-first-gen' : undefined}
              className="rounded-xl border border-white/10 bg-[#13151a] overflow-hidden"
            >
              <div
                data-tutorial={genIdx === 0 ? 'cloning-first-gen-header' : undefined}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums">
                    Génération {gen}
                  </span>
                  {genPlan.totalSterile > 0 && (
                    <span className="font-mono text-sm text-zinc-400 tabular-nums">
                      {genPlan.totalSterile} stérile{genPlan.totalSterile > 1 ? 's' : ''}
                    </span>
                  )}
                  {totalFertileDestroy > 0 && (
                    <span className="font-mono text-sm text-sky-300/90 tabular-nums">
                      {genPlan.totalSterile > 0 ? '· ' : ''}
                      {totalFertileDestroy} non féconde{totalFertileDestroy > 1 ? 's' : ''} terminée
                      {totalFertileDestroy > 1 ? 's' : ''}
                    </span>
                  )}
                  {!hasExtractions && (
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      · 0 à détruire
                    </span>
                  )}
                  {!hasPairs && totalGenEstClones === 0 && (
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      · 0 à cloner
                    </span>
                  )}
                </div>

                {gen === 1 && hasExtractions && (
                  <span className="text-xs text-zinc-400">
                    G1 : pas de ressource à l’extraction (libérer ou vendre si à purger).
                  </span>
                )}
              </div>

              <div className={`grid gap-4 p-4 sm:p-5 ${isSplit ? 'lg:grid-cols-2' : ''}`}>
                {/* TO DESTROY / EXTRACT FIRST */}
                {hasExtractions && (
                  <div
                    data-tutorial={genIdx === 0 ? 'cloning-first-gen-destroy' : undefined}
                    className="border border-white/10 border-t-2 border-t-rose-400/80 bg-[#13151a] p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2">
                        <Flame className="h-4 w-4 text-rose-400" aria-hidden="true" />
                        <h3 className="text-sm font-bold uppercase tracking-wide text-zinc-200 tabular-nums">
                          {hasPairs ? '1. ' : ''}À détruire / extraire ({totalGenDestroy})
                        </h3>
                      </div>

                      <ConfirmActionButton
                        label={`Tout retirer (G${gen})`}
                        confirmLabel={`Retirer ${totalGenDestroy} (G${gen})`}
                        onConfirm={() => confirmAllExtractionsForGen(gen)}
                        className="rounded-md border border-rose-400/35 bg-[#1a1d24] px-3 py-1 text-xs font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/15"
                      />
                    </div>

                    {hasSterileExtractions && (
                      <div className="space-y-2.5">
                        {hasFertileExtractions && (
                          <p className="text-xs font-semibold text-rose-300/90">
                            Filtre « Stérile » — à purger AVANT clonage ({totalSterileDestroy})
                          </p>
                        )}
                        <div className={isSplit ? 'space-y-2.5' : 'grid gap-2.5 lg:grid-cols-2'}>
                          {genPlan.extractions.map((ext) => (
                            <ExtractionItemRow
                              key={`sterile_${ext.nodeId}_${ext.sex}`}
                              ext={ext}
                              node={meta.byId[ext.nodeId]}
                              resourceName={resourceName}
                              onExtract={confirmExtractionItem}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {hasFertileExtractions && (
                      <div
                        className={`space-y-2.5 ${
                          hasSterileExtractions ? 'border-t border-white/10 pt-3' : ''
                        }`}
                      >
                        <p className="text-xs font-semibold text-sky-300/90">
                          Filtre « Non féconde » — à vendre / extraire, hors enclos (
                          {totalFertileDestroy})
                        </p>
                        <div className={isSplit ? 'space-y-2.5' : 'grid gap-2.5 lg:grid-cols-2'}>
                          {genPlan.fertileExtractions.map((ext) => (
                            <ExtractionItemRow
                              key={`fertile_${ext.nodeId}_${ext.sex}`}
                              ext={ext}
                              node={meta.byId[ext.nodeId]}
                              resourceName={resourceName}
                              onExtract={confirmExtractionItem}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TO CLONE & KEEP + ESTIMATED STERILES */}
                {(hasPairs || hasEstimated || genPlan.heldForNextCycle.length > 0) && (
                  <div className="space-y-3">
                    {hasPairs && (
                      <div
                        data-tutorial={genIdx === 0 ? 'cloning-first-gen-pairs' : undefined}
                        className="border border-white/10 border-t-2 border-t-emerald-400/80 bg-[#13151a] p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                          <div className="flex items-center gap-2">
                            <Recycle className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                            <h3 className="text-sm font-bold uppercase tracking-wide text-zinc-200 tabular-nums">
                              {hasExtractions ? '2. ' : ''}Paires à cloner ({totalGenPairs})
                            </h3>
                          </div>
                          <span className="font-mono text-xs text-zinc-500 tabular-nums">
                            2 stériles → 1 non féconde
                          </span>
                        </div>

                        <div className={isSplit ? 'space-y-2.5' : 'grid gap-2.5 lg:grid-cols-2'}>
                          {(stabilizedPairsByGen[gen]?.orderedPairs ?? genPlan.pairs).map(
                            (pair) => (
                              <CloningPairRow
                                key={pair.id}
                                pair={pair}
                                byId={meta.byId}
                                onResolve={(p, chosen) => resolveCloningPair(p, chosen)}
                              />
                            )
                          )}
                        </div>
                      </div>
                    )}

                    {hasEstimated && (
                      <div className="rounded-lg border border-white/10 bg-[#13151a] p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                          <h3 className="text-sm font-bold text-zinc-200">
                            Sexes estimés (import sans filtre ♂)
                          </h3>
                          <span className="font-mono text-xs text-zinc-500 tabular-nums">
                            {genPlan.estimatedSteriles.reduce((s, e) => s + e.total, 0)} stérile
                            {genPlan.estimatedSteriles.reduce((s, e) => s + e.total, 0) > 1
                              ? 's'
                              : ''}
                          </span>
                        </div>

                        <div className={isSplit ? 'space-y-2.5' : 'grid gap-2.5 lg:grid-cols-2'}>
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
                      label="En attente (prochain cycle, ne pas cloner) :"
                      showClock
                    />
                  </div>
                )}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
};
