import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
} from 'lucide-react';
import { SPECIES_LIST, SPECIES_REGISTRY } from '../../data';
import { ActiveTab, useBreedingStore } from '../../store/useBreedingStore';
import { CaptureTravelCommand } from '../common/CaptureTravelCommand';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { SexIcon } from '../common/SexIcon';
import { CapturePlayground } from './CapturePlayground';
import { FuelTankLab } from './FuelTankLab';
import { MatingChanceLab } from './MatingChanceLab';
import { CloningSimulator } from './components/CloningSimulator';
import { EnclosSandbox } from './components/EnclosSandbox';

export type GuideTab = 'debuter' | 'enclos' | 'reproduction';

interface GuideViewProps {
  initialTab?: GuideTab;
}

const GUIDE_LAST_TAB_KEY = 'dofus_elevage_guide_subtab_v1';

function readLastGuideTab(): GuideTab | null {
  try {
    const raw = window.localStorage.getItem(GUIDE_LAST_TAB_KEY);
    if (raw === 'debuter' || raw === 'enclos' || raw === 'reproduction') {
      return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveLastGuideTab(tab: GuideTab): void {
  try {
    window.localStorage.setItem(GUIDE_LAST_TAB_KEY, tab);
  } catch {
    // ignore
  }
}

const SPECIES_MOUNT_ASSETS: Record<string, string> = {
  dragodinde: '/assets/dofus/mount-dragodinde.png',
  muldo: '/assets/dofus/mount-muldo.png',
  volkorne: '/assets/dofus/mount-volkorne.png',
};

const BREEDER_WORKSHOPS = [
  { city: 'Village Éleveurs', display: '[-20, 1]', copy: '/zaap -16,1\n/travel -20,1' },
  { city: 'Bonta', display: '[-30, -58]', copy: '/zaap -32,-56\n/travel -30,-58' },
  { city: 'Brâkmar', display: '[-25, 38]', copy: '/zaap -26,35\n/travel -25,38' },
  { city: 'Sufokia', display: '[19, 23]', copy: '/zaap 13,26\n/travel 19,23' },
] as const;

const ENCLOS_POSITIONS = [
  { n: 1, name: 'Débutant', display: '[-18, 0]', copy: '/zaap -16,1\n/travel -18,0', lvl: 'Niv. 1' },
  { n: 2, name: 'Novice', display: '[-19, 0]', copy: '/zaap -16,1\n/travel -19,0', lvl: 'Niv. 40' },
  { n: 3, name: 'Apprenti', display: '[-20, 0]', copy: '/zaap -16,1\n/travel -20,0', lvl: 'Niv. 80' },
  { n: 4, name: 'Initié', display: '[-20, 2]', copy: '/zaap -16,1\n/travel -20,2', lvl: 'Niv. 120' },
  { n: 5, name: 'Vétéran', display: '[-19, 2]', copy: '/zaap -16,1\n/travel -19,2', lvl: 'Niv. 160' },
  { n: 6, name: 'Maître', display: '[-18, 2]', copy: '/zaap -16,1\n/travel -18,2', lvl: 'Niv. 200' },
] as const;

const XP_MILESTONES = [
  {
    gens: 'G1 – G4',
    level: 'Niv. 35',
    xp: '~20k XP',
    baseRate: '40,5 %',
    optiRate: '60,5 %',
    note: 'Gratuit en activant la jauge XP en parallèle de tes stats.',
    costLevel: 1,
    accent: 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10',
  },
  {
    gens: 'G4 – G7',
    level: 'Niv. 50',
    xp: '~42k XP',
    baseRate: '45 %',
    optiRate: '65 %',
    note: 'Le meilleur équilibre quotidien sans sacrifier de carburant.',
    costLevel: 2,
    accent: 'text-sky-300 border-sky-400/30 bg-sky-500/10',
  },
  {
    gens: 'G6 – G8',
    level: 'Niv. 67',
    xp: '~77k XP',
    baseRate: '50,1 %',
    optiRate: '70,1 %',
    note: 'Passe la barre du 50/50 et tient encore dans 1 jauge T1 (Extrait).',
    costLevel: 3,
    accent: 'text-[#f5b82e] border-[#f5b82e]/35 bg-[#f5b82e]/10',
  },
  {
    gens: 'G8 – G10',
    level: 'Niv. 100',
    xp: '173k XP',
    baseRate: '60 %',
    optiRate: '80 %',
    note: 'Plafond rentable sur la fin d’arbre avant que l’XP n’explose.',
    costLevel: 4,
    accent: 'text-amber-300 border-amber-400/30 bg-amber-500/10',
  },
  {
    gens: 'Rush final',
    level: 'Niv. 167',
    xp: '~555k XP',
    baseRate: '80,1 %',
    optiRate: '100 %',
    note: 'Sécurise 100 % avec Optimakina, réservé aux couples critiques.',
    costLevel: 5,
    accent: 'text-rose-300 border-rose-400/30 bg-rose-500/10',
  },
] as const;

const CAPTURE_FAQ = [
  {
    question: 'Dois-je faire le donjon Koulosse pour obtenir le sort de capture ?',
    badge: 'Non, c’est terminé !',
    answer:
      'Depuis la refonte 3.7, le sort Apprivoisement de monture s’ajoute automatiquement à ta barre de sorts dès que tu équipes un filet en consommable de combat.',
  },
  {
    question: 'Dois-je retirer ma monture équipée avant d’entrer en combat ?',
    badge: 'Non, garde-la',
    answer:
      'Tu peux tout à fait capturer en restant sur ta monture actuelle. La monture capturée rejoint directement ton inventaire sans te gêner.',
  },
  {
    question: 'Peut-on capturer à plusieurs dans le même combat ?',
    badge: 'Oui, 1 cible / joueur',
    answer:
      'Chaque joueur peut lancer son filet dans le même combat, à condition de ne pas viser exactement la même monture sauvage.',
  },
  {
    question: 'Un filet Multiplicateur (×2) donne-t-il deux clones du même sexe ?',
    badge: 'Non, tirage séparé',
    answer:
      'Chaque monture dupliquée tire son sexe indépendamment : tu peux donc tomber directement sur un couple mâle + femelle en un seul combat.',
  },
] as const;

interface BreedingStepItem {
  id: 'capture' | 'enclos' | 'mating' | 'cloning';
  step: string;
  title: string;
  statusBadge: string;
  statusClass: string;
  action: string;
  targetTab: ActiveTab;
  openCapturesSubTab?: boolean;
  tabLabel: string;
  ctaLabel?: string;
  ingameHint: string;
}

const BREEDING_LOOP_STEPS: readonly BreedingStepItem[] = [
  {
    id: 'capture',
    step: '1',
    title: 'Capturer G1',
    statusBadge: 'Non féconde',
    statusClass: 'border-sky-400/30 bg-[#1a1d24] text-sky-300',
    action: 'Ramène les sauvages G1 qui te manquent pour amorcer tes premiers couples.',
    targetTab: 'stable',
    openCapturesSubTab: true,
    tabLabel: '1 Étable · Captures G1',
    ctaLabel: '1 Étable (Captures G1)',
    ingameHint:
      'Dès ton retour de capture, déclare tes G1 dans 1 Étable → Captures G1 : l’outil te dira exactement lesquelles monter en priorité.',
  },
  {
    id: 'enclos',
    step: '2',
    title: 'Monter en enclos',
    statusBadge: 'Non féconde',
    statusClass: 'border-sky-400/30 bg-[#1a1d24] text-sky-300',
    action: 'Remplis Endu, Matu et Amour par lots de 10 jusqu’à passer Féconde.',
    targetTab: 'enclosure',
    tabLabel: '2 Enclos',
    ingameHint:
      'En jeu, active le filtre « Non féconde » : ne dépense du carburant que sur les montures réellement utiles au plan.',
  },
  {
    id: 'mating',
    step: '3',
    title: 'Accoupler',
    statusBadge: 'Féconde',
    statusClass: 'border-emerald-400/30 bg-[#1a1d24] text-emerald-300',
    action: 'Croise tes paires prioritaires : le bébé naît et les deux parents deviennent Stériles.',
    targetTab: 'mating',
    tabLabel: '3 Accoupler',
    ingameHint:
      'En jeu, passe sur le filtre « Féconde » puis clique sur +1 ♂, +1 ♀ ou +1 Échec après chaque naissance.',
  },
  {
    id: 'cloning',
    step: '4',
    title: 'Extraire & Cloner',
    statusBadge: 'Stérile',
    statusClass: 'border-rose-400/30 bg-[#1a1d24] text-rose-300',
    action: 'Transforme les inutiles en carburant, puis fusionne les autres 2 → 1.',
    targetTab: 'cloning',
    tabLabel: '4 Cloner',
    ingameHint:
      'Filtre « Stérile » en jeu : purge d’abord la section « À détruire » pour fabriquer ton carburant, puis clone les paires restantes.',
  },
];

export const GuideView: React.FC<GuideViewProps> = ({ initialTab }) => {
  const {
    state,
    guideLaunchNonce,
    setActiveTab: setAppTab,
    openStableCaptures,
    startToolTour,
    launchBeginnerChecklist,
  } = useBreedingStore();

  const [activeTab, setActiveTab] = useState<GuideTab>(() => {
    if (initialTab) return initialTab;
    return readLastGuideTab() ?? 'debuter';
  });

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [selectedLoopId, setSelectedLoopId] =
    useState<BreedingStepItem['id']>('enclos');

  const prevGuideNonceRef = useRef(guideLaunchNonce);
  useEffect(() => {
    if (guideLaunchNonce !== prevGuideNonceRef.current) {
      prevGuideNonceRef.current = guideLaunchNonce;
      setActiveTab('debuter');
      saveLastGuideTab('debuter');
    }
  }, [guideLaunchNonce]);

  const handleSelectTab = (tab: GuideTab) => {
    setActiveTab(tab);
    saveLastGuideTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectedLoopStep =
    BREEDING_LOOP_STEPS.find((s) => s.id === selectedLoopId) ?? BREEDING_LOOP_STEPS[1];

  const tabs: {
    id: GuideTab;
    step: string;
    label: string;
    subtitle: string;
  }[] = [
    {
      id: 'debuter',
      step: '01',
      label: 'Débuter & Capture',
      subtitle: 'Familles, filets et métier',
    },
    {
      id: 'enclos',
      step: '02',
      label: 'Enclos & Sérénité',
      subtitle: 'Jauges, stats et carburants',
    },
    {
      id: 'reproduction',
      step: '03',
      label: 'Reproduction & Clonage',
      subtitle: 'Boucle, Makinas et taux',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* En-tête épuré + navigation 3 chapitres */}
      <section
        className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5"
        aria-label="Navigation du guide"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-bold text-[#f4f4f5]">
              Le Guide Interactif de l&apos;Élevage 3.7
            </h1>
            <p className="text-xs text-[#a1a1aa]">
              Teste chaque mécanique en direct avant de toucher à tes vraies montures en jeu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startToolTour}
              className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
            >
              <span>Tour de l&apos;outil (démo)</span>
            </button>

            <button
              type="button"
              onClick={launchBeginnerChecklist}
              className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
            >
              <span>Checklist 1re boucle</span>
            </button>
          </div>
        </div>

        <div className="border-t border-white/10 pt-3">
          <div
            role="tablist"
            aria-label="Chapitres du guide"
            className="grid w-full grid-cols-1 gap-1.5 rounded-lg border border-white/10 bg-[#0c0d10] p-1 sm:inline-grid sm:w-auto sm:grid-cols-3"
          >
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`guide-tab-${tab.id}`}
                  aria-selected={isSelected}
                  aria-controls={`guide-panel-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`flex items-center gap-2.5 rounded-md border px-3.5 py-2 text-left transition ${
                    isSelected
                      ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                      : 'border-transparent text-[#a1a1aa] hover:bg-[#13151a] hover:text-[#f4f4f5]'
                  }`}
                >
                  <span
                    className={`font-mono text-[0.6875rem] font-bold ${
                      isSelected ? 'text-zinc-100' : 'text-zinc-500'
                    }`}
                  >
                    {tab.step}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold whitespace-nowrap">
                      <span>{tab.label}</span>
                    </div>
                    <p className="hidden truncate text-[0.6875rem] text-[#a1a1aa] sm:block">
                      {tab.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          CHAPITRE 01 — DÉBUTER & CAPTURE
          ===================================================================== */}
      {activeTab === 'debuter' && (
        <div
          key="debuter"
          role="tabpanel"
          id="guide-panel-debuter"
          aria-labelledby="guide-tab-debuter"
          className="animate-panel-enter space-y-6"
        >
          {/* BLOC A — Les 3 familles + Métier Éleveur */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="flex flex-col justify-between space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5">
              <div className="space-y-3">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#f4f4f5]">
                    Les 3 familles de montures
                  </h2>
                  <p className="text-xs leading-relaxed text-[#a1a1aa]">
                    Toutes suivent exactement les mêmes mécaniques d&apos;enclos — seule leur
                    statistique de base et le nombre de couleurs changent.
                  </p>
                </div>

                <div className="space-y-2">
                  {SPECIES_LIST.map((spId) => {
                    const m = SPECIES_REGISTRY[spId];
                    return (
                      <div
                        key={spId}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#13151a] p-0.5">
                            <DofusAssetIcon
                              src={SPECIES_MOUNT_ASSETS[spId]}
                              alt={m.labelPlural}
                              size={36}
                              className="h-9 w-9"
                            />
                          </div>
                          <div>
                            <span className="block font-bold text-[#f4f4f5]">{m.labelPlural}</span>
                            <span className="text-[0.6875rem] text-[#a1a1aa]">
                              {m.nodes.length} couleurs (G1 → G10)
                            </span>
                          </div>
                        </div>
                        <span className="rounded border border-white/10 bg-[#13151a] px-2 py-0.5 font-mono text-[0.6875rem] font-semibold text-zinc-200 tabular-nums">
                          {m.baseBonus}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c0d10] px-3 py-2 text-xs text-zinc-300">
                Toute monture monte du <strong className="text-[#f4f4f5]">niv. 1 à 200</strong> et
                peut être équipée dès le niveau 60 (compte abonné).
              </div>
            </section>

            {/* Droite : Métier Éleveur */}
            <section className="flex flex-col justify-between space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5">
              <div className="space-y-3">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
                    <DofusAssetIcon
                      src="/assets/dofus/job-eleveur.png"
                      alt=""
                      size={20}
                      className="h-5 w-5"
                    />
                    <span>Ton métier Éleveur monte tout seul</span>
                  </h2>
                  <p className="text-xs leading-relaxed text-[#a1a1aa]">
                    Ne vide surtout pas tes kamas dans du craft en boucle : en 3.7, le simple fait de
                    capturer et de faire naître des montures fait grimper ton métier naturellement.
                  </p>
                </div>

                <ol className="space-y-2 rounded-lg border border-white/10 bg-[#0c0d10] p-3 text-xs text-zinc-300 tabular-nums">
                  <li className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#1a1d24] font-mono text-[0.625rem] font-bold text-[#f5b82e]">
                      1
                    </span>
                    <span>
                      <strong className="text-[#f4f4f5]">Captures sauvages :</strong>{' '}
                      <span className="font-mono text-zinc-200">30 XP</span> à chaque monture
                      attrapée.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#1a1d24] font-mono text-[0.625rem] font-bold text-[#f5b82e]">
                      2
                    </span>
                    <span>
                      <strong className="text-[#f4f4f5]">Naissances :</strong> le vrai moteur d&apos;XP,
                      de plus en plus généreux en montant vers la G10.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#1a1d24] font-mono text-[0.625rem] font-bold text-[#f5b82e]">
                      3
                    </span>
                    <span>
                      <strong className="text-[#f4f4f5]">Craft utile uniquement :</strong> filets,
                      carburants d&apos;enclos et Makinas (consommables d&apos;accouplement, voir Ch. 03)
                      que tu vas vraiment consommer.
                    </span>
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[0.6875rem] font-semibold text-[#a1a1aa]">
                  Ateliers des éleveurs (copie /zaap + /travel)
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {BREEDER_WORKSHOPS.map((w) => (
                    <div
                      key={w.city}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-semibold text-zinc-200">{w.city}</span>
                      <CaptureTravelCommand travel={{ display: w.display, copy: w.copy }} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* BLOC B — Mini-arène animée de capture */}
          <CapturePlayground />

          {/* Rappel prérequis filets */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/8 px-4 py-3 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="font-bold">À savoir avant d&apos;acheter un gros filet :</strong>{' '}
              dès le niveau 100, les filets demandent à la fois le niveau de personnage{' '}
              <strong>et</strong> le niveau de métier Éleveur correspondant (100, 150 ou 200).
            </p>
          </div>

          {/* BLOC C — Où trouver les sauvages G1 */}
          <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#f4f4f5]">
                Où capturer tes premières G1 ?
              </h2>
              <span className="text-xs text-[#a1a1aa]">Clic pour copier /zaap + /travel</span>
            </div>

            <div className="space-y-2">
              {SPECIES_LIST.map((spId) => {
                const m = SPECIES_REGISTRY[spId];
                const zoneLabel =
                  spId === 'dragodinde' ? 'Territoire sauvage' : m.captureZone;
                return (
                  <div
                    key={spId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs sm:flex-nowrap"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <DofusAssetIcon
                        src={SPECIES_MOUNT_ASSETS[spId]}
                        alt={m.labelPlural}
                        size={22}
                        className="h-5 w-5 shrink-0"
                      />
                      <span className="w-24 shrink-0 font-bold text-[#f4f4f5]">
                        {m.labelPlural}
                      </span>
                      <span className="truncate text-[#a1a1aa]">{zoneLabel}</span>
                    </div>
                    <div className="shrink-0">
                      <CaptureTravelCommand travel={m.captureTravel} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* BLOC D — Questions de débutant (accordéon) */}
          <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[#f4f4f5]">
              Les 4 questions que tout le monde se pose en 3.7
            </h2>
            <div className="space-y-2">
              {CAPTURE_FAQ.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={faq.question}
                    className="overflow-hidden rounded-lg border border-white/10 bg-[#0c0d10]"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition hover:bg-[#1a1d24]/60"
                    >
                      <span className="font-semibold text-[#f4f4f5]">{faq.question}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] text-emerald-300 sm:inline">
                          {faq.badge}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-zinc-400 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                    {isOpen && (
                      <div className="border-t border-white/10 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-300">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => handleSelectTab('enclos')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#f5b82e] px-4 py-2 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
            >
              <span>Chapitre 02 : Enclos &amp; Sérénité</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          CHAPITRE 02 — ENCLOS & SÉRÉNITÉ
          ===================================================================== */}
      {activeTab === 'enclos' && (
        <div
          key="enclos"
          role="tabpanel"
          id="guide-panel-enclos"
          aria-labelledby="guide-tab-enclos"
          className="animate-panel-enter space-y-6"
        >
          {/* Règles clés 3.7 */}
          <section
            aria-label="Règles des enclos 3.7"
            className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-zinc-300">
                <strong className="text-[#f4f4f5]">Fini la chasse aux enclos privés :</strong> tout
                se passe désormais dans tes <strong className="text-[#f4f4f5]">6 enclos personnels</strong>{' '}
                au Village des Éleveurs (+1 enclos tous les 40 niveaux de métier, 10 montures par
                enclos, 500 en étable, métier lié au compte).
              </p>
              <CaptureTravelCommand
                travel={{ display: '[-16, 1]', copy: '/zaap -16,1' }}
              />
            </div>

            <div className="inline-flex flex-wrap items-center gap-2 rounded-md border border-emerald-400/25 bg-emerald-500/8 px-3 py-1.5 text-emerald-100">
              <kbd className="rounded border border-white/20 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-[#f4f4f5]">
                D
              </kbd>
              <span>
                <strong>Astuce gain de temps :</strong> appuie sur <strong>D</strong> n&apos;importe
                où en jeu pour remettre du carburant dans tes enclos à distance !
              </span>
            </div>
          </section>

          {/* Enclos fidèle au jeu + 3 missions + Fiche monture + Escalier de sérénité */}
          <EnclosSandbox />

          {/* Cuve interactive de carburants 0 -> 200k */}
          <FuelTankLab />

          {/* Paliers XP redesignés (cartes visuelles) */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#f4f4f5]">
                Jusqu&apos;à quel niveau monter ses parents ?
              </h2>
              <p className="text-xs text-[#a1a1aa]">
                Monter tes parents augmente les chances d&apos;obtenir la génération supérieure, mais
                l&apos;XP demandée grimpe vite. Voici les 5 paliers rentables (taux sans / avec
                Optimakina +20 %) :
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {XP_MILESTONES.map((m) => (
                <div
                  key={m.level}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#0c0d10] p-3.5 text-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[0.625rem] font-bold ${m.accent}`}
                      >
                        {m.gens}
                      </span>
                      <span className="font-mono text-[0.6875rem] text-[#a1a1aa] tabular-nums">
                        {m.xp}
                      </span>
                    </div>

                    <div className="font-mono text-lg font-extrabold text-[#f4f4f5] tabular-nums">
                      {m.level}
                    </div>

                    {/* Jauge visuelle de coût XP */}
                    <div className="flex gap-1" aria-label={`Coût XP ${m.costLevel} sur 5`}>
                      {[1, 2, 3, 4, 5].map((dot) => (
                        <span
                          key={dot}
                          className={`h-1 flex-1 rounded-full ${
                            dot <= m.costLevel
                              ? m.costLevel >= 5
                                ? 'bg-rose-400'
                                : m.costLevel >= 3
                                ? 'bg-[#f5b82e]'
                                : 'bg-emerald-400'
                              : 'bg-white/10'
                          }`}
                        />
                      ))}
                    </div>

                    <p className="text-[0.6875rem] leading-relaxed text-zinc-300">{m.note}</p>
                  </div>

                  <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-2 font-mono text-[0.6875rem] tabular-nums">
                    <span className="text-zinc-400" title="Taux de base sans Optimakina">
                      {m.baseRate}
                    </span>
                    <span
                      className="font-bold text-sky-300"
                      title="Taux avec Optimakina (+20 %)"
                    >
                      {m.optiRate} (+Opti)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Positions des 6 enclos (copie /zaap + /travel) */}
          <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#f4f4f5]">
                Tes 6 enclos au Village des Éleveurs
              </h2>
              <span className="text-xs text-[#a1a1aa]">Clic pour copier /zaap + /travel</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ENCLOS_POSITIONS.map((e) => (
                <div
                  key={e.n}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3 py-2 text-xs tabular-nums"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded border border-white/10 bg-[#13151a] font-mono text-[0.6875rem] font-bold text-[#f4f4f5]">
                      {e.n}
                    </span>
                    <div>
                      <span className="font-semibold text-zinc-200">{e.name}</span>
                      <span className="ml-1.5 font-mono text-[0.6875rem] text-[#a1a1aa]">
                        {e.lvl}
                      </span>
                    </div>
                  </div>
                  <CaptureTravelCommand travel={{ display: e.display, copy: e.copy }} />
                </div>
              ))}
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => handleSelectTab('reproduction')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#f5b82e] px-4 py-2 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
            >
              <span>Chapitre 03 : Reproduction &amp; Clonage</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          CHAPITRE 03 — REPRODUCTION & CLONAGE
          ===================================================================== */}
      {activeTab === 'reproduction' && (
        <div
          key="reproduction"
          role="tabpanel"
          id="guide-panel-reproduction"
          aria-labelledby="guide-tab-reproduction"
          className="animate-panel-enter space-y-6"
        >
          {/* SECTION A — La routine en 4 étapes */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#f4f4f5]">
                La routine complète en 4 étapes
              </h2>
              <p className="text-xs sm:text-[0.8125rem] text-[#a1a1aa]">
                Une fois compris, tout l&apos;élevage 3.7 tourne autour de cette boucle calquée sur
                les filtres de ton étable. Clique sur une carte pour voir le réflexe associé :
              </p>
            </div>

            <div className="grid grid-cols-1 items-stretch gap-2.5 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
              {BREEDING_LOOP_STEPS.map((item, idx) => {
                const selected = selectedLoopId === item.id;
                return (
                  <React.Fragment key={item.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedLoopId(item.id)}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-left transition ${
                        selected
                          ? 'border-white/[0.28] bg-[#27272a]'
                          : 'border-white/10 bg-[#0c0d10] hover:border-white/25 hover:bg-[#1a1d24]/50'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#f4f4f5]">
                          <span className="flex h-5 w-5 items-center justify-center rounded border border-white/10 bg-[#13151a] font-mono text-[0.6875rem] font-bold text-[#f5b82e]">
                            {item.step}
                          </span>
                          <span>{item.title}</span>
                        </div>
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${item.statusClass}`}
                        >
                          {item.statusBadge}
                        </span>
                        <p className="text-xs leading-relaxed text-zinc-300">{item.action}</p>
                      </div>
                      <span className="font-mono text-[0.6875rem] font-semibold text-[#a1a1aa]">
                        Onglet {item.tabLabel}
                      </span>
                    </button>

                    {idx < BREEDING_LOOP_STEPS.length - 1 && (
                      <div aria-hidden="true" className="hidden items-center justify-center md:flex">
                        <ArrowRight className="h-4 w-4 text-zinc-500" />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <div
              key={selectedLoopStep.id}
              className="animate-panel-enter flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs"
            >
              <p className="text-zinc-200">{selectedLoopStep.ingameHint}</p>
              <button
                type="button"
                onClick={() => {
                  if (selectedLoopStep.openCapturesSubTab) {
                    openStableCaptures();
                  } else {
                    setAppTab(selectedLoopStep.targetTab);
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
              >
                <span>Aller à {selectedLoopStep.ctaLabel ?? selectedLoopStep.tabLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#f5b82e]" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* SECTION B — Labo interactif de clonage 2 -> 1 */}
          <CloningSimulator species={state.activeSpecies} />

          {/* Encart Extraction */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/25 bg-[#13151a] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-rose-400/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-rose-300">
                À détruire / Extraire
              </span>
              <span className="text-zinc-200">
                Tes stériles inutiles (branche terminée ou G10) s&apos;extraient en{' '}
                <strong className="text-[#f4f4f5]">Neurones, Ambres ou Cornes</strong> pour crafter
                tes carburants d&apos;enclos.
              </span>
            </div>
            <span className="font-semibold text-emerald-300">
              Purge toujours « À détruire » avant de cloner !
            </span>
          </div>

          {/* SECTION C — Calculateur visuel de probabilités + Fiches Makinas */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[#f4f4f5]">
              Accouplement, probabilités &amp; Makinas
            </h2>

            <MatingChanceLab
              initialLevel={state.settings[state.activeSpecies]?.parentLevel ?? 100}
              initialAlmanax={state.almanaxBonusActive}
            />

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs">
                <div className="font-bold text-[#f4f4f5]">
                  Couples prioritaires
                </div>
                <p className="mt-1.5 leading-relaxed text-zinc-300">
                  Un couple mis en avant valide directement un succès G2–G10 manquant ou produit un
                  parent indispensable pour la génération suivante.
                </p>
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-1">
                  <DofusAssetIcon
                    src="/assets/dofus/optimakina.png"
                    alt="Optimakina"
                    size={28}
                    className="h-7 w-7"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#f4f4f5]">Optimakina (+20 %)</div>
                  <p className="mt-1 leading-relaxed text-zinc-300">
                    Indispensable dès G7+ pour éviter les séries d&apos;échecs. Donne aussi accès
                    aux <strong className="text-[#f4f4f5]">capacités spéciales</strong>.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-1">
                  <DofusAssetIcon
                    src="/assets/dofus/animakina.png"
                    alt="Animakina"
                    size={28}
                    className="h-7 w-7"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1 font-bold text-[#f4f4f5]">
                    <span>Animakina (</span>
                    <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                    <span>/</span>
                    <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                    <span>)</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-zinc-300">
                    Force le sexe sur une paire bloquée (inutile en G10) et ouvre l&apos;accès aux
                    capacités spéciales liées aux Makinas.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION D — Récompenses & Raccourcis clavier */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                <DofusAssetIcon
                  src="/assets/dofus/ui-succes.png"
                  alt=""
                  size={18}
                  className="h-4.5 w-4.5"
                />
                <span>Ce que tu gagnes au bout du chemin</span>
              </h2>
              <ul className="space-y-2.5 text-xs leading-relaxed text-zinc-300 tabular-nums">
                <li className="flex items-start gap-2.5">
                  <DofusAssetIcon
                    src="/assets/dofus/ui-succes.png"
                    alt=""
                    size={16}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    <strong className="text-[#f4f4f5]">Succès :</strong> jusqu&apos;à{' '}
                    <strong className="font-mono text-[#f4f4f5]">1 211 points</strong> sur les
                    naissances G1–G10.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <DofusAssetIcon
                    src="/assets/dofus/carburant-extrait.png"
                    alt="Carburant d'enclos"
                    size={16}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    <strong className="text-[#f4f4f5]">Autonomie carburant :</strong> tes montures
                    stériles financent tes propres Extraits, Philtres, Potions et Élixirs.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <DofusAssetIcon
                    src="/assets/dofus/geneton.png"
                    alt="Généton"
                    size={24}
                    className="h-6 w-6"
                  />
                  <span>
                    <strong className="text-[#f4f4f5]">Génétons :</strong> monnaie dédiée à
                    l&apos;élevage pour débloquer les récompenses exclusives.
                  </span>
                </li>
              </ul>
            </section>

            <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
              <h2 className="text-sm font-bold text-[#f4f4f5]">
                Raccourcis clavier de l&apos;outil
              </h2>
              <ul className="space-y-2 text-xs leading-relaxed text-zinc-300">
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-sky-300">
                    1
                  </code>{' '}
                  <span className="inline-flex items-center gap-1 align-middle">
                    <span>Cible</span>
                    <SexIcon sex="M" className="h-3 w-3 text-sky-300" />
                  </span>{' '}
                  ·{' '}
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-pink-300">
                    2
                  </code>{' '}
                  <span className="inline-flex items-center gap-1 align-middle">
                    <span>Cible</span>
                    <SexIcon sex="F" className="h-3 w-3 text-pink-300" />
                  </span>{' '}
                  ·{' '}
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    3
                  </code>{' '}
                  Échec (dans <em>Accoupler</em>, sur la ligne active).
                </li>
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    ↑
                  </code>{' '}
                  /{' '}
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    ↓
                  </code>{' '}
                  : passe d&apos;un couple prêt au suivant dans <em>Accoupler</em>.
                </li>
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    Ctrl+Z
                  </code>{' '}
                  : annule ta dernière saisie (jusqu&apos;à 35 retours en arrière).
                </li>
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    Échap
                  </code>{' '}
                  : referme rapidement les modales et confirmations.
                </li>
              </ul>
            </section>
          </div>

          <section
            aria-label="Passer à la pratique"
            className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[#f4f4f5]">
                Prêt à passer à la pratique ?
              </h2>
              <p className="text-xs text-[#a1a1aa]">
                Découvre l&apos;interface en 1 minute sur une étable démo ou lance ta checklist pas-à-pas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={launchBeginnerChecklist}
                className="inline-flex items-center rounded-lg border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
              >
                <span>Démarrer ma 1re boucle en jeu</span>
              </button>
              <button
                type="button"
                onClick={startToolTour}
                className="inline-flex items-center gap-2 rounded-lg bg-[#f5b82e] px-4 py-2 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
              >
                <span>Visite guidée de l&apos;outil (démo)</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};