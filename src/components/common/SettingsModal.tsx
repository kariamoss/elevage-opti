import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Sparkles,
  Sliders,
  ShieldAlert,
  Download,
  Upload,
  HardDrive,
  AlertTriangle,
  HeartHandshake,
  Clock,
  Volume2,
  VolumeX,
  Bell,
  Trash2,
  Settings,
  ClipboardCopy,
  Check,
  ScrollText,
  Compass,
  Play,
  Coins,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  formatActionLogText,
  formatActionLogTime,
} from '../../utils/actionLog';
import { PhaseTag } from './PhaseTag';
import {
  SPECIES_IDS,
  computeSettingsScopeState,
  useBreedingStore,
} from '../../store/useBreedingStore';
import { useEnclosTimers } from '../../store/useEnclosTimersStore';
import { SPECIES_REGISTRY } from '../../data';
import {
  computeLevelFor100Percent,
  computeTargetGenRate,
} from '../../engine/probabilities';
import { AlarmMode } from '../../engine/enclosTimers';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { SpeciesId } from '../../types/breeding';
import { ConfirmActionButton } from './ConfirmActionButton';
import { DofusAssetIcon } from './DofusAssetIcon';
import { NumericDraftInput } from './NumericDraftInput';
import { EnclosNotifModal } from '../enclos/EnclosModals';

export type SettingsTab = 'elevage' | 'enclos' | 'backup';
type SpeciesScope = 'all' | SpeciesId;

const MixedFieldBadge: React.FC<{ label: string }> = ({ label }) => (
  <span className="shrink-0 rounded border border-white/15 bg-[#1a1d24] px-1.5 py-0.5 text-[0.6875rem] font-medium text-zinc-300">
    {label}
  </span>
);

interface PendingBackupPreview {
  fileName: string;
  rawJson: string;
  speciesSummary: { id: SpeciesId; label: string; mounts: number; achievements: number }[];
}

const PARENT_LEVEL_PRESETS = [
  { level: 1, rateLabel: '30%' },
  { level: 40, rateLabel: '42%' },
  { level: 100, rateLabel: '60%' },
  { level: 167, rateLabel: '100% Opti' },
  { level: 200, rateLabel: '90%' },
] as const;

interface SettingsModalProps {
  open: boolean;
  initialTab?: 'elevage' | 'enclos';
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'elevage',
  onClose,
}) => {
  const {
    state,
    genetonPlan,
    actionLog,
    clearActionLogEntries,
    updateSpeciesSettings,
    updateMakinaPolicy,
    setAlmanaxBonusActive,
    setPlannerMode,
    setGenetonSettings,
    applyScopeSettingsToAll,
    exportFullBackupJson,
    importFullBackupJson,
    startToolTour,
    launchBeginnerChecklist,
    notifyToast,
  } = useBreedingStore();

  const enclos = useEnclosTimers();
  const { locale, setLocale, t, getMountName, getSpeciesName } = useI18n();
  const isEn = locale === 'en';
  const mixedLabel = t('settings.mixedBadge');

  const panelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const salvageCheckboxRef = useRef<HTMLInputElement | null>(null);
  const oddG5CheckboxRef = useRef<HTMLInputElement | null>(null);
  const animakinaCheckboxRef = useRef<HTMLInputElement | null>(null);
  const isDraggingLevelRef = useRef(false);
  const draftLevelRef = useRef<number | null>(null);
  const finishDragRef = useRef<(() => void) | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [speciesScope, setSpeciesScope] = useState<SpeciesScope>('all');
  const [draftLevel, setDraftLevel] = useState<number | null>(null);
  const [pendingBackup, setPendingBackup] = useState<PendingBackupPreview | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [copiedLog, setCopiedLog] = useState(false);

  const handleCopyActionLog = async () => {
    try {
      await navigator.clipboard.writeText(formatActionLogText(actionLog));
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 1800);
      notifyToast(t('settings.log.copiedToast'), 'success', false);
    } catch {
      notifyToast(t('settings.log.copyErrorToast'), 'error', false);
    }
  };

  useDialogFocus(open, panelRef, onClose);

  useEffect(() => {
    return () => {
      if (finishDragRef.current) {
        window.removeEventListener('pointerup', finishDragRef.current);
        window.removeEventListener('pointercancel', finishDragRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSpeciesScope('all');
    } else {
      setPendingBackup(null);
      setNotifOpen(false);
      isDraggingLevelRef.current = false;
      draftLevelRef.current = null;
      setDraftLevel(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    draftLevelRef.current = null;
    setDraftLevel(null);
  }, [speciesScope]);

  const {
    parentLevelMixed,
    targetGenMixed,
    salvageMixed,
    optimakinaMinGenMixed,
    optimakinaMaxBaseRateMixed,
    oddG5OptimakinaMixed,
    animakinaOnBlockMixed,
    isAllUnified,
    overrides,
  } = computeSettingsScopeState(state.settings, state.makinaPolicyBySpecies);

  const showParentLevelMixed = speciesScope === 'all' && parentLevelMixed && draftLevel === null;
  const showTargetGenMixed = speciesScope === 'all' && targetGenMixed;
  const showSalvageMixed = speciesScope === 'all' && salvageMixed;
  const showOptiMinGenMixed = speciesScope === 'all' && optimakinaMinGenMixed;
  const showOptiMaxRateMixed = speciesScope === 'all' && optimakinaMaxBaseRateMixed;
  const showOddG5Mixed = speciesScope === 'all' && oddG5OptimakinaMixed;
  const showAnimakinaMixed = speciesScope === 'all' && animakinaOnBlockMixed;

  useEffect(() => {
    if (salvageCheckboxRef.current) {
      salvageCheckboxRef.current.indeterminate = showSalvageMixed;
    }
    if (oddG5CheckboxRef.current) {
      oddG5CheckboxRef.current.indeterminate = showOddG5Mixed;
    }
    if (animakinaCheckboxRef.current) {
      animakinaCheckboxRef.current.indeterminate = showAnimakinaMixed;
    }
  }, [
    open,
    activeTab,
    speciesScope,
    showSalvageMixed,
    showOddG5Mixed,
    showAnimakinaMixed,
  ]);

  if (!open) return null;

  const viewedSpecies = speciesScope === 'all' ? state.activeSpecies : speciesScope;
  const settings = state.settings[viewedSpecies];
  const policy = state.makinaPolicyBySpecies[viewedSpecies];
  const displayedParentLevel = draftLevel ?? settings.parentLevel;

  const currentBaseRate = computeTargetGenRate(
    displayedParentLevel,
    displayedParentLevel,
    false,
    state.almanaxBonusActive
  );
  const currentOptiRate = computeTargetGenRate(
    displayedParentLevel,
    displayedParentLevel,
    true,
    state.almanaxBonusActive
  );
  const lvl100WithOpti = computeLevelFor100Percent(true, state.almanaxBonusActive);
  const levelPct = ((displayedParentLevel - 1) / 199) * 100;

  const handleStartLevelDrag = () => {
    if (isDraggingLevelRef.current) return;
    isDraggingLevelRef.current = true;
    const finish = () => {
      isDraggingLevelRef.current = false;
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      finishDragRef.current = null;
      const pending = draftLevelRef.current;
      draftLevelRef.current = null;
      setDraftLevel(null);
      if (pending !== null) {
        updateSpeciesSettings({ parentLevel: pending }, speciesScope);
      }
    };
    finishDragRef.current = finish;
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const handleApplyScopeToAll = () => {
    if (speciesScope === 'all') return;
    applyScopeSettingsToAll(speciesScope);
  };

  const notifLabel = enclos.inIframe
    ? t('settings.enclos.notifIframe')
    : enclos.notifPerm === 'granted'
    ? t('settings.enclos.notifGranted')
    : enclos.notifPerm === 'denied'
    ? t('settings.enclos.notifDenied')
    : t('settings.enclos.notifPrompt');

  const handleDownloadBackup = () => {
    const json = exportFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `dofus-elevage-backup-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notifyToast(
      t('settings.backup.exportedToast', { file: `dofus-elevage-backup-${date}.json` }),
      'success'
    );
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawJson = String(reader.result ?? '');
      try {
        const parsed = JSON.parse(rawJson) as {
          stocks?: Record<string, Record<string, Record<string, { M?: number; F?: number }>>>;
          achievements?: Record<string, { captures?: Record<string, boolean>; births?: Record<string, boolean> }>;
        };
        if (!parsed || typeof parsed !== 'object' || !parsed.stocks) {
          notifyToast(t('settings.backup.invalidFile'), 'error');
          return;
        }
        const speciesSummary = (['dragodinde', 'muldo', 'volkorne'] as SpeciesId[]).map((id) => {
          const spStocks = parsed.stocks?.[id] ?? {};
          let mounts = 0;
          for (const sc of Object.values(spStocks)) {
            for (const st of ['fecond', 'fertile', 'sterile'] as const) {
              mounts += Number(sc?.[st]?.M ?? 0) + Number(sc?.[st]?.F ?? 0);
            }
          }
          const spAch = parsed.achievements?.[id];
          const achievements =
            Object.values(spAch?.captures ?? {}).filter(Boolean).length +
            Object.values(spAch?.births ?? {}).filter(Boolean).length;
          return {
            id,
            label: getSpeciesName(id, true),
            mounts,
            achievements,
          };
        });
        setPendingBackup({ fileName: file.name, rawJson, speciesSummary });
      } catch {
        notifyToast(t('settings.backup.invalidJson'), 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const confirmRestoreBackup = () => {
    if (!pendingBackup) return;
    const res = importFullBackupJson(pendingBackup.rawJson);
    setPendingBackup(null);
    if (!res.ok) {
      notifyToast(res.error ?? t('settings.backup.invalidBackup'), 'error');
    } else {
      notifyToast(t('settings.backup.restoredToast'), 'success', true);
    }
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'elevage', label: t('settings.tab.elevage'), icon: <HeartHandshake className="h-3.5 w-3.5" /> },
    { id: 'enclos', label: t('settings.tab.enclos'), icon: <Clock className="h-3.5 w-3.5" /> },
    { id: 'backup', label: t('settings.tab.backup'), icon: <HardDrive className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-white/15 bg-[#13151a] p-4 sm:p-5 text-[#f4f4f5] shadow-2xl focus:outline-none"
      >
        {/* Header */}
        <div className="flex shrink-0 flex-col gap-2.5 border-b border-white/10 pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 shrink-0 text-zinc-400" />
              <h2 id="settings-modal-title" className="text-sm font-bold text-[#f4f4f5]">
                {t('settings.title')}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 sm:hidden">
              <div
                role="group"
                aria-label={t('settings.language.label')}
                className="inline-flex items-center rounded-md border border-white/10 bg-[#0c0d10] p-0.5 text-[0.6875rem]"
              >
                <button
                  type="button"
                  aria-pressed={locale === 'fr'}
                  aria-label={t('settings.language.frAria')}
                  onClick={() => setLocale('fr')}
                  className={`rounded px-1.5 py-0.5 font-mono font-bold transition ${
                    locale === 'fr'
                      ? 'bg-[#27272a] text-[#f4f4f5]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t('settings.language.fr')}
                </button>
                <span aria-hidden="true" className="text-white/15">|</span>
                <button
                  type="button"
                  aria-pressed={locale === 'en'}
                  aria-label={t('settings.language.enAria')}
                  onClick={() => setLocale('en')}
                  className={`rounded px-1.5 py-0.5 font-mono font-bold transition ${
                    locale === 'en'
                      ? 'bg-[#27272a] text-[#f4f4f5]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t('settings.language.en')}
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('settings.closeAria')}
                className="rounded-md border border-white/10 bg-[#1a1d24] p-1.5 text-zinc-400 transition hover:border-white/25 hover:text-[#f4f4f5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label={t('settings.tabsAria')}
              className="grid w-full grid-cols-3 items-center gap-1 rounded-lg border border-white/10 bg-[#0c0d10] p-0.5 text-xs sm:inline-flex sm:w-auto"
            >
              {tabs.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`settings-tab-${tab.id}`}
                    aria-selected={isSelected}
                    aria-controls={`settings-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1.5 transition sm:px-2.5 sm:py-1 ${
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

            <div
              role="group"
              aria-label={t('settings.language.label')}
              className="hidden items-center rounded-md border border-white/10 bg-[#0c0d10] p-0.5 text-[0.6875rem] sm:inline-flex"
            >
              <button
                type="button"
                aria-pressed={locale === 'fr'}
                aria-label={t('settings.language.frAria')}
                onClick={() => setLocale('fr')}
                className={`rounded px-1.5 py-0.5 font-mono font-bold transition ${
                  locale === 'fr'
                    ? 'bg-[#27272a] text-[#f4f4f5]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t('settings.language.fr')}
              </button>
              <span aria-hidden="true" className="text-white/15">|</span>
              <button
                type="button"
                aria-pressed={locale === 'en'}
                aria-label={t('settings.language.enAria')}
                onClick={() => setLocale('en')}
                className={`rounded px-1.5 py-0.5 font-mono font-bold transition ${
                  locale === 'en'
                    ? 'bg-[#27272a] text-[#f4f4f5]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t('settings.language.en')}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('settings.closeAria')}
              className="hidden rounded-md border border-white/10 bg-[#1a1d24] p-1.5 text-zinc-400 transition hover:border-white/25 hover:text-[#f4f4f5] sm:inline-flex"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="mt-3 flex-1 overflow-y-auto pr-1 pb-3 space-y-3 text-xs">
          {activeTab === 'elevage' && (
            <div
              role="tabpanel"
              id="settings-panel-elevage"
              aria-labelledby="settings-tab-elevage"
              className="space-y-3"
            >
              {/* Portée des réglages */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label={t('settings.scopeAria')}
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0c0d10] p-0.5 text-xs"
                >
                  {(
                    [
                      { id: 'all', label: t('settings.scope.all'), hasOverride: false },
                      ...SPECIES_IDS.map((id) => ({
                        id,
                        label: getSpeciesName(id, true),
                        hasOverride: overrides[id],
                      })),
                    ] as { id: SpeciesScope; label: string; hasOverride: boolean }[]
                  ).map((item) => {
                    const isSelected = speciesScope === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isSelected}
                        title={
                          item.hasOverride
                            ? t('settings.scope.specificTitle')
                            : undefined
                        }
                        onClick={() => setSpeciesScope(item.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 transition ${
                          isSelected
                            ? 'border-white/[0.28] bg-[#27272a] font-semibold text-[#f4f4f5]'
                            : 'border-transparent font-medium text-[#a1a1aa] hover:bg-[#1a1d24] hover:text-[#f4f4f5]'
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.hasOverride && (
                          <>
                            <span
                              className="h-1 w-1 shrink-0 rounded-full bg-[#f5b82e]"
                              aria-hidden="true"
                            />
                            <span className="sr-only">{t('settings.scope.specificSr')}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>

                {speciesScope !== 'all' && !isAllUnified && (
                  <button
                    type="button"
                    onClick={handleApplyScopeToAll}
                    className="rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
                  >
                    {t('settings.scope.applyAll')}
                  </button>
                )}
              </div>

              {/* Niveau moyen & objectif */}
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Sliders className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>{t('settings.level.heading')}</span>
                </h3>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="settings-parent-level"
                        className="font-medium text-zinc-200"
                      >
                        {t('settings.level.label')}
                      </label>
                      {showParentLevelMixed && <MixedFieldBadge label={mixedLabel} />}
                    </div>
                    {!showParentLevelMixed && (
                      <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-[#f4f4f5] tabular-nums">
                        {t('common.lvlShort')} {displayedParentLevel}
                      </span>
                    )}
                  </div>
                  <input
                    id="settings-parent-level"
                    type="range"
                    min={1}
                    max={200}
                    value={displayedParentLevel}
                    onPointerDown={handleStartLevelDrag}
                    onChange={(e) => {
                      const nextLevel = Number(e.target.value);
                      if (isDraggingLevelRef.current) {
                        draftLevelRef.current = nextLevel;
                        setDraftLevel(nextLevel);
                      } else {
                        updateSpeciesSettings({ parentLevel: nextLevel }, speciesScope);
                      }
                    }}
                    className="dofus-slider mt-3"
                    style={
                      {
                        '--thumb-color': '#e4e4e7',
                        '--pct': `${levelPct}%`,
                      } as React.CSSProperties
                    }
                  />
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                    {PARENT_LEVEL_PRESETS.map((preset) => {
                      const isActive =
                        !showParentLevelMixed && displayedParentLevel === preset.level;
                      return (
                        <button
                          key={preset.level}
                          type="button"
                          onClick={() =>
                            updateSpeciesSettings({ parentLevel: preset.level }, speciesScope)
                          }
                          className={`flex-auto rounded-md border px-2.5 py-1 text-center whitespace-nowrap transition ${
                            isActive
                              ? 'border-white/[0.28] bg-[#27272a] font-semibold text-[#f4f4f5]'
                              : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25 hover:text-[#f4f4f5]'
                          }`}
                        >
                          {t('common.lvlShort')} {preset.level}{' '}
                          <span className={isActive ? 'text-zinc-300' : 'text-[#a1a1aa]'}>
                            ({preset.level === 167 ? t('settings.level.presetOpti') : preset.rateLabel})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {showParentLevelMixed ? (
                    <p className="mt-2 text-xs text-[#a1a1aa] tabular-nums">
                      {t('settings.level.currentPrefix')}{' '}
                      {SPECIES_IDS.map((id, idx) => (
                        <React.Fragment key={id}>
                          {idx > 0 && ' · '}
                          <span>{getSpeciesName(id, true)}</span>{' '}
                          <strong className="font-mono text-zinc-200">
                            {t('common.lvlShort')} {state.settings[id].parentLevel}
                          </strong>
                        </React.Fragment>
                      ))}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[#a1a1aa] tabular-nums">
                      {t('settings.level.ratePrefix')}{' '}
                      <strong className="font-mono text-[#f4f4f5]">{currentBaseRate}%</strong>{' '}
                      {t('settings.level.rateWithout')} ·{' '}
                      <strong className="font-mono text-emerald-300">{currentOptiRate}%</strong>{' '}
                      {t('settings.level.rateWith')}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="settings-target-generation"
                      className="text-xs font-medium text-zinc-300"
                    >
                      {t('settings.level.maxGenLabel')}
                    </label>
                    {showTargetGenMixed && <MixedFieldBadge label={mixedLabel} />}
                  </div>
                  <select
                    id="settings-target-generation"
                    value={showTargetGenMixed ? '' : (settings.targetGeneration ?? 10)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (!raw) return;
                      const v = Number(raw);
                      updateSpeciesSettings(
                        { targetGeneration: v === 10 ? null : v },
                        speciesScope
                      );
                    }}
                    className="mt-1 w-full rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs text-[#f4f4f5] focus:border-[#f5b82e] focus:outline-none"
                  >
                    {showTargetGenMixed && (
                      <option value="" disabled>
                        {t('settings.mixedOption')}
                      </option>
                    )}
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((g) => (
                      <option key={g} value={g}>
                        {t('settings.level.maxGenOption', { gen: g })}{g === 10 ? t('settings.level.maxGenAll') : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              {/* Politique Makinas */}
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <DofusAssetIcon
                    src="/assets/dofus/optimakina.png"
                    alt=""
                    size={18}
                    className="h-4.5 w-4.5"
                    fallback={<Sparkles className="h-4 w-4 shrink-0 text-zinc-400" />}
                  />
                  <span>{t('settings.makina.heading')}</span>
                </h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label
                        htmlFor="settings-opti-min-gen"
                        className="text-xs font-medium text-zinc-300"
                      >
                        {t('settings.makina.optiMinGenLabel')}
                      </label>
                      {showOptiMinGenMixed && <MixedFieldBadge label={mixedLabel} />}
                    </div>
                    <select
                      id="settings-opti-min-gen"
                      value={showOptiMinGenMixed ? '' : policy.optimakinaMinGen}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!raw) return;
                        updateMakinaPolicy(
                          { optimakinaMinGen: Number(raw) },
                          speciesScope
                        );
                      }}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs text-[#f4f4f5] focus:border-[#f5b82e] focus:outline-none"
                    >
                      {showOptiMinGenMixed && (
                        <option value="" disabled>
                          {t('settings.mixedOption')}
                        </option>
                      )}
                      <option value={5}>{t('settings.makina.opti5')}</option>
                      <option value={7}>{t('settings.makina.opti7')}</option>
                      <option value={8}>{t('settings.makina.opti8')}</option>
                      <option value={9}>{t('settings.makina.opti9')}</option>
                      <option value={11}>{t('settings.makina.opti11')}</option>
                    </select>
                  </div>

                  <div className="flex flex-col justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label
                        htmlFor="settings-opti-max-rate"
                        className="text-xs font-medium text-zinc-300"
                      >
                        {t('settings.makina.optiMaxRateLabel')}
                      </label>
                      {showOptiMaxRateMixed && <MixedFieldBadge label={mixedLabel} />}
                    </div>
                    <select
                      id="settings-opti-max-rate"
                      value={showOptiMaxRateMixed ? '' : policy.optimakinaMaxBaseRate}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!raw) return;
                        updateMakinaPolicy(
                          { optimakinaMaxBaseRate: Number(raw) },
                          speciesScope
                        );
                      }}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs text-[#f4f4f5] focus:border-[#f5b82e] focus:outline-none"
                    >
                      {showOptiMaxRateMixed && (
                        <option value="" disabled>
                          {t('settings.mixedOption')}
                        </option>
                      )}
                      <option value={75}>75%</option>
                      <option value={85}>{isEn ? '85% (recommended)' : '85% (recommandé)'}</option>
                      <option value={90}>{t('settings.makina.optiMax90')}</option>
                      <option value={100}>{t('settings.makina.optiMax100', { lvl: lvl100WithOpti })}</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  {(() => {
                    const isOptiDisabled = !showOptiMinGenMixed && policy.optimakinaMinGen >= 11;
                    return (
                      <label
                        title={
                          isOptiDisabled
                            ? t('settings.makina.oddG5DisabledTitle')
                            : undefined
                        }
                        className={`flex items-start gap-2.5 ${
                          isOptiDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          ref={oddG5CheckboxRef}
                          type="checkbox"
                          disabled={isOptiDisabled}
                          checked={
                            showOddG5Mixed || isOptiDisabled
                              ? false
                              : policy.enableOddG5Optimakina
                          }
                          onChange={(e) =>
                            updateMakinaPolicy(
                              { enableOddG5Optimakina: e.target.checked },
                              speciesScope
                            )
                          }
                          className="mt-0.5 rounded accent-zinc-300 disabled:cursor-not-allowed"
                        />
                        <span className="flex-1 text-xs text-zinc-300">
                          <strong className="font-semibold text-[#f4f4f5]">
                            {t('settings.makina.oddG5Bold')}
                          </strong>{' '}
                          {t('settings.makina.oddG5Text')}
                        </span>
                        {showOddG5Mixed && <MixedFieldBadge label={mixedLabel} />}
                      </label>
                    );
                  })()}

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      ref={animakinaCheckboxRef}
                      type="checkbox"
                      checked={showAnimakinaMixed ? false : policy.enableAnimakinaOnBlock}
                      onChange={(e) =>
                        updateMakinaPolicy(
                          { enableAnimakinaOnBlock: e.target.checked },
                          speciesScope
                        )
                      }
                      className="mt-0.5 rounded accent-zinc-300"
                    />
                    <span className="flex-1 text-xs text-zinc-300">
                      <strong className="font-semibold text-[#f4f4f5]">
                        {t('settings.makina.animakinaBold')}
                      </strong>{' '}
                      {t('settings.makina.animakinaText')}
                    </span>
                    {showAnimakinaMixed && <MixedFieldBadge label={mixedLabel} />}
                  </label>
                </div>
              </section>

              {/* Stériles impaires */}
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-zinc-400" />
                    <span>{t('settings.salvage.heading')}</span>
                  </h3>
                  {showSalvageMixed && <MixedFieldBadge label={mixedLabel} />}
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    ref={salvageCheckboxRef}
                    type="checkbox"
                    checked={showSalvageMixed ? false : settings.salvageOddSterile5050}
                    onChange={(e) =>
                      updateSpeciesSettings(
                        { salvageOddSterile5050: e.target.checked },
                        speciesScope
                      )
                    }
                    className="mt-0.5 rounded accent-zinc-300"
                  />
                  <span className="text-xs text-zinc-300">
                    <strong className="font-semibold text-[#f4f4f5]">
                      {t('settings.salvage.bold')}
                    </strong>{' '}
                    {t('settings.salvage.text')}
                  </span>
                </label>
              </section>

              {/* Mode Génétons */}
              <section className="rounded-lg border border-amber-400/20 bg-[#0c0d10] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                    <Coins className="h-4 w-4 shrink-0 text-[#f5b82e]" />
                    <span>{t('settings.geneton.heading')}</span>
                  </h3>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={(state.settings[state.activeSpecies].plannerMode ?? 'achievements') === 'geneton'}
                      onChange={(e) =>
                        setPlannerMode(e.target.checked ? 'geneton' : 'achievements')
                      }
                      className="rounded accent-amber-400"
                    />
                    <span className="font-semibold text-amber-200">
                      {t('settings.geneton.active', { species: getSpeciesName(state.activeSpecies, true) })}
                    </span>
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-geneton-target"
                      className="text-xs font-medium text-zinc-300"
                    >
                      {t('settings.geneton.targetLabel', { species: getSpeciesName(state.activeSpecies, true) })}
                    </label>
                    <select
                      id="settings-geneton-target"
                      value={state.settings[state.activeSpecies].genetonTargetG10Id ?? ''}
                      onChange={(e) =>
                        setGenetonSettings({
                          genetonTargetG10Id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs text-[#f4f4f5] focus:border-[#f5b82e] focus:outline-none"
                    >
                      <option value="">{t('settings.geneton.targetAuto')}</option>
                      {genetonPlan.availableG10Targets.map((g10Id) => {
                        const node = SPECIES_REGISTRY[state.activeSpecies].byId[g10Id];
                        return (
                          <option key={g10Id} value={g10Id}>
                            {node ? getMountName(node) : g10Id}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="settings-geneton-floor"
                        className="text-xs font-medium text-zinc-300"
                      >
                        {t('settings.geneton.floorLabel')}
                      </label>
                      <NumericDraftInput
                        id="settings-geneton-floor"
                        min={0}
                        max={20}
                        liveCommit
                        ariaLabel={t('settings.geneton.floorAria')}
                        value={state.settings[state.activeSpecies].genetonSeedFloor ?? 4}
                        onCommit={(val) => setGenetonSettings({ genetonSeedFloor: val })}
                        className="no-spinners w-16 rounded border border-white/15 bg-[#13151a] px-2 py-1 text-right font-mono text-xs font-bold text-[#f4f4f5] tabular-nums focus:border-[#f5b82e] focus:outline-none"
                      />
                    </div>
                    <p className="mt-1 text-[0.6875rem] text-[#a1a1aa]">
                      {t('settings.geneton.floorHint')}
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 items-center pt-0.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={state.settings[state.activeSpecies].genetonEnableDuplication ?? true}
                      onChange={(e) =>
                        setGenetonSettings({ genetonEnableDuplication: e.target.checked })
                      }
                      className="mt-0.5 rounded accent-amber-400"
                    />
                    <span className="text-xs text-zinc-300">
                      <strong className="font-semibold text-[#f4f4f5]">
                        {t('settings.geneton.dupBold')}
                      </strong>{' '}
                      {t('settings.geneton.dupText')}
                    </span>
                  </label>

                  {(state.settings[state.activeSpecies].genetonEnableDuplication ?? true) && (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="settings-geneton-dup-g1"
                          className="text-xs font-medium text-zinc-300"
                        >
                          {t('settings.geneton.dupG1Label')}
                        </label>
                        <select
                          id="settings-geneton-dup-g1"
                          value={state.settings[state.activeSpecies].genetonDuplicationG1Id ?? ''}
                          onChange={(e) =>
                            setGenetonSettings({
                              genetonDuplicationG1Id: e.target.value ? e.target.value : null,
                            })
                          }
                          className="mt-1 w-full rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs text-[#f4f4f5] focus:border-[#f5b82e] focus:outline-none"
                        >
                          <option value="">
                            Auto (
                            {(() => {
                              const g1Node = genetonPlan.neutralG1Id
                                ? SPECIES_REGISTRY[state.activeSpecies].byId[genetonPlan.neutralG1Id]
                                : null;
                              return g1Node ? getMountName(g1Node) : genetonPlan.neutralG1Id ?? 'G1';
                            })()}
                            )
                          </option>
                          {genetonPlan.availableG1Ids.map((g1Id) => {
                            const node = SPECIES_REGISTRY[state.activeSpecies].byId[g1Id];
                            return (
                              <option key={g1Id} value={g1Id}>
                                {node ? getMountName(node) : g1Id}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="settings-geneton-dup-level"
                            className="text-xs font-medium text-zinc-300"
                          >
                            {t('settings.geneton.dupLevelLabel')}
                          </label>
                          <NumericDraftInput
                            id="settings-geneton-dup-level"
                            min={1}
                            max={200}
                            liveCommit
                            ariaLabel={t('settings.geneton.dupLevelAria')}
                            value={state.settings[state.activeSpecies].genetonDuplicationLevel ?? 1}
                            onCommit={(val) =>
                              setGenetonSettings({ genetonDuplicationLevel: val })
                            }
                            className="no-spinners w-16 rounded border border-white/15 bg-[#13151a] px-2 py-1 text-right font-mono text-xs font-bold text-[#f4f4f5] tabular-nums focus:border-[#f5b82e] focus:outline-none"
                          />
                        </div>
                        <p className="mt-1 text-[0.6875rem] text-[#a1a1aa]">
                          {t('settings.geneton.dupLevelHint')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Réglage serveur global : Bonus Almanax */}
              <div className="border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5">
                  <label className="flex items-center gap-2.5 cursor-pointer text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={state.almanaxBonusActive}
                      onChange={(e) => setAlmanaxBonusActive(e.target.checked)}
                      className="rounded accent-zinc-300"
                    />
                    <DofusAssetIcon
                      src="/assets/dofus/almanax.png"
                      alt=""
                      size={18}
                      className="h-4.5 w-4.5"
                    />
                    <span>
                      <strong className="font-semibold text-[#f4f4f5]">
                        {t('settings.almanax.bold')}
                      </strong>{' '}
                      {t('settings.almanax.text')}
                    </span>
                  </label>
                  <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-[0.6875rem] font-medium text-[#a1a1aa]">
                    {t('settings.almanax.scope')}
                  </span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'enclos' && (
            <div
              role="tabpanel"
              id="settings-panel-enclos"
              aria-labelledby="settings-tab-enclos"
              className="space-y-3"
            >
              {/* Alarme & notifications */}
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Volume2 className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>{t('settings.enclos.heading')}</span>
                </h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-alarm-mode"
                      className="block text-xs font-medium text-zinc-300"
                    >
                      {t('settings.enclos.alarmModeLabel')}
                    </label>
                    <select
                      id="settings-alarm-mode"
                      value={enclos.state.alarmMode}
                      onChange={(e) => enclos.setAlarmMode(e.target.value as AlarmMode)}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-xs text-[#f4f4f5] focus:border-[#f5b82e] focus:outline-none"
                    >
                      <option value="chime10">{t('settings.enclos.modeChime10')}</option>
                      <option value="insistent15">{t('settings.enclos.modeInsistent15')}</option>
                      <option value="loop">{t('settings.enclos.modeLoop')}</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="settings-alarm-vol"
                        className="text-xs font-medium text-zinc-300"
                      >
                        {t('settings.enclos.volumeLabel')}
                      </label>
                      <span className="font-mono text-xs font-bold text-[#f4f4f5] tabular-nums">
                        {enclos.state.alarmVol}%
                      </span>
                    </div>
                    <input
                      id="settings-alarm-vol"
                      type="range"
                      min={0}
                      max={100}
                      value={enclos.state.alarmVol}
                      onChange={(e) => enclos.setAlarmVol(Number(e.target.value))}
                      className="dofus-slider mt-3"
                      style={
                        {
                          '--thumb-color': '#e4e4e7',
                          '--pct': `${enclos.state.alarmVol}%`,
                        } as React.CSSProperties
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={enclos.testAlarm}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/30 hover:bg-[#27272a]"
                    >
                      <Bell className="h-3.5 w-3.5 text-zinc-400" />
                      <span>{t('settings.enclos.testAlarm')}</span>
                    </button>

                    {enclos.isAlarmRinging && (
                      <button
                        type="button"
                        onClick={enclos.stopAlarmSound}
                        className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/50 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
                      >
                        <VolumeX className="h-3.5 w-3.5" />
                        <span>{t('settings.enclos.mute')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await enclos.requestNotifications();
                        if (res === 'modal') setNotifOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/30 hover:bg-[#27272a]"
                    >
                      <Bell className="h-3.5 w-3.5 text-zinc-400" />
                      <span>{t('settings.enclos.notifications')}</span>
                      <span className="font-mono text-[#a1a1aa]">{notifLabel}</span>
                    </button>
                  </div>

                  <ConfirmActionButton
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t('settings.enclos.resetBtn')}</span>
                      </span>
                    }
                    confirmLabel={
                      enclos.activeTimerCount > 0 || enclos.doneTimerCount > 0
                        ? t('settings.enclos.resetConfirm', {
                            count: enclos.activeTimerCount + enclos.doneTimerCount,
                            plural: enclos.activeTimerCount + enclos.doneTimerCount > 1 ? 's' : '',
                          })
                        : t('settings.enclos.resetConfirmEmpty')
                    }
                    tone="danger"
                    onConfirm={enclos.resetAll}
                    className="rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                  />
                </div>
              </section>

              {/* Marge de sécurité multi-vagues (Sérénité) */}
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                    <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
                    <span>{t('settings.enclos.marginHeading')}</span>
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <NumericDraftInput
                      id="settings-ser-margin"
                      min={0}
                      max={500}
                      step={10}
                      liveCommit
                      ariaLabel={t('settings.enclos.marginAria')}
                      value={enclos.state.serSafetyMargin}
                      onCommit={(val) => enclos.setSerSafetyMargin(val)}
                      className="w-20 rounded border border-white/15 bg-[#13151a] px-2 py-1 text-right font-mono text-xs font-bold text-[#f4f4f5] tabular-nums focus:border-[#f5b82e] focus:outline-none"
                    />
                    <span className="font-mono text-xs text-zinc-400">pts</span>
                  </div>
                </div>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  {t('settings.enclos.marginDesc')}
                </p>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('settings.enclos.marginPresetsAria')}>
                  {[0, 50, 100, 200, 300].map((v) => {
                    const isMatch = enclos.state.serSafetyMargin === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={isMatch}
                        onClick={() => enclos.setSerSafetyMargin(v)}
                        className={`min-h-7 rounded border px-2.5 py-1 font-mono text-xs font-bold tabular-nums transition ${
                          isMatch
                            ? 'border-white/30 bg-[#27272a] text-[#f4f4f5]'
                            : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {v === 0 ? t('settings.enclos.marginOff') : `${v} pts`}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'backup' && (
            <div
              role="tabpanel"
              id="settings-panel-backup"
              aria-labelledby="settings-tab-backup"
              className="space-y-3"
            >
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <HardDrive className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>{t('settings.backup.heading')}</span>
                </h3>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  {t('settings.backup.descPrefix')} <PhaseTag phase="stable" />.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/30 hover:bg-[#27272a]"
                  >
                    <Download className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{t('settings.backup.exportBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/30 hover:bg-[#27272a]"
                  >
                    <Upload className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{t('settings.backup.importBtn')}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleUploadFile}
                    className="hidden"
                  />
                </div>

                {pendingBackup && (
                  <div className="rounded-md border border-white/20 bg-[#13151a] p-3 space-y-2.5 text-xs">
                    <div className="flex items-start gap-2 text-zinc-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-zinc-300 mt-0.5" />
                      <div className="space-y-1.5">
                        <p className="font-semibold text-[#f4f4f5]">
                          {t('settings.backup.previewIntro')}{' '}
                          <span className="font-mono">{pendingBackup.fileName}</span> —{' '}
                          {t('settings.backup.previewDesc')}
                        </p>
                        <ul className="flex flex-wrap gap-2 font-mono text-[0.7rem] text-zinc-300">
                          {pendingBackup.speciesSummary.map((s) => (
                            <li
                              key={s.id}
                              className="rounded border border-white/10 bg-[#0c0d10] px-2 py-0.5 tabular-nums"
                            >
                              {t('settings.backup.previewRow', {
                                label: s.label,
                                mounts: s.mounts,
                                achievements: s.achievements,
                              })}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingBackup(null)}
                        className="rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 font-semibold text-zinc-300 transition hover:border-white/25 hover:text-[#f4f4f5]"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={confirmRestoreBackup}
                        className="rounded-md border border-white/[0.28] bg-[#27272a] px-3 py-1.5 font-semibold text-[#f4f4f5] transition hover:bg-zinc-700"
                      >
                        {t('settings.backup.confirmRestore')}
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Aide & Onboarding */}
              <section className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                  <Compass className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span>{t('settings.help.heading')}</span>
                </h3>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  {t('settings.help.desc')}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      startToolTour();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/30 hover:bg-[#27272a]"
                  >
                    <Play className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                    <span>{t('settings.help.tourBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      launchBeginnerChecklist();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/30 hover:bg-[#27272a]"
                  >
                    <Compass className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                    <span>{t('settings.help.checklistBtn')}</span>
                  </button>
                </div>
              </section>

              {/* Collapsible Debug Action Log */}
              <details className="rounded-lg border border-white/10 bg-[#0c0d10]">
                <summary className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-zinc-300 select-none hover:text-[#f4f4f5]">
                  <span className="inline-flex items-center gap-2">
                    <ScrollText className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{t('settings.log.heading')}</span>
                  </span>
                  <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] text-zinc-400 tabular-nums">
                    {actionLog.length}
                  </span>
                </summary>

                <div className="border-t border-white/10 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[0.6875rem] text-zinc-500">
                      {t('settings.log.desc')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={actionLog.length === 0}
                        onClick={handleCopyActionLog}
                        className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-[0.6875rem] font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {copiedLog ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span>{t('settings.log.copied')}</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="h-3 w-3 text-zinc-400" />
                            <span>{t('settings.log.copy')}</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={actionLog.length === 0}
                        onClick={() => {
                          clearActionLogEntries();
                          notifyToast(t('settings.log.clearedToast'), 'info', false);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-[0.6875rem] font-semibold text-zinc-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{t('settings.log.clear')}</span>
                      </button>
                    </div>
                  </div>

                  {actionLog.length === 0 ? (
                    <p className="py-2 text-xs text-zinc-500">
                      {t('settings.log.empty')}
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {actionLog
                        .slice()
                        .reverse()
                        .map((entry) => (
                          <div
                            key={entry.id}
                            className="rounded border border-white/10 bg-[#13151a] px-2.5 py-1.5 text-[0.7rem] space-y-1"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-zinc-500 tabular-nums">
                                {formatActionLogTime(entry.timestamp)}
                              </span>
                              <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 text-[0.625rem] font-semibold text-zinc-300">
                                {getSpeciesName(entry.species, true)}
                              </span>
                              <span className="font-medium text-zinc-200">
                                {entry.summary}
                              </span>
                            </div>
                            {entry.deltas.length > 0 && (
                              <div className="flex flex-wrap gap-1 font-mono text-[0.65rem] tabular-nums">
                                {entry.deltas.map((d, idx) => (
                                  <span
                                    key={`${d.nodeId}_${d.status}_${d.sex}_${idx}`}
                                    className={`rounded border px-1.5 py-0.5 ${
                                      d.delta > 0
                                        ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                                        : 'border-rose-400/25 bg-rose-500/10 text-rose-300'
                                    }`}
                                  >
                                    {d.delta > 0 ? `+${d.delta}` : d.delta} {d.nodeName}{' '}
                                    {d.sex === 'M' ? '♂' : '♀'} ({t(`status.${d.status}.short`)})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </details>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3">
          <div className="flex flex-wrap items-center gap-2.5 text-[0.6875rem] text-zinc-400">
            <a
              href="https://github.com/kariamoss/elevage-opti"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('settings.footer.githubAria')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-zinc-200"
            >
              <svg
                viewBox="0 0 16 16"
                width="13"
                height="13"
                fill="currentColor"
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0"
              >
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
              </svg>
              <span>{t('app.footer.github')}</span>
            </a>
            <span aria-hidden="true" className="text-white/15">
              ·
            </span>
            <a
              href="https://github.com/kariamoss/elevage-opti/issues"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('settings.footer.issuesAria')}
              className="inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-zinc-200"
            >
              <span>{t('app.footer.issues')}</span>
              <span aria-hidden="true" className="text-[10px] opacity-80">
                ↗
              </span>
            </a>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[#f5b82e] px-3.5 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
          >
            {t('settings.footer.closeBtn')}
          </button>
        </div>
      </div>

      <EnclosNotifModal open={notifOpen} onClose={() => setNotifOpen(false)} />
    </div>
  );
};
