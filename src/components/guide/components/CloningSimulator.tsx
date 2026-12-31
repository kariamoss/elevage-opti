import React, { useMemo, useState } from 'react';
import { ArrowRight, Dices, Sparkles } from 'lucide-react';
import { SPECIES_REGISTRY } from '../../../data';
import { useI18n } from '../../../i18n';
import { SpeciesId } from '../../../types/breeding';
import { DofusAssetIcon } from '../../common/DofusAssetIcon';
import { MountBadge } from '../../common/MountBadge';
import { SexIcon } from '../../common/SexIcon';

interface CloningSimulatorProps {
  species: SpeciesId;
}

type Sex = 'M' | 'F';

export interface CloningOutcome {
  nodeId: string;
  sex: Sex;
  probability: number;
}

/**
 * Compute Dofus 3.7 cloning outcomes (2 sterile mounts -> 1 non-fertile copy).
 * Cloning preserves one of the two chosen mounts verbatim (color, sex, genealogy):
 * 100% if both parents are identical, otherwise 50/50 between parent A and parent B.
 */
export function getCloningOutcomes(
  parentAId: string,
  parentASex: Sex,
  parentBId: string,
  parentBSex: Sex
): CloningOutcome[] {
  if (!parentAId || !parentBId) return [];
  if (parentAId === parentBId && parentASex === parentBSex) {
    return [{ nodeId: parentAId, sex: parentASex, probability: 100 }];
  }
  return [
    { nodeId: parentAId, sex: parentASex, probability: 50 },
    { nodeId: parentBId, sex: parentBSex, probability: 50 },
  ];
}

export const CloningSimulator: React.FC<CloningSimulatorProps> = ({ species }) => {
  const { locale, getMountName } = useI18n();
  const isEn = locale === 'en';
  const g1Nodes = useMemo(
    () => SPECIES_REGISTRY[species].nodes.filter((n) => n.generation === 1).slice(0, 3),
    [species]
  );

  const [parentAId, setParentAId] = useState<string>(() => g1Nodes[0]?.id ?? '');
  const [parentASex, setParentASex] = useState<Sex>('M');
  const [parentBId, setParentBId] = useState<string>(() => g1Nodes[0]?.id ?? '');
  const [parentBSex, setParentBSex] = useState<Sex>('M');
  const [lastRoll, setLastRoll] = useState<{ nodeId: string; sex: Sex; count: number } | null>(null);

  const nodeA = SPECIES_REGISTRY[species].byId[parentAId] ?? g1Nodes[0];
  const nodeB = SPECIES_REGISTRY[species].byId[parentBId] ?? g1Nodes[0];

  const outcomes = useMemo<CloningOutcome[]>(
    () =>
      nodeA && nodeB
        ? getCloningOutcomes(nodeA.id, parentASex, nodeB.id, parentBSex)
        : [],
    [nodeA, nodeB, parentASex, parentBSex]
  );

  const rollClone = () => {
    if (outcomes.length === 0) return;
    const picked = outcomes[Math.floor(Math.random() * outcomes.length)];
    setLastRoll((prev) => ({
      nodeId: picked.nodeId,
      sex: picked.sex,
      count: (prev?.count ?? 0) + 1,
    }));
  };

  if (!nodeA || !nodeB) return null;

  return (
    <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="flex items-center gap-3 text-base font-bold text-[#f4f4f5]">
          <DofusAssetIcon
            src="/assets/dofus/ui-clonage.png"
            alt=""
            size={52}
            className="h-12 w-12 shrink-0"
          />
          <span>{isEn ? 'Cloning' : 'Clonage'}</span>
        </h2>
        <p className="text-xs sm:text-[0.8125rem] text-[#a1a1aa]">
          {isEn ? (
            <>
              After each mating, both parents become{' '}
              <strong className="text-[#f4f4f5]">Sterile</strong>. Cloning keeps an exact copy
              (color, sex, and lineage) of one of the two chosen Sterile mounts: 100% if both are
              identical, otherwise 50/50 between the two.
            </>
          ) : (
            <>
              Après chaque accouplement, les deux parents deviennent{' '}
              <strong className="text-[#f4f4f5]">Stériles</strong>. Le clonage garde une copie exacte
              (couleur, sexe et généalogie) d&apos;une des deux montures Stériles choisies : 100 % si
              elles sont identiques, sinon 50/50 entre les deux.
            </>
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_auto_1fr] lg:items-center">
        {/* Sélecteurs des 2 parents */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            { label: isEn ? 'Sterile parent 1' : 'Parent stérile 1', id: nodeA.id, setId: setParentAId, sex: parentASex, setSex: setParentASex },
            { label: isEn ? 'Sterile parent 2' : 'Parent stérile 2', id: nodeB.id, setId: setParentBId, sex: parentBSex, setSex: setParentBSex },
          ].map((p) => (
            <div key={p.label} className="space-y-2 rounded-lg border border-white/10 bg-[#0c0d10] p-3">
              <span className="block text-[0.6875rem] font-semibold text-[#a1a1aa]">{p.label}</span>
              <div className="flex flex-wrap gap-1">
                {g1Nodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    aria-pressed={p.id === n.id}
                    onClick={() => p.setId(n.id)}
                    className={`rounded border px-2 py-0.5 text-xs transition ${
                      p.id === n.id
                        ? 'border-white/35 bg-[#27272a] font-semibold text-[#f4f4f5]'
                        : 'border-white/10 bg-[#13151a] text-zinc-400 hover:text-[#f4f4f5]'
                    }`}
                  >
                    {getMountName(n)}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {(['M', 'F'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={p.sex === s}
                    onClick={() => p.setSex(s)}
                    className={`flex-1 inline-flex items-center justify-center gap-1 rounded border py-1 font-mono text-xs font-bold transition ${
                      p.sex === s
                        ? s === 'M'
                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                          : 'border-pink-400/50 bg-pink-500/15 text-pink-300'
                        : 'border-white/10 bg-[#13151a] text-zinc-400'
                    }`}
                  >
                    <SexIcon sex={s} className="h-3 w-3" />
                    <span>{s === 'M' ? (isEn ? 'Male' : 'Mâle') : isEn ? 'Female' : 'Femelle'}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden justify-center lg:flex" aria-hidden="true">
          <ArrowRight className="h-5 w-5 text-zinc-500" />
        </div>

        {/* Résultats possibles + tirage */}
        <div className="space-y-3 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300">
              {isEn ? 'Cloning outcome (Fertile)' : 'Issu du clonage (Non féconde)'}
            </span>
            <button
              type="button"
              onClick={rollClone}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-2.5 py-1 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b82e]/60"
            >
              <Dices className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? 'Test' : 'Tester'}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {outcomes.map((o) => {
              const node = SPECIES_REGISTRY[species].byId[o.nodeId];
              if (!node) return null;
              return (
                <div
                  key={`${o.nodeId}-${o.sex}`}
                  className="flex items-center justify-between rounded border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs"
                >
                  <MountBadge node={node} sex={o.sex} compact />
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      o.probability === 100 ? 'text-emerald-300' : 'text-zinc-200'
                    }`}
                  >
                    {o.probability}
                    {isEn ? '%' : ' %'}
                  </span>
                </div>
              );
            })}
          </div>

          {lastRoll && SPECIES_REGISTRY[species].byId[lastRoll.nodeId] && (
            <div
              key={lastRoll.count}
              className="animate-panel-enter flex items-center justify-between rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs"
            >
              <span className="text-emerald-200">
                {isEn ? `Roll #${lastRoll.count}:` : `Tirage #${lastRoll.count} :`}
              </span>
              <MountBadge
                node={SPECIES_REGISTRY[species].byId[lastRoll.nodeId]}
                sex={lastRoll.sex}
                compact
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs leading-relaxed text-emerald-200">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
        <span>
          {isEn ? (
            <>
              <strong className="text-emerald-100">Maximum guaranteed clones:</strong> the tool
              pairs identical sterile mounts first (100% sure), groups singletons by the same sex to
              limit randomness, and rebalances your males and females for upcoming matings.
            </>
          ) : (
            <>
              <strong className="text-emerald-100">Maximum de clones garantis :</strong> l&apos;outil
              te propose le clonage de tes paires identiques (100 % sûr), regroupe les stériles
              isolées par même sexe pour limiter le hasard, et rééquilibre tes mâles et femelles pour
              les prochains accouplements.
            </>
          )}
        </span>
      </div>
    </section>
  );
};