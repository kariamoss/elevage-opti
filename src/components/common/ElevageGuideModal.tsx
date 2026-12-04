import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Fence,
  Gauge,
  HeartHandshake,
  Keyboard,
  Recycle,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { TIERS } from '../../engine/enclosTimers';
import { useDialogFocus } from '../../hooks/useDialogFocus';

export type GuideTab = 'elevage' | 'enclos';

interface ElevageGuideModalProps {
  open: boolean;
  initialTab?: GuideTab;
  onClose: () => void;
  onReplayTutorial?: () => void;
}

const TIER_DRAIN_ROWS = [
  { tierIdx: 0, rate: '10 / 10s', duration: '22h 13m 20s', range: '0 → 80k' },
  { tierIdx: 1, rate: '20 / 10s', duration: '8h 20m', range: '80k → 140k' },
  { tierIdx: 2, rate: '30 / 10s', duration: '3h 42m 13s', range: '140k → 180k' },
  { tierIdx: 3, rate: '40 / 10s', duration: '1h 23m 20s', range: '180k → 200k' },
] as const;

export const ElevageGuideModal: React.FC<ElevageGuideModalProps> = ({
  open,
  initialTab = 'elevage',
  onClose,
  onReplayTutorial,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<GuideTab>(initialTab);
  useDialogFocus(open, panelRef, onClose);

  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [open, initialTab]);

  if (!open) return null;

  const tabs: { id: GuideTab; label: string; icon: React.ReactNode }[] = [
    { id: 'elevage', label: 'Élevage', icon: <HeartHandshake className="h-3.5 w-3.5" /> },
    { id: 'enclos', label: 'Enclos & Timers', icon: <Clock className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="elevage-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-white/15 bg-[#13151a] p-4 sm:p-5 text-[#f4f4f5] shadow-2xl focus:outline-none"
      >
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-zinc-400" />
            <h2 id="elevage-guide-title" className="text-sm font-bold text-[#f4f4f5]">
              Guide &amp; Aide-mémoire
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Sections du guide"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0c0d10] p-0.5 text-xs"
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
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 transition ${
                      isSelected
                        ? 'border-white/[0.28] bg-[#27272a] font-semibold text-[#f4f4f5]'
                        : 'border-transparent font-medium text-[#a1a1aa] hover:bg-[#1a1d24] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le guide"
              className="rounded-md border border-white/10 bg-[#1a1d24] p-1.5 text-zinc-400 transition hover:border-white/25 hover:text-[#f4f4f5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="mt-3 flex-1 overflow-y-auto pr-1">
          {activeTab === 'elevage' ? (
            <div
              role="tabpanel"
              id="guide-panel-elevage"
              aria-labelledby="guide-tab-elevage"
              className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2"
            >
              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Repeat className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Cycle d&apos;élevage (Phases 1–4)</span>
                </h3>
                <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed text-zinc-300">
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Étable :</strong> importe ton
                    inventaire (via screenshots ou saisie G1) par statut (<em>Fécondes</em>,{' '}
                    <em>Non fécondes</em>, <em>Stériles</em>).
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Accoupler :</strong> valide
                    chaque naissance issue d&apos;un couple prêt. Les parents passent automatiquement
                    en <em>Stériles</em>.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Cloner :</strong> purge
                    d&apos;abord les stériles inutiles (colonne rouge), puis clone les paires gardées
                    (colonne verte) en <em>Non fécondes</em>.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Enclos :</strong> monte les{' '}
                    <em>Non fécondes</em> prioritaires en <em>Fécondes</em> et ajoute tes captures
                    sauvages G1.
                  </li>
                </ol>
              </section>

              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Sparkles className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Statuts &amp; Makinas</span>
                </h3>
                <ul className="space-y-1.5 leading-relaxed text-zinc-300">
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Succès manquant :</strong> la
                    naissance attendue valide directement un succès G2–G10 encore manquant.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Pivot aval :</strong> ce succès
                    est déjà validé, mais l&apos;enfant sert de parent indispensable pour débloquer
                    une génération supérieure.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Optimakina (+20%) :</strong>{' '}
                    conseillée à partir du palier configuré dans <em>Réglages</em> pour sécuriser
                    les générations élevées.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">
                      Animakina (<span className="text-sky-300">♂</span> /{' '}
                      <span className="text-pink-300">♀</span>) :
                    </strong>{' '}
                    suggérée uniquement en cas de blocage de sexe sur une lignée rare (jamais en
                    G10).
                  </li>
                </ul>
              </section>

              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Recycle className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Clonage des stériles</span>
                </h3>
                <p className="leading-relaxed text-zinc-300">
                  Le clonage fusionne 2 montures{' '}
                  <strong className="font-semibold text-[#f4f4f5]">
                    Stériles de même génération
                  </strong>{' '}
                  en 1 <em>Non féconde</em> qui conserve couleur, sexe et généalogie à 50/50. Purge
                  toujours toute la colonne rouge (<em>À détruire / extraire</em>) en jeu avant de
                  cloner les paires utiles.
                </p>
              </section>

              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Keyboard className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Raccourcis clavier</span>
                </h3>
                <ul className="space-y-1.5 leading-relaxed text-zinc-300">
                  <li>
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-sky-300">
                      1
                    </code>{' '}
                    Cible ♂ ·{' '}
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-pink-300">
                      2
                    </code>{' '}
                    Cible ♀ ·{' '}
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                      3
                    </code>{' '}
                    Échec (dans <em>Accoupler</em>, sur la ligne ciblée).
                  </li>
                  <li>
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                      ↑
                    </code>{' '}
                    /{' '}
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                      ↓
                    </code>{' '}
                    : déplace la cible clavier entre les couples prêts dans <em>Accoupler</em>.
                  </li>
                  <li>
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                      Ctrl+Z
                    </code>{' '}
                    : annule la dernière action (35 niveaux) dans l&apos;espace actif.
                  </li>
                  <li>
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                      Échap
                    </code>{' '}
                    : referme les tiroirs, modales et confirmations armées.
                  </li>
                </ul>
              </section>
            </div>
          ) : (
            <div
              role="tabpanel"
              id="guide-panel-enclos"
              aria-labelledby="guide-tab-enclos"
              className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2"
            >
              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Gauge className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Paliers &amp; vidange (200k max)</span>
                </h3>
                <ul className="space-y-1.5 text-zinc-300 tabular-nums">
                  {TIER_DRAIN_ROWS.map((row) => {
                    const tier = TIERS[row.tierIdx];
                    return (
                      <li key={tier.code} className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: tier.color }}
                            aria-hidden="true"
                          />
                          <strong className="font-semibold text-[#f4f4f5]">
                            {tier.code} {tier.name}
                          </strong>{' '}
                          <span className="text-[#a1a1aa]">({row.range})</span>
                        </span>
                        <span className="font-mono text-zinc-200">
                          {row.rate} · {row.duration}
                        </span>
                      </li>
                    );
                  })}
                  <li className="border-t border-white/10 pt-2 leading-relaxed text-zinc-300">
                    <strong className="font-semibold text-[#f4f4f5]">
                      Règle 2/2 &amp; Conso fixe :
                    </strong>{' '}
                    2 machines actives max par enclos (Sér. −/+ mutuellement exclusives).
                    Consommation identique pour 1 à 10 montures (
                    <span className="font-mono font-semibold text-[#f4f4f5]">35h 38m 53s</span> au
                    total).
                  </li>
                </ul>
              </section>

              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <SlidersHorizontal className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Plages de Sérénité (-5 000 à +5 000)</span>
                </h3>
                <div className="flex h-5 overflow-hidden rounded border border-white/10 text-[0.6875rem] font-semibold text-[#f4f4f5]">
                  <div className="flex w-[30%] items-center justify-center border-r border-[#0c0d10] bg-amber-400/15">
                    Endu
                  </div>
                  <div className="flex w-[20%] items-center justify-center border-r border-[#0c0d10] bg-sky-400/20">
                    E+M
                  </div>
                  <div className="flex w-[20%] items-center justify-center border-r border-[#0c0d10] bg-rose-400/20">
                    A+M
                  </div>
                  <div className="flex w-[30%] items-center justify-center bg-rose-500/15">
                    Amour
                  </div>
                </div>
                <ul className="space-y-1.5 leading-relaxed text-zinc-300 tabular-nums">
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Endurance :</strong> −5 000 à
                    −1
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Maturité :</strong> −2 000 à
                    +2 000
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Amour :</strong> 0 à +5 000
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Double-montée :</strong> visez{' '}
                    <span className="font-mono font-semibold text-[#f4f4f5]">−2 000</span> pour Endu
                    + Matu ensemble, puis{' '}
                    <span className="font-mono font-semibold text-[#f4f4f5]">0</span> pour Amour +
                    Matu.
                  </li>
                </ul>
              </section>

              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <TrendingUp className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Paliers XP conseillés</span>
                </h3>
                <ul className="space-y-1.5 leading-relaxed text-zinc-300 tabular-nums">
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">
                      Gén. 1–4 → Nv. 35 (~20k XP) :
                    </strong>{' '}
                    gratuit en parallèle d&apos;Amour ou Endurance.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">
                      Gén. 4–7 → Nv. 50 (~42k XP) :
                    </strong>{' '}
                    meilleur compromis quotidien (45 % / 65 % Opti).
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">
                      Gén. 6–8 → Nv. 67 (~77k XP) :
                    </strong>{' '}
                    cap 50/50 (70,1 % Opti), tient dans 1 jauge T1.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">
                      Gén. 8–10 → Nv. 100 (172 668 XP) :
                    </strong>{' '}
                    plafond rentable (60 % / 80 % Opti).
                  </li>
                  <li>
                    <strong className="font-semibold text-[#f4f4f5]">Nv. 167 (~555k XP) :</strong>{' '}
                    100 % avec Optimakina, très coûteux.
                  </li>
                </ul>
              </section>

              <section className="space-y-2.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Fence className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>Enclos &amp; raccourcis (1–6)</span>
                </h3>
                <table className="w-full border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 text-[#a1a1aa]">
                      <th className="py-1 text-left font-medium">#</th>
                      <th className="py-1 text-left font-medium">Enclos</th>
                      <th className="py-1 text-left font-medium">Position</th>
                      <th className="py-1 text-right font-medium">Métier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                    {[
                      [1, 'Débutant', '[-18, 0]', 'Niv. 1'],
                      [2, 'Novice', '[-19, 0]', 'Niv. 40'],
                      [3, 'Apprenti', '[-20, 0]', 'Niv. 80'],
                      [4, 'Initié', '[-20, 2]', 'Niv. 120'],
                      [5, 'Vétéran', '[-19, 2]', 'Niv. 160'],
                      [6, 'Maître', '[-18, 2]', 'Niv. 200'],
                    ].map(([n, name, pos, lvl]) => (
                      <tr key={n}>
                        <td className="py-1 font-mono font-bold text-[#f4f4f5]">{n}</td>
                        <td className="py-1 font-semibold">{name}</td>
                        <td className="py-1 font-mono text-[#a1a1aa]">{pos}</td>
                        <td className="py-1 text-right font-mono text-zinc-300">{lvl}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <div className="flex items-center gap-3">
            <span className="text-[0.6875rem] text-zinc-500">Raccourci : Échap pour fermer</span>
            {onReplayTutorial && (
              <button
                type="button"
                onClick={onReplayTutorial}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a] hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#f5b82e]" aria-hidden="true" />
                <span>Rejouer le tutoriel</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[#f5b82e] px-3.5 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
