import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, Coins, HelpCircle, X } from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { formatGenetonScrollCount } from '../../engine/genetonOptimizer';
import { formatDecimal, formatNumber, useI18n } from '../../i18n';
import { useBreedingStore } from '../../store/useBreedingStore';
import { NumericDraftInput } from './NumericDraftInput';

const GENETON_GUIDE_OPEN_KEY = 'elevage_opti_geneton_guide_open';

function readGuideOpen(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(GENETON_GUIDE_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeGuideOpen(open: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (open) {
      window.localStorage.setItem(GENETON_GUIDE_OPEN_KEY, '1');
    } else {
      window.localStorage.removeItem(GENETON_GUIDE_OPEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function formatGenetons(value: number, locale: 'fr' | 'en'): string {
  return formatNumber(value, locale);
}

function formatSignedPct(value: number, locale: 'fr' | 'en'): string {
  const rounded = Math.round(value * 10) / 10;
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : formatDecimal(rounded, 1, locale);
  const suffix = locale === 'en' ? '%' : ' %';
  return rounded >= 0 ? `+${formatted}${suffix}` : `${formatted}${suffix}`;
}

export const GenetonBanner: React.FC = () => {
  const {
    state,
    genetonPlan,
    setPlannerMode,
    setGenetonSettings,
    updateSpeciesSettings,
  } = useBreedingStore();
  const { locale, t, getMountName } = useI18n();
  const isEn = locale === 'en';

  const [guideOpen, setGuideOpen] = useState<boolean>(() => readGuideOpen());

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const settings = state.settings[sp];
  if ((settings.plannerMode ?? 'achievements') !== 'geneton') return null;

  const toggleGuide = () => {
    setGuideOpen((prev) => {
      const next = !prev;
      writeGuideOpen(next);
      return next;
    });
  };

  const closeGuide = () => {
    setGuideOpen(false);
    writeGuideOpen(false);
  };

  const p = genetonPlan.summary.targetRatePercent / 100;
  const kFactor = 0.5 + 3 * p - 2 * p * p;
  const netYieldPct = (kFactor - 1) * 100;

  const g9AId = genetonPlan.parentG9Pair?.[0] ?? null;
  const g9BId = genetonPlan.parentG9Pair?.[1] ?? null;
  const g9AName = g9AId && meta.byId[g9AId] ? getMountName(meta.byId[g9AId]) : g9AId ?? 'G9 A';
  const g9BName = g9BId && meta.byId[g9BId] ? getMountName(meta.byId[g9BId]) : g9BId ?? 'G9 B';
  const activeA = g9AId ? genetonPlan.g9ActiveCounts[g9AId] ?? 0 : 0;
  const activeB = g9BId ? genetonPlan.g9ActiveCounts[g9BId] ?? 0 : 0;
  const neutralG1Name =
    genetonPlan.neutralG1Id && meta.byId[genetonPlan.neutralG1Id]
      ? getMountName(meta.byId[genetonPlan.neutralG1Id])
      : genetonPlan.neutralG1Id ?? 'G1';
  const g9Short = g9AName.slice(0, 4);

  const prodThreshold = genetonPlan.summary.duplicationEnabled
    ? genetonPlan.summary.seedFloor + 1
    : 1;
  const statusConfig =
    genetonPlan.loopStatus === 'producing'
      ? {
          label: t('geneton.status.producing'),
          className: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200',
          dotClass: 'bg-emerald-400',
        }
      : genetonPlan.loopStatus === 'bootstrapping'
      ? {
          label: t('geneton.status.bootstrapping', { a: activeA, b: activeB, t: prodThreshold }),
          className: 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200',
          dotClass: 'bg-cyan-400',
        }
      : genetonPlan.loopStatus === 'single_g9'
      ? {
          label: t('geneton.status.singleG9'),
          className: 'border-amber-400/35 bg-amber-500/10 text-amber-200',
          dotClass: 'bg-[#f5b82e]',
        }
      : {
          label: t('geneton.status.none'),
          className: 'border-rose-400/35 bg-rose-500/10 text-rose-200',
          dotClass: 'bg-rose-400',
        };

  const getG10Label = (g10Id: string): string => {
    const node = meta.byId[g10Id];
    return node ? getMountName(node) : g10Id;
  };

  const powerfulScrollLabel = formatGenetonScrollCount(
    genetonPlan.summary.equivalentPowerfulScrolls,
    locale
  );
  const isPluralPowerful = genetonPlan.summary.equivalentPowerfulScrolls >= 2;
  const scrollWord = isPluralPowerful ? t('geneton.scrollPlural') : t('geneton.scrollSingular');
  const waveSummaryTitle = t('geneton.waveSummary', {
    genetons: formatGenetons(genetonPlan.summary.expectedGenetonsTotal, locale),
    scrolls: powerfulScrollLabel,
    scrollLabel: scrollWord,
  });

  return (
    <section
      aria-label={isEn ? 'Genetons Mode contextual bar' : 'Barre contextuelle Mode Génétons'}
      className="mb-4 rounded-xl border border-amber-400/25 bg-[#13151a] px-3 py-2 sm:px-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap xl:flex-nowrap items-center gap-1.5 text-xs">
          {/* Badge */}
          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-200 whitespace-nowrap">
            <Coins className="h-3.5 w-3.5 text-[#f5b82e]" aria-hidden="true" />
            <span>{isEn ? 'Genetons' : 'Génétons'}</span>
          </span>

          {/* Status Pill */}
          <span
            title={genetonPlan.loopStatusMessage}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${statusConfig.className}`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusConfig.dotClass}`}
              aria-hidden="true"
            />
            <span>{statusConfig.label}</span>
          </span>

          {genetonPlan.loopStatus === 'no_g9' && (
            <button
              type="button"
              onClick={() =>
                updateSpeciesSettings({
                  plannerMode: 'achievements',
                  targetGeneration: 9,
                  targetNodeId: null,
                })
              }
              className="inline-flex shrink-0 items-center rounded-md border border-amber-400/40 bg-[#1a1d24] px-2 py-1 text-xs font-semibold text-amber-200 whitespace-nowrap transition hover:bg-amber-400/15"
            >
              {isEn ? 'Goal G9' : 'Objectif G9'}
            </button>
          )}

          {/* Target G10 selector */}
          <label className="inline-flex shrink-0 items-center gap-1 text-zinc-400">
            <span className="font-medium whitespace-nowrap">{isEn ? 'Target:' : 'Cible :'}</span>
            <select
              aria-label={
                isEn
                  ? 'Choose target G10 mount for the Genetons loop'
                  : 'Choisir la monture G10 cible pour la boucle Génétons'
              }
              value={settings.genetonTargetG10Id ?? ''}
              onChange={(e) =>
                setGenetonSettings({
                  genetonTargetG10Id: e.target.value ? e.target.value : null,
                })
              }
              className="max-w-[210px] rounded-md border border-white/10 bg-[#0c0d10] px-1.5 py-1 text-xs font-semibold text-zinc-100 focus:border-[#f5b82e] focus:outline-none"
            >
              <option value="">
                Auto · {g9AName} × {g9BName}
              </option>
              {genetonPlan.availableG10Targets.map((g10Id) => (
                <option key={g10Id} value={g10Id}>
                  {getG10Label(g10Id)}
                </option>
              ))}
            </select>
          </label>

          {/* Toggle Duplication G1 */}
          <label
            title={
              isEn
                ? 'Enable G9 × G1 and Carrier × G1 duplication loop'
                : 'Activer la boucle de duplication G9 × G1 et Porteuse × G1'
            }
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-[#0c0d10] px-2 py-1 text-zinc-200 hover:border-white/20"
          >
            <input
              type="checkbox"
              checked={genetonPlan.summary.duplicationEnabled}
              onChange={(e) =>
                setGenetonSettings({ genetonEnableDuplication: e.target.checked })
              }
              className="rounded accent-amber-400"
            />
            <span className="font-medium whitespace-nowrap">Dup. G1</span>
          </label>

          {/* Compact G1 duplication color lock */}
          {genetonPlan.summary.duplicationEnabled && (
            <label
              title={
                isEn
                  ? 'G1 color used for duplication and carriers'
                  : 'Couleur G1 utilisée pour la duplication et les porteuses'
              }
              className="inline-flex shrink-0 items-center gap-1 text-zinc-400"
            >
              <span className="font-medium whitespace-nowrap">G1 :</span>
              <select
                aria-label={
                  isEn
                    ? 'Lock G1 color used for duplication and carriers'
                    : 'Verrouiller la couleur G1 utilisée pour la duplication et les porteuses'
                }
                value={settings.genetonDuplicationG1Id ?? ''}
                onChange={(e) =>
                  setGenetonSettings({
                    genetonDuplicationG1Id: e.target.value ? e.target.value : null,
                  })
                }
                className="max-w-[125px] rounded-md border border-white/10 bg-[#0c0d10] px-1.5 py-1 text-xs font-semibold text-zinc-100 focus:border-[#f5b82e] focus:outline-none"
              >
                <option value="">Auto ({neutralG1Name})</option>
                {genetonPlan.availableG1Ids.map((g1Id) => {
                  const node = meta.byId[g1Id];
                  return (
                    <option key={g1Id} value={g1Id}>
                      {node ? getMountName(node) : g1Id}
                    </option>
                  );
                })}
              </select>
            </label>
          )}

          {/* Numeric Floor / G9 */}
          <label
            title={
              isEn
                ? 'Minimum non-sterile mounts per G9 color before launching G9 × G9 → G10'
                : 'Minimum de montures non stériles par couleur G9 avant de lancer G9 × G9 → G10'
            }
            className="inline-flex shrink-0 items-center gap-1 text-zinc-400 cursor-help"
          >
            <span className="font-medium whitespace-nowrap">{t('geneton.floorLabel')} :</span>
            <NumericDraftInput
              min={0}
              max={20}
              liveCommit
              ariaLabel={
                isEn
                  ? 'Minimum non-sterile mounts per G9 color before launching G9 × G9 → G10'
                  : 'Minimum de montures non stériles par couleur G9 avant de lancer G9 × G9 → G10'
              }
              value={genetonPlan.summary.seedFloor}
              onCommit={(val) => setGenetonSettings({ genetonSeedFloor: val })}
              className="no-spinners h-7 w-10 rounded-md border border-white/10 bg-[#0c0d10] text-center font-mono text-xs font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
            />
          </label>
        </div>

        <div className="flex shrink-0 flex-wrap xl:flex-nowrap items-center gap-1.5 ml-auto">
          <span
            title={waveSummaryTitle}
            className="rounded-md border border-white/10 bg-[#0c0d10] px-2 py-1 font-mono text-xs text-zinc-300 tabular-nums whitespace-nowrap"
          >
            ~
            <strong className="text-amber-200">
              {formatGenetons(genetonPlan.summary.expectedGenetonsTotal, locale)}
            </strong>{' '}
            {isEn ? 'gen.' : 'gén.'} · ≈{' '}
            <strong className="text-zinc-100">{powerfulScrollLabel}</strong>{' '}
            {isEn ? 'Powerful' : `Puissant${isPluralPowerful ? 's' : ''}`}
          </span>

          <button
            type="button"
            aria-expanded={guideOpen}
            onClick={toggleGuide}
            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold whitespace-nowrap transition ${
              guideOpen
                ? 'border-amber-400/45 bg-amber-400/15 text-amber-200'
                : 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/[0.28] hover:bg-[#27272a]'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('geneton.methodToggle')}</span>
          </button>

          <button
            type="button"
            title={isEn ? 'Return to Achievements Mode' : 'Revenir en Mode Succès'}
            onClick={() => setPlannerMode('achievements')}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/15 bg-[#1a1d24] px-2 py-1 text-xs font-semibold text-zinc-200 whitespace-nowrap transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <span>{t('header.nav.achievements')}</span>
          </button>
        </div>
      </div>

      {genetonPlan.summary.highLevelWarning && (
        <div
          role="note"
          className="flex items-center gap-2 rounded-md border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            {isEn
              ? `Lv. ${settings.parentLevel}: above lv. 100, XP time lowers yield per hour (sweet spot: lv. 50–80).`
              : `Niv. ${settings.parentLevel} : au-delà du niv. 100, le temps d'XP fait chuter le rendement/heure (sweet spot : niv. 50–80).`}
          </span>
        </div>
      )}

      {guideOpen && (
        <div
          role="region"
          aria-label={isEn ? 'G9 Method technical guide' : 'Guide technique Méthode G9'}
          className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-200">
              {isEn ? 'G9 Method — Target breeding state' : "Méthode G9 — État cible de l'élevage"}
            </h2>
            <button
              type="button"
              onClick={closeGuide}
              aria-label={isEn ? 'Close G9 Method panel' : 'Fermer le panneau Méthode G9'}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-zinc-400 transition hover:border-white/25 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
            <div className="rounded-md border border-white/10 bg-[#13151a] p-3 space-y-1">
              <h3 className="font-bold text-zinc-100">
                {isEn
                  ? '1. Target state — Stationary G9 → G10 loop'
                  : '1. État cible — Boucle stationnaire G9 → G10'}
              </h3>
              <p className="text-zinc-400">
                {isEn ? (
                  <>
                    Keep both target G9s (<strong className="text-zinc-200">{g9AName}</strong> /{' '}
                    <strong className="text-zinc-200">{g9BName}</strong>) free of G10 ancestors
                    (parents &amp; grandparents ≤ G9, since any G10 ancestry yields{' '}
                    <strong className="text-zinc-200">0 genetons</strong>) above the{' '}
                    <strong className="text-zinc-200">Floor / G9</strong> to sustain{' '}
                    <strong className="text-amber-200">G9 × G9 → G10</strong> (1,000 genetons /
                    success + extractable or sellable G10).
                  </>
                ) : (
                  <>
                    Maintiens les deux G9 cibles (<strong className="text-zinc-200">{g9AName}</strong> /{' '}
                    <strong className="text-zinc-200">{g9BName}</strong>) sans ancêtre G10 (parents et
                    grands-parents ≤ G9, car toute ascendance G10 ={' '}
                    <strong className="text-zinc-200">0 généton</strong>) au-dessus du{' '}
                    <strong className="text-zinc-200">Plancher / G9</strong> pour enchaîner{' '}
                    <strong className="text-amber-200">G9 × G9 → G10</strong> (1 000 génétons / succès
                    + G10 extractible ou vendable).
                  </>
                )}
              </p>
            </div>

            <div className="rounded-md border border-white/10 bg-[#13151a] p-3 space-y-1">
              <h3 className="font-bold text-zinc-100">
                {isEn ? '2. Duplication & G1 carriers' : '2. Duplication & G1 porteuses'}
              </h3>
              {genetonPlan.hasCrossG10Recipe ? (
                <p className="text-zinc-400">
                  {isEn ? (
                    <>
                      On <strong className="text-zinc-200">G9 × G1</strong>, the bicolor G10 (+502
                      genetons) takes the success rate <span className="font-mono text-zinc-200">p</span>;
                      the G9 and G1 carrier fall on the failure branch{' '}
                      <span className="font-mono text-zinc-200">(1 − p)</span> — keep duplication
                      parents low level (lv. 1) with no Optimakina. Lock a single G1 color (e.g.{' '}
                      <strong className="text-zinc-200">{neutralG1Name}</strong>) and rename your
                      carriers in-game (e.g.{' '}
                      <span className="font-mono text-amber-200">P-{g9Short}</span>) so they never mix
                      with wild G1s.
                    </>
                  ) : (
                    <>
                      Sur <strong className="text-zinc-200">G9 × G1</strong>, la G10 bicolore (+502
                      génétons) prend le taux <span className="font-mono text-zinc-200">p</span> ; la G9
                      et la G1 porteuse tombent sur l&apos;échec{' '}
                      <span className="font-mono text-zinc-200">(1 − p)</span> — garde donc tes parents
                      de duplication bas niveau (niv. 1) et sans Optimakina. Utilise une seule couleur G1
                      (ex. <strong className="text-zinc-200">{neutralG1Name}</strong>) et renomme tes
                      porteuses en jeu (ex.{' '}
                      <span className="font-mono text-amber-200">P-{g9Short}</span>) pour ne pas les
                      mélanger aux G1 sauvages.
                    </>
                  )}
                </p>
              ) : (
                <>
                  <p className="text-zinc-400">
                    {isEn ? (
                      <>
                        <strong className="text-zinc-200">G9 × wild / pure G1</strong> yields the G9,
                        or else a <strong className="text-amber-200">G1 carrier</strong> (G9 as direct
                        parent). Sterile carriers clone{' '}
                        <strong className="text-zinc-200">with each other (same G9, same sex)</strong>.
                      </>
                    ) : (
                      <>
                        <strong className="text-zinc-200">G9 × G1 sauvage / pure</strong> donne la G9,
                        sinon une <strong className="text-amber-200">G1 porteuse</strong> (G9 en parent
                        direct). Les porteuses stériles se clonent{' '}
                        <strong className="text-zinc-200">entre elles (même G9, même sexe)</strong>.
                      </>
                    )}
                  </p>
                  <p className="font-mono text-[0.6875rem] text-zinc-300 tabular-nums pt-0.5">
                    {isEn ? 'K_out' : 'K_sortie'} = K × ({isEn ? '0.5 + 3p − 2p²' : '0,5 + 3p − 2p²'}) →{' '}
                    <strong className="text-emerald-300">
                      {formatSignedPct(netYieldPct, locale)}
                    </strong>{' '}
                    {isEn
                      ? `net at lv. ${settings.parentLevel} (p = ${genetonPlan.summary.targetRatePercent}%).`
                      : `net au niv. ${settings.parentLevel} (p = ${genetonPlan.summary.targetRatePercent} %).`}
                  </p>
                </>
              )}
            </div>

            <div className="rounded-md border border-white/10 bg-[#13151a] p-3 space-y-1">
              <h3 className="font-bold text-zinc-100">
                {isEn ? '3. XP sweet spot & Makinas' : '3. Sweet spot XP & Makinas'}
              </h3>
              <p className="text-zinc-400">
                {isEn ? (
                  <>
                    Aim for <strong className="text-zinc-200">lv. 50–80</strong> (45–54%, XP enabled
                    as 2nd gauge alongside Love/Stamina). Above lv. 100, the XP curve (×5 time to
                    lv. 200) crushes yield/hour. Optimakina (+20%) on G9×G9 ={' '}
                    <strong className="text-zinc-200">+200 genetons and +0.2 G10</strong> with zero
                    extra paddock time (compare vs market price; avoid on G9×G1). Use Animakina only
                    on a true sex deadlock between both G9s.
                  </>
                ) : (
                  <>
                    Vise <strong className="text-zinc-200">niv. 50–80</strong> (45–54 %, XP activée en
                    2e jauge pendant Amour/Endurance). Au-delà du niv. 100, la courbe d&apos;XP (×5
                    temps jusqu&apos;au niv. 200) effondre le rendement/heure. Optimakina (+20 %) sur
                    G9×G9 = <strong className="text-zinc-200">+200 génétons et +0,2 G10</strong> sans
                    temps d&apos;enclos (à comparer au prix HDV ; à éviter sur G9×G1). Animakina
                    uniquement sur vrai blocage de sexe entre les deux G9.
                  </>
                )}
              </p>
            </div>

            <div className="rounded-md border border-white/10 bg-[#13151a] p-3 space-y-1">
              <h3 className="font-bold text-zinc-100">
                {isEn ? '4. G10 exit & conversion' : '4. Sortie des G10 & conversion'}
              </h3>
              <p className="text-zinc-400">
                {isEn ? (
                  <>
                    Fertile G10s are extracted or sold directly (never put in paddocks). Already
                    breedable G10s go into <strong className="text-zinc-200">G10 extraction bonus</strong>{' '}
                    (+50% resources, 0 genetons). Exchange rate:{' '}
                    <span className="font-mono text-zinc-200">
                      Small 10 · Scroll 30 · Great 70 · Powerful 170
                    </span>{' '}
                    — check kamas/geneton prices on the market.
                  </>
                ) : (
                  <>
                    G10 non fécondes extraites ou vendues directement (jamais en enclos). G10 déjà
                    fécondes en <strong className="text-zinc-200">Bonus extraction G10</strong> (+50 %
                    ressources, 0 généton). Barème Eugène Éton :{' '}
                    <span className="font-mono text-zinc-200">
                      Petit 10 · Parchemin 30 · Grand 70 · Puissant 170
                    </span>{' '}
                    — vérifie le ratio kamas/généton en HDV.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
