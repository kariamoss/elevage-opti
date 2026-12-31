import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { SPECIES_LIST, SPECIES_REGISTRY } from '../../../data';
import { getExtractionYield } from '../../../engine/cloningOptimizer';
import { useI18n } from '../../../i18n';
import { SpeciesId } from '../../../types/breeding';
import { DofusAssetIcon } from '../../common/DofusAssetIcon';

interface ExtractionSimulatorProps {
  species: SpeciesId;
}

const GENERATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export const ExtractionSimulator: React.FC<ExtractionSimulatorProps> = ({ species }) => {
  const { locale, getSpeciesName, getResourceName } = useI18n();
  const isEn = locale === 'en';
  const [selectedSpecies, setSelectedSpecies] = useState<SpeciesId>(species);
  const [generation, setGeneration] = useState<number>(6);

  useEffect(() => {
    setSelectedSpecies(species);
  }, [species]);

  const meta = SPECIES_REGISTRY[selectedSpecies];
  const isG1 = generation === 1;
  const unitYield = getExtractionYield(generation, 1);
  const resourceShortName = meta.extractionResource.split(' ')[0];
  const resourcePartitive = /^[aeiouyh]/i.test(resourceShortName)
    ? `d'${resourceShortName.toLowerCase()}`
    : `de ${resourceShortName.toLowerCase()}`;
  const resName = getResourceName(selectedSpecies);
  const spLabel = getSpeciesName(selectedSpecies);

  return (
    <div className="grid grid-cols-1 gap-4 rounded-lg border border-white/10 bg-[#0c0d10] p-4 lg:grid-cols-[1.15fr_auto_1fr] lg:items-center">
      {/* Sélection type de monture + génération */}
      <div className="space-y-4">
        <div className="space-y-2">
          <span className="block text-[0.6875rem] font-semibold text-[#a1a1aa]">
            {isEn ? 'Mount species' : 'Type de monture'}
          </span>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={isEn ? 'Mount species' : 'Type de monture'}>
            {SPECIES_LIST.map((spId) => {
              const active = selectedSpecies === spId;
              return (
                <button
                  key={spId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedSpecies(spId)}
                  className={`inline-flex min-w-0 flex-col items-center justify-center gap-1 rounded-md border px-2 py-2 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:flex-row sm:gap-1.5 ${
                    active
                      ? 'border-white/[0.28] bg-[#27272a] font-semibold text-[#f4f4f5]'
                      : 'border-white/10 bg-[#13151a] text-zinc-400 hover:border-white/20 hover:text-[#f4f4f5]'
                  }`}
                >
                  <DofusAssetIcon
                    src={`/assets/dofus/mount-${spId}.png`}
                    alt=""
                    size={20}
                    className="h-5 w-5 shrink-0"
                  />
                  <span className="leading-tight">{getSpeciesName(spId)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[0.6875rem] font-semibold text-[#a1a1aa]">
              {isEn ? 'Generation' : 'Génération'}
            </span>
            <span className="font-mono text-[0.6875rem] text-zinc-400 tabular-nums">
              {isG1
                ? isEn
                  ? 'G1: 0 resources'
                  : 'G1 : 0 ressource'
                : isEn
                ? `G${generation}: ${unitYield} / mount`
                : `G${generation} : ${unitYield} / monture`}
            </span>
          </div>
          <div
            className="grid grid-cols-5 gap-1.5 sm:grid-cols-10"
            role="group"
            aria-label={isEn ? 'Mount generation' : 'Génération de la monture'}
          >
            {GENERATIONS.map((gen) => {
              const active = generation === gen;
              const isFirst = gen === 1;
              return (
                <button
                  key={gen}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGeneration(gen)}
                  className={`rounded-md border py-1.5 font-mono text-xs tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                    active
                      ? isFirst
                        ? 'border-rose-400/50 bg-rose-500/15 font-bold text-rose-200'
                        : 'border-white/[0.28] bg-[#27272a] font-bold text-[#f4f4f5]'
                      : isFirst
                        ? 'border-white/10 bg-[#13151a] text-zinc-400 hover:border-rose-400/35 hover:text-rose-200'
                        : 'border-white/10 bg-[#13151a] text-zinc-400 hover:border-white/20 hover:text-[#f4f4f5]'
                  }`}
                >
                  G{gen}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Flèche de transition desktop */}
      <div className="hidden justify-center lg:flex" aria-hidden="true">
        <ArrowRight className="h-5 w-5 text-zinc-500" />
      </div>

      {/* Résultat d'extraction */}
      <div
        className="space-y-3 rounded-lg border border-white/10 bg-[#13151a] p-3.5"
        aria-live="polite"
      >
        <span className="block text-xs font-semibold text-zinc-300">
          {isEn ? 'Resource gained' : 'Ressource obtenue'}
        </span>

        <div
          key={`${selectedSpecies}-${isG1 ? 'g1' : 'gn'}`}
          className="animate-panel-enter space-y-2.5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border bg-[#0c0d10] p-1.5 ${
                  isG1 ? 'border-white/10 opacity-45 grayscale' : 'border-white/15'
                }`}
              >
                <DofusAssetIcon
                  src={`/assets/dofus/ressource-${selectedSpecies}.png`}
                  alt={resName}
                  size={32}
                  className="h-8 w-8"
                />
              </div>
              <div className="min-w-0">
                <div
                  className={`truncate text-sm font-bold ${
                    isG1 ? 'text-zinc-400' : 'text-[#f4f4f5]'
                  }`}
                >
                  {resName}
                </div>
                <div className="font-mono text-[0.6875rem] text-zinc-400 tabular-nums">
                  {`1 ${spLabel} G${generation}`}
                </div>
              </div>
            </div>

            <div
              className={`shrink-0 font-mono text-2xl font-bold leading-none tabular-nums ${
                isG1 ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {isG1 ? '0' : `+${unitYield}`}
            </div>
          </div>

          {isG1 && (
            <div className="flex items-start gap-2 rounded-md border border-rose-400/35 bg-rose-500/10 px-2.5 py-2 text-xs leading-relaxed text-rose-200">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300"
                aria-hidden="true"
              />
              <span>
                {isEn ? (
                  <>
                    <strong className="text-rose-100">G1: no resources.</strong> Generation 1 mounts
                    yield no {resName.toLowerCase()} when extracted: keep them for mating or cloning,
                    otherwise release or sell them on the market.
                  </>
                ) : (
                  <>
                    <strong className="text-rose-100">G1 : aucune ressource.</strong> Les montures de
                    génération 1 ne donnent pas {resourcePartitive} à l&apos;extraction : garde-les
                    pour tes accouplements ou ton clonage, sinon libère-les ou vends-les en HDV.
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
