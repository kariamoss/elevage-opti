import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AlarmMode,
  DrainMode,
  ENCLOS_LEGACY_KEYS,
  ENCLOS_STORAGE_KEY,
  EnclosItem,
  EnclosTimerItem,
  EnclosTimersState,
  GAUGE_DEFS,
  GAUGE_MAP,
  GaugeKey,
  MAX_FUEL,
  MAX_STAT,
  MassScope,
  SER_ZONE_META,
  SerZonePreset,
  calcDrainMeta,
  clamp,
  computeGaugePointsNeeded,
  computeLiveSerenityBatchState,
  computeSerenityPlan,
  createDefaultEnclosState,
  createDefaultGaugeState,
  fmtNum,
  getGaugeLabel,
  getGaugeShortLabel,
  getLocalizedEnclosName,
  mergeEnclosState,
  recommendSerenityGauge,
  simulatePoints,
  sortGaugeKeys,
} from '../engine/enclosTimers';
import { useI18n } from '../i18n';

export interface EnclosToast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
  canUndo: boolean;
}

export interface AlarmBanner {
  title: string;
  message: string;
}

interface UndoEntry {
  label: string;
  snapshot: EnclosTimersState;
}

export interface EnclosTimersContextValue {
  state: EnclosTimersState;
  currentEnclos: EnclosItem;
  nowMs: number;
  liveClock: string;
  activeTimerCount: number;
  doneTimerCount: number;
  isAlarmRinging: boolean;
  alarmBanner: AlarmBanner | null;
  toast: EnclosToast | null;
  canUndo: boolean;
  lastUndoLabel: string | null;
  inIframe: boolean;
  notifPerm: NotificationPermission | 'unsupported';
  undo: () => void;
  dismissToast: () => void;
  selectEnclos: (idx: number) => void;
  renameEnclos: (idx: number, name: string) => void;
  toggleGauge: (key: GaugeKey) => void;
  applyCombo: (keys: GaugeKey[]) => void;
  updateGaugeFuel: (key: GaugeKey, fuel: number, recordUndo?: boolean) => void;
  updateGaugeMode: (key: GaugeKey, mode: DrainMode) => void;
  updateStatCur: (key: GaugeKey, val: number) => void;
  updateSer: (
    key: GaugeKey,
    field: 'serCur' | 'serMin' | 'serMax',
    val: number
  ) => void;
  setSerRange: (key: GaugeKey, serMin: number, serMax: number) => void;
  rebaseSerenityBatch: (
    key: GaugeKey,
    nextMin: number,
    nextMax: number,
    nextFuel?: number,
    relaunch?: boolean
  ) => void;
  acknowledgeSerWave: (id: string) => void;
  selectSerZone: (key: GaugeKey, zone: SerZonePreset) => void;
  applySerBatchTrim: (
    key: GaugeKey,
    field: 'serMin' | 'serMax',
    val: number,
    label: string
  ) => void;
  updateXp: (field: 'xpLevel' | 'xpPct' | 'xpTarget', val: number) => void;
  flipSerenityGauge: (
    fromKey: GaugeKey,
    overrideRange?: { min: number; max: number }
  ) => void;
  setMassScope: (scope: MassScope) => void;
  applyMassFuel: (mode: 'set' | 'add', value: number) => void;
  startTimer: (key: GaugeKey, kind: 'goal' | 'drop') => void;
  startBothActiveGoalTimers: () => void;
  deleteTimer: (id: string) => void;
  clearDoneTimers: () => void;
  setAlarmMode: (mode: AlarmMode) => void;
  setAlarmVol: (vol: number) => void;
  setSerSafetyMargin: (margin: number) => void;
  testAlarm: () => void;
  stopAlarmSound: () => void;
  dismissAlarmBanner: () => void;
  requestNotifications: () => Promise<'modal' | 'done'>;
  resetAll: () => void;
}

const EnclosTimersContext = createContext<EnclosTimersContextValue | null>(null);

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function loadInitialState(): EnclosTimersState {
  try {
    const raw = window.localStorage.getItem(ENCLOS_STORAGE_KEY);
    if (raw) return mergeEnclosState(JSON.parse(raw), false);
    for (const key of ENCLOS_LEGACY_KEYS) {
      const leg = window.localStorage.getItem(key);
      if (leg) return mergeEnclosState(JSON.parse(leg), true);
    }
  } catch {
    // Fallback to clean state
  }
  return createDefaultEnclosState();
}

export function clearDoneTimersInState(
  draft: EnclosTimersState,
  nowMs: number
): void {
  const doneSerByKey = new Map<string, { enclosId: number; gaugeKey: GaugeKey }>();
  for (const t of draft.timers) {
    if (t.done && t.type === 'ser' && t.kind === 'goal') {
      doneSerByKey.set(`${t.enclosId}:${t.gaugeKey}`, {
        enclosId: t.enclosId,
        gaugeKey: t.gaugeKey,
      });
    }
  }

  const prevLiveByKey = new Map<
    string,
    ReturnType<typeof computeLiveSerenityBatchState>
  >();
  for (const [key, info] of doneSerByKey.entries()) {
    const gs = draft.enclos[info.enclosId]?.gauges[info.gaugeKey];
    if (!gs) continue;
    prevLiveByKey.set(
      key,
      computeLiveSerenityBatchState(
        draft.timers,
        info.enclosId,
        info.gaugeKey,
        gs,
        draft.rates10s,
        nowMs
      )
    );
  }

  draft.timers = draft.timers.filter((t) => !t.done);

  for (const [key, info] of doneSerByKey.entries()) {
    const gs = draft.enclos[info.enclosId]?.gauges[info.gaugeKey];
    const prevLive = prevLiveByKey.get(key);
    if (!gs || !prevLive) continue;
    const remLive = computeLiveSerenityBatchState(
      draft.timers,
      info.enclosId,
      info.gaugeKey,
      gs,
      draft.rates10s,
      nowMs
    );
    gs.fuel = prevLive.liveFuel;
    if (remLive) {
      gs.serMin = remLive.liveMin;
      gs.serMax = remLive.liveMax;
    } else {
      gs.serMin = prevLive.liveMin;
      gs.serMax = prevLive.liveMax;
    }
  }
}

function cloneState(s: EnclosTimersState): EnclosTimersState {
  return JSON.parse(JSON.stringify(s)) as EnclosTimersState;
}

export const EnclosTimersProvider: React.FC<{
  isWorkspaceActive: boolean;
  children: React.ReactNode;
}> = ({ isWorkspaceActive, children }) => {
  const { locale } = useI18n();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const isEn = locale === 'en';

  const [state, setState] = useState<EnclosTimersState>(() => loadInitialState());
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [toast, setToast] = useState<EnclosToast | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isAlarmRinging, setIsAlarmRinging] = useState(false);
  const [alarmBanner, setAlarmBanner] = useState<AlarmBanner | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const phraseGainRef = useRef<GainNode | null>(null);
  const alarmIntervalRef = useRef<number | null>(null);
  const titleBlinkRef = useRef<number | null>(null);
  const activeNotifRef = useRef<Notification | null>(null);
  const alarmSeqRef = useRef<number>(0);
  const baseTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title : 'Élevage.opti'
  );
  const storageErrorShownRef = useRef(false);

  const notify = useCallback(
    (text: string, tone: 'info' | 'success' | 'error' = 'info', canUndo = false) => {
      setToast({ id: Date.now() + Math.random(), text, tone, canUndo });
    },
    []
  );

  // Persist to localStorage with explicit error feedback
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(ENCLOS_STORAGE_KEY, JSON.stringify(state));
        storageErrorShownRef.current = false;
      } catch {
        if (!storageErrorShownRef.current) {
          storageErrorShownRef.current = true;
          notify(
            localeRef.current === 'en'
              ? 'Local save failed (storage full or private browsing).'
              : 'Sauvegarde locale impossible (espace plein ou navigation privée).',
            'error',
            false
          );
        }
      }
    }, 150);
    return () => window.clearTimeout(id);
  }, [state, notify]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const ensureAudioCtx = useCallback(() => {
    try {
      if (!audioCtxRef.current) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (Ctx) audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
    return audioCtxRef.current;
  }, []);

  const playTone = (
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    vol: number,
    type: OscillatorType = 'triangle'
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  };

  const stopPhraseAudio = useCallback(() => {
    const master = phraseGainRef.current;
    if (!master) return;
    phraseGainRef.current = null;
    try {
      const ctx = audioCtxRef.current;
      if (ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
      }
      master.disconnect();
    } catch {
      // Ignore audio cleanup errors
    }
  }, []);

  const closeActiveNotification = useCallback(() => {
    const notif = activeNotifRef.current;
    if (!notif) return;
    activeNotifRef.current = null;
    notif.onclick = null;
    notif.onclose = null;
    try {
      notif.close();
    } catch {
      // Ignore notification close errors
    }
  }, []);

  const playAlarmPhrase = useCallback(
    (mode: AlarmMode, volNorm: number) => {
      const ctx = ensureAudioCtx();
      if (!ctx || volNorm <= 0) return;
      stopPhraseAudio();
      const master = ctx.createGain();
      master.connect(ctx.destination);
      phraseGainRef.current = master;
      const now = ctx.currentTime + 0.02;
      if (mode === 'insistent15') {
        const notes = [880, 1174.66, 880, 1318.51];
        notes.forEach((f, i) => {
          playTone(ctx, master, f, now + i * 0.16, 0.22, volNorm * 0.32, 'sawtooth');
          playTone(ctx, master, f * 0.5, now + i * 0.16, 0.24, volNorm * 0.22, 'triangle');
        });
      } else {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
          playTone(ctx, master, f, now + i * 0.15, 0.58, volNorm * 0.34, 'triangle');
          playTone(ctx, master, f * 2, now + i * 0.15, 0.36, volNorm * 0.11, 'sine');
        });
      }
    },
    [ensureAudioCtx, stopPhraseAudio]
  );

  const stopAlarmSound = useCallback(() => {
    if (alarmIntervalRef.current !== null) {
      window.clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    stopPhraseAudio();
    closeActiveNotification();
    setIsAlarmRinging(false);
    if (titleBlinkRef.current !== null) {
      window.clearInterval(titleBlinkRef.current);
      titleBlinkRef.current = null;
      document.title = baseTitleRef.current;
    }
  }, [closeActiveNotification, stopPhraseAudio]);

  const triggerAlarm = useCallback(
    (title: string, message: string, mode: AlarmMode, vol: number) => {
      const seq = ++alarmSeqRef.current;
      stopAlarmSound();
      const volNorm = clamp(vol, 0, 100) / 100;
      setAlarmBanner({ title, message });

      let flip = false;
      const doneTag = localeRef.current === 'en' ? '[DONE]' : '[FIN]';
      document.title = `${doneTag} ${title}`;
      titleBlinkRef.current = window.setInterval(() => {
        flip = !flip;
        document.title = flip ? `${doneTag} ${title}` : baseTitleRef.current;
      }, 850);

      if (volNorm > 0) {
        setIsAlarmRinging(true);
        playAlarmPhrase(mode, volNorm);

        let elapsed = 0;
        const stepMs = mode === 'insistent15' ? 1300 : 1650;
        const maxMs = mode === 'chime10' ? 10000 : mode === 'insistent15' ? 15000 : Infinity;

        alarmIntervalRef.current = window.setInterval(() => {
          elapsed += stepMs;
          if (elapsed >= maxMs) {
            if (alarmIntervalRef.current !== null) {
              window.clearInterval(alarmIntervalRef.current);
              alarmIntervalRef.current = null;
            }
            setIsAlarmRinging(false);
            return;
          }
          playAlarmPhrase(mode, volNorm);
        }, stepMs);
      }

      try {
        if (!isInIframe() && 'Notification' in window && Notification.permission === 'granted') {
          const notif = new Notification(`Élevage.opti — ${title}`, {
            body: message,
            icon: '/icon-256.png',
            requireInteraction: true,
          });
          activeNotifRef.current = notif;

          // Closing or clicking the Windows notification silences the alarm and dismisses the in-app banner
          // so the user never has to acknowledge two notifications.
          const acknowledgeFromSystemNotif = () => {
            if (alarmSeqRef.current !== seq) return;
            if (activeNotifRef.current === notif) {
              activeNotifRef.current = null;
            }
            notif.onclick = null;
            notif.onclose = null;
            stopAlarmSound();
            setAlarmBanner(null);
          };

          notif.onclick = () => {
            acknowledgeFromSystemNotif();
            try {
              notif.close();
            } catch {
              // Ignore notification close errors
            }
          };
          notif.onclose = () => {
            acknowledgeFromSystemNotif();
          };
        }
      } catch {
        // Ignore notification errors
      }
    },
    [playAlarmPhrase, stopAlarmSound]
  );

  // Clean up intervals on unmount
  useEffect(() => () => stopAlarmSound(), [stopAlarmSound]);

  // 1s global ticker (runs even when user is in Élevage mode!)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setState((prev) => {
        let firedTimer: EnclosTimerItem | null = null;
        const hasPending = prev.timers.some((t) => !t.done && now >= t.endAt);
        if (!hasPending) return prev;
        const nextTimers = prev.timers.map((t) => {
          if (!t.done && now >= t.endAt) {
            if (!firedTimer) firedTimer = t;
            return { ...t, done: true };
          }
          return t;
        });
        if (firedTimer) {
          const ft = firedTimer as EnclosTimerItem;
          window.setTimeout(() => {
            const loc = localeRef.current;
            const locEncName = getLocalizedEnclosName(ft.enclosName, ft.enclosId, loc);
            triggerAlarm(
              `${locEncName} — ${ft.shortLabel}`,
              ft.actionText
                ? `${ft.actionText} (${locEncName})`
                : loc === 'en'
                ? `Your target "${ft.label}" on ${locEncName} is done.`
                : `Votre objectif « ${ft.label} » sur ${locEncName} est terminé.`,
              prev.alarmMode,
              prev.alarmVol
            );
          }, 0);
        }
        return { ...prev, timers: nextTimers };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [triggerAlarm]);

  const mutateWithUndo = useCallback(
    (label: string, mutator: (draft: EnclosTimersState) => void, showToast = true) => {
      setState((prev) => {
        const snap = cloneState(prev);
        const next = cloneState(prev);
        mutator(next);
        setUndoStack((stack) => [...stack.slice(-29), { label, snapshot: snap }]);
        return next;
      });
      if (showToast) notify(label, 'success', true);
    },
    [notify]
  );

  const undo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const last = stack[stack.length - 1];
      setState(last.snapshot);
      notify(
        localeRef.current === 'en' ? `Undone: ${last.label}` : `Annulé : ${last.label}`,
        'info',
        false
      );
      return stack.slice(0, -1);
    });
  }, [notify]);

  // Keyboard shortcuts when Enclos workspace is active: Ctrl+Z and 1..6 to select enclosure
  useEffect(() => {
    if (!isWorkspaceActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (isTyping) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          undo();
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key >= '1' && e.key <= '6') {
        const idx = Number(e.key) - 1;
        setState((prev) =>
          prev.selectedEnclos === idx ? prev : { ...prev, selectedEnclos: idx }
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWorkspaceActive, undoStack.length, undo]);

  const currentEnclos = state.enclos[state.selectedEnclos] || state.enclos[0];

  const d = new Date(nowMs);
  const liveClock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  const activeTimerCount = state.timers.filter((t) => !t.done).length;
  const doneTimerCount = state.timers.filter((t) => t.done).length;

  const buildTimersForGauge = (
    enc: EnclosItem,
    key: GaugeKey,
    kind: 'goal' | 'drop',
    rates10s: [number, number, number, number],
    now: number
  ): EnclosTimerItem[] => {
    const gs = enc.gauges[key];
    const g = GAUGE_MAP[key];

    if (kind === 'drop') {
      const drain = calcDrainMeta(gs.fuel, rates10s);
      if (!drain.curTier || drain.dropSec <= 0) return [];
      const endPrefix = isEn ? 'End' : 'Fin';
      return [
        {
          id: `${now}_${key}_${Math.random().toString(36).slice(2, 6)}`,
          enclosId: enc.id,
          enclosName: enc.name,
          gaugeKey: key,
          kind: 'drop',
          type: 'drop',
          shortLabel: `${endPrefix} ${drain.curTier.code} (${getGaugeShortLabel(key, locale)})`,
          label: `${endPrefix} ${drain.curTier.code} (${getGaugeLabel(key, locale)})`,
          color: drain.curTier.color,
          tierCode: drain.curTier.code,
          startFuel: gs.fuel,
          targetFuel: drain.curTier.min,
          segments: [{ ratePerSec: drain.ratePerSec, pts: drain.ptsInCur, sec: drain.ptsInCur / drain.ratePerSec }],
          startAt: now,
          endAt: now + Math.round(drain.dropSec * 1000),
          done: false,
        },
      ];
    }

    if (g.type === 'ser') {
      const plan = computeSerenityPlan(key, gs, rates10s, state.serSafetyMargin, locale);
      if (
        plan.wrongDir ||
        plan.straddleWrongSide ||
        plan.hasInZoneMounts ||
        plan.waves.length === 0 ||
        !plan.allOk
      ) {
        return [];
      }
      const batchId = `${now}_${key}_${Math.random().toString(36).slice(2, 6)}`;
      const waveCount = plan.waves.length;
      const gShort = getGaugeShortLabel(key, locale);
      const gLabel = getGaugeLabel(key, locale);
      return plan.waves
        .filter((w) => w.cumSec > 0)
        .map((w) => ({
          id: `${batchId}_w${w.index}`,
          enclosId: enc.id,
          enclosName: enc.name,
          gaugeKey: key,
          kind: 'goal' as const,
          type: 'ser' as const,
          shortLabel: waveCount > 1 ? `${gShort} (${w.index}/${waveCount})` : gShort,
          label:
            waveCount > 1
              ? `${isEn ? 'Wave' : 'Vague'} ${w.index}/${waveCount} · ${w.actionText}`
              : `${gLabel} · ${w.actionText}`,
          color: g.color,
          startFuel: gs.fuel,
          targetFuel: w.fuelLeft,
          segments: w.segments,
          startAt: now,
          endAt: now + Math.round(w.cumSec * 1000),
          done: false,
          startVal: w.trackStart,
          targetVal: w.trackTarget,
          dir: plan.dir,
          batchId,
          waveIndex: w.index,
          waveCount,
          actionText: w.actionText,
          mood: w.mood,
          drainMode: gs.mode,
          batchInitMin: plan.serMin,
          batchInitMax: plan.serMax,
          waveInitMin: w.initMin,
          waveInitMax: w.initMax,
        }));
    }

    const calc = computeGaugePointsNeeded(key, gs);
    if (calc.wrongDir || calc.needed <= 0) return [];
    const sim = simulatePoints(gs.fuel, calc.needed, gs.mode, rates10s);
    if (!sim.ok || sim.totalSec <= 0) return [];

    const gShort = getGaugeShortLabel(key, locale);
    const gLabel = getGaugeLabel(key, locale);
    const base = {
      id: `${now}_${key}_${Math.random().toString(36).slice(2, 6)}`,
      enclosId: enc.id,
      enclosName: enc.name,
      gaugeKey: key,
      kind: 'goal' as const,
      type: g.type,
      shortLabel: gShort,
      color: g.color,
      startFuel: gs.fuel,
      targetFuel: sim.fuelLeft,
      segments: sim.segments,
      startAt: now,
      endAt: now + Math.round(sim.totalSec * 1000),
      done: false,
    };

    if (g.type === 'stat') {
      return [
        {
          ...base,
          label: `${gLabel} → ${isEn ? '20,000' : '20 000'}`,
          startVal: gs.statCur ?? 0,
          targetVal: MAX_STAT,
        },
      ];
    }
    return [
      {
        ...base,
        label: `XP → ${isEn ? 'Lv.' : 'Nv.'} ${gs.xpTarget ?? 50}`,
        xpStartTotal: calc.curTotalXp,
        xpTargetTotal: calc.tgtTotalXp,
        xpTargetLvl: gs.xpTarget ?? 50,
      },
    ];
  };

  const value: EnclosTimersContextValue = {
    state,
    currentEnclos,
    nowMs,
    liveClock,
    activeTimerCount,
    doneTimerCount,
    isAlarmRinging,
    alarmBanner,
    toast,
    canUndo: undoStack.length > 0,
    lastUndoLabel: undoStack.length > 0 ? undoStack[undoStack.length - 1].label : null,
    inIframe: isInIframe(),
    notifPerm,
    undo,
    dismissToast: () => setToast(null),
    selectEnclos: (idx) =>
      setState((prev) => ({ ...prev, selectedEnclos: clamp(idx, 0, 5) })),
    renameEnclos: (idx, name) => {
      const clean = name.trim().slice(0, 32);
      if (!clean) return;
      mutateWithUndo(
        isEn ? `Paddock ${idx + 1} renamed` : `Enclos ${idx + 1} renommé`,
        (draft) => {
          draft.enclos[idx].name = clean;
          draft.timers.forEach((t) => {
            if (t.enclosId === idx) t.enclosName = clean;
          });
        }
      );
    },
    toggleGauge: (key) => {
      const enc = currentEnclos;
      const isRemoving = enc.active.includes(key);
      let evicted: GaugeKey | null = null;

      if (!isRemoving) {
        let next = [...enc.active];
        if (key === 'serNeg') next = next.filter((k) => k !== 'serPos');
        if (key === 'serPos') next = next.filter((k) => k !== 'serNeg');
        if (next.length >= 2) evicted = next[0];
      }

      const keyLabel = getGaugeLabel(key, locale);
      const evictedLabel = evicted ? getGaugeLabel(evicted, locale) : '';
      const msg = isRemoving
        ? isEn
          ? `${keyLabel} disabled`
          : `${keyLabel} désactivée`
        : evicted
        ? isEn
          ? `${evictedLabel} replaced by ${keyLabel}`
          : `${evictedLabel} remplacée par ${keyLabel}`
        : isEn
        ? `${keyLabel} enabled`
        : `${keyLabel} activée`;

      mutateWithUndo(msg, (draft) => {
        const targetEnc = draft.enclos[draft.selectedEnclos];
        if (targetEnc.active.includes(key)) {
          targetEnc.active = targetEnc.active.filter((k) => k !== key);
        } else {
          if (key === 'serNeg') {
            targetEnc.active = targetEnc.active.filter((k) => k !== 'serPos');
          }
          if (key === 'serPos') {
            targetEnc.active = targetEnc.active.filter((k) => k !== 'serNeg');
          }
          if (targetEnc.active.length >= 2) targetEnc.active.shift();
          targetEnc.active.push(key);
          if (key === 'serNeg' || key === 'serPos') {
            const gs = targetEnc.gauges[key];
            const plan = computeSerenityPlan(key, gs, draft.rates10s, draft.serSafetyMargin, locale);
            if (
              typeof gs.serMin !== 'number' ||
              typeof gs.serMax !== 'number' ||
              plan.wrongDir ||
              plan.hasInZoneMounts
            ) {
              const def = createDefaultGaugeState(key);
              gs.serMin = def.serMin;
              gs.serMax = def.serMax;
              gs.serZone = def.serZone;
            }
          }
        }
      });
    },
    applyCombo: (keys) => {
      const labels = keys.map((k) => getGaugeShortLabel(k, locale)).join(' + ');
      mutateWithUndo(
        isEn ? `Combo ${labels} enabled` : `Combo ${labels} activé`,
        (draft) => {
          const targetEnc = draft.enclos[draft.selectedEnclos];
          targetEnc.active = keys.slice(0, 2);
          for (const key of targetEnc.active) {
            if (key === 'serNeg' || key === 'serPos') {
              const gs = targetEnc.gauges[key];
              const plan = computeSerenityPlan(key, gs, draft.rates10s, draft.serSafetyMargin, locale);
              if (
                typeof gs.serMin !== 'number' ||
                typeof gs.serMax !== 'number' ||
                plan.wrongDir ||
                plan.hasInZoneMounts
              ) {
                const def = createDefaultGaugeState(key);
                gs.serMin = def.serMin;
                gs.serMax = def.serMax;
                gs.serZone = def.serZone;
              }
            }
          }
        }
      );
    },
    updateGaugeFuel: (key, fuel) => {
      setState((prev) => {
        const next = cloneState(prev);
        next.enclos[next.selectedEnclos].gauges[key].fuel = clamp(
          Math.round(fuel),
          0,
          MAX_FUEL
        );
        return next;
      });
    },
    updateGaugeMode: (key, mode) => {
      setState((prev) => {
        const next = cloneState(prev);
        next.enclos[next.selectedEnclos].gauges[key].mode = mode;
        return next;
      });
    },
    updateStatCur: (key, val) => {
      setState((prev) => {
        const next = cloneState(prev);
        next.enclos[next.selectedEnclos].gauges[key].statCur = clamp(
          Math.round(val),
          0,
          MAX_STAT
        );
        return next;
      });
    },
    updateSer: (key, field, val) => {
      setState((prev) => {
        const next = cloneState(prev);
        const gs = next.enclos[next.selectedEnclos].gauges[key];
        const clamped = clamp(Math.round(val), -5000, 5000);
        gs[field] = clamped;
        if (field === 'serCur') {
          gs.serMin = clamped;
          gs.serMax = clamped;
        }
        return next;
      });
    },
    setSerRange: (key, serMin, serMax) => {
      setState((prev) => {
        const next = cloneState(prev);
        const gs = next.enclos[next.selectedEnclos].gauges[key];
        const a = clamp(Math.round(serMin), -5000, 5000);
        const b = clamp(Math.round(serMax), -5000, 5000);
        gs.serMin = Math.min(a, b);
        gs.serMax = Math.max(a, b);
        return next;
      });
    },
    rebaseSerenityBatch: (key, nextMin, nextMax, nextFuel, relaunch = false) => {
      ensureAudioCtx();
      const now = Date.now();
      const msg = relaunch
        ? isEn
          ? `Batch recalculated (${getGaugeShortLabel(key, locale)})`
          : `Lot recalculé (${getGaugeShortLabel(key, locale)})`
        : isEn
        ? 'Batch updated'
        : 'Lot actualisé';
      mutateWithUndo(msg, (draft) => {
        const encId = draft.selectedEnclos;
        const enc = draft.enclos[encId];
        const gs = enc.gauges[key];
        const clampedA = clamp(Math.round(nextMin), -5000, 5000);
        const clampedB = clamp(Math.round(nextMax), -5000, 5000);
        gs.serMin = Math.min(clampedA, clampedB);
        gs.serMax = Math.max(clampedA, clampedB);
        if (typeof nextFuel === 'number') {
          gs.fuel = clamp(Math.round(nextFuel), 0, MAX_FUEL);
        }
        draft.timers = draft.timers.filter(
          (t) =>
            !(
              t.enclosId === encId &&
              t.kind === 'goal' &&
              (t.gaugeKey === 'serNeg' || t.gaugeKey === 'serPos')
            )
        );
        if (relaunch) {
          const created = buildTimersForGauge(enc, key, 'goal', draft.rates10s, now);
          draft.timers.push(...created);
        }
      });
    },
    acknowledgeSerWave: (id) => {
      const target = state.timers.find((t) => t.id === id);
      if (!target) return;
      const now = Date.now();
      mutateWithUndo(
        target.waveCount && target.waveCount > 1 && target.waveIndex
          ? isEn
            ? `Wave ${target.waveIndex}/${target.waveCount} removed`
            : `Vague ${target.waveIndex}/${target.waveCount} retirée`
          : isEn
          ? `Wave removed (${target.shortLabel})`
          : `Vague retirée (${target.shortLabel})`,
        (draft) => {
          const enc = draft.enclos[target.enclosId];
          const gs = enc?.gauges[target.gaugeKey];
          const prevLive = gs
            ? computeLiveSerenityBatchState(
                draft.timers,
                target.enclosId,
                target.gaugeKey,
                gs,
                draft.rates10s,
                now
              )
            : null;
          draft.timers = draft.timers.filter((t) => t.id !== id);
          if (gs && prevLive) {
            const remLive = computeLiveSerenityBatchState(
              draft.timers,
              target.enclosId,
              target.gaugeKey,
              gs,
              draft.rates10s,
              now
            );
            gs.fuel = prevLive.liveFuel;
            if (remLive) {
              gs.serMin = remLive.liveMin;
              gs.serMax = remLive.liveMax;
            } else {
              gs.serMin = prevLive.liveMin;
              gs.serMax = prevLive.liveMax;
            }
          }
        }
      );
    },
    selectSerZone: (key, zone) => {
      const gs = currentEnclos.gauges[key];
      const now = Date.now();
      const liveBatch = computeLiveSerenityBatchState(
        state.timers,
        currentEnclos.id,
        key,
        gs,
        state.rates10s,
        now
      );
      const rawA = liveBatch ? liveBatch.liveMin : gs.serMin ?? gs.serCur ?? 0;
      const rawB = liveBatch ? liveBatch.liveMax : gs.serMax ?? gs.serCur ?? 0;
      const serMin = clamp(Math.round(Math.min(rawA, rawB)), -5000, 5000);
      const serMax = clamp(Math.round(Math.max(rawA, rawB)), -5000, 5000);
      const recommended = recommendSerenityGauge(serMin, serMax, zone);
      const shouldSwitch = recommended !== key && (key === 'serNeg' || key === 'serPos');

      if (shouldSwitch || liveBatch) {
        const msg = shouldSwitch
          ? isEn
            ? `Zone ${SER_ZONE_META[zone].shortLabel} · Switched to ${getGaugeLabel(recommended, locale)}`
            : `Zone ${SER_ZONE_META[zone].shortLabel} · Basculé sur ${getGaugeLabel(recommended, locale)}`
          : isEn
          ? `Zone ${SER_ZONE_META[zone].shortLabel} · Batch updated`
          : `Zone ${SER_ZONE_META[zone].shortLabel} · Lot actualisé`;
        mutateWithUndo(msg, (draft) => {
          const enc = draft.enclos[draft.selectedEnclos];
          const src = enc.gauges[key];
          if (liveBatch) {
            src.fuel = liveBatch.liveFuel;
            draft.timers = draft.timers.filter(
              (t) =>
                !(
                  t.enclosId === enc.id &&
                  t.kind === 'goal' &&
                  (t.gaugeKey === 'serNeg' || t.gaugeKey === 'serPos')
                )
            );
          }
          if (shouldSwitch) {
            const dst = enc.gauges[recommended];
            dst.serMin = serMin;
            dst.serMax = serMax;
            dst.serCur = src.serCur;
            dst.serZone = zone;
            const srcDef = createDefaultGaugeState(key);
            src.serMin = srcDef.serMin;
            src.serMax = srcDef.serMax;
            src.serZone = srcDef.serZone;
            enc.active = enc.active.map((k) => (k === key ? recommended : k));
          } else {
            src.serMin = serMin;
            src.serMax = serMax;
            src.serZone = zone;
          }
        });
      } else {
        setState((prev) => {
          const next = cloneState(prev);
          const targetGs = next.enclos[next.selectedEnclos].gauges[key];
          targetGs.serMin = serMin;
          targetGs.serMax = serMax;
          targetGs.serZone = zone;
          return next;
        });
      }
    },
    applySerBatchTrim: (key, field, val, label) => {
      mutateWithUndo(label, (draft) => {
        const gs = draft.enclos[draft.selectedEnclos].gauges[key];
        const rawA = gs.serMin ?? gs.serCur ?? 0;
        const rawB = gs.serMax ?? gs.serCur ?? 0;
        let lo = clamp(Math.round(Math.min(rawA, rawB)), -5000, 5000);
        let hi = clamp(Math.round(Math.max(rawA, rawB)), -5000, 5000);
        const clamped = clamp(Math.round(val), -5000, 5000);
        if (field === 'serMax') {
          hi = clamped;
          if (lo > hi) lo = hi;
        } else {
          lo = clamped;
          if (hi < lo) hi = lo;
        }
        gs.serMin = lo;
        gs.serMax = hi;
      });
    },
    updateXp: (field, val) => {
      setState((prev) => {
        const next = cloneState(prev);
        const gs = next.enclos[next.selectedEnclos].gauges.xp;
        if (field === 'xpLevel') {
          gs.xpLevel = clamp(Math.round(val), 1, 199);
          if ((gs.xpTarget ?? 50) <= gs.xpLevel) {
            gs.xpTarget = Math.min(200, gs.xpLevel + 1);
          }
        } else if (field === 'xpPct') {
          gs.xpPct = clamp(Math.round(val), 0, 99);
        } else {
          const minTgt = Math.min(200, (gs.xpLevel ?? 1) + 1);
          gs.xpTarget = clamp(Math.round(val), minTgt, 200);
        }
        return next;
      });
    },
    flipSerenityGauge: (fromKey, overrideRange) => {
      const other: GaugeKey = fromKey === 'serPos' ? 'serNeg' : 'serPos';
      const activeEnc = state.enclos[state.selectedEnclos];
      if (!activeEnc.active.includes(fromKey)) {
        const fallbackIdx = state.enclos.findIndex((e) => e.active.includes(other));
        if (fallbackIdx === -1) return;
        setState((prev) => ({ ...prev, selectedEnclos: fallbackIdx }));
        const encName = getLocalizedEnclosName(state.enclos[fallbackIdx].name, fallbackIdx, locale);
        notify(
          isEn
            ? `Switched to ${encName} (${getGaugeLabel(other, locale)})`
            : `Basculé sur ${encName} (${getGaugeLabel(other, locale)})`,
          'info',
          false
        );
        return;
      }
      mutateWithUndo(
        isEn
          ? `Switched to ${getGaugeLabel(other, locale)}`
          : `Basculé sur ${getGaugeLabel(other, locale)}`,
        (draft) => {
        const enc = draft.enclos[draft.selectedEnclos];
        const curGs = enc.gauges[fromKey];
        const nextMin = overrideRange
          ? clamp(Math.round(Math.min(overrideRange.min, overrideRange.max)), -5000, 5000)
          : curGs.serMin;
        const nextMax = overrideRange
          ? clamp(Math.round(Math.max(overrideRange.min, overrideRange.max)), -5000, 5000)
          : curGs.serMax;
        if (overrideRange) {
          draft.timers = draft.timers.filter(
            (t) =>
              !(
                t.enclosId === enc.id &&
                t.kind === 'goal' &&
                (t.gaugeKey === 'serNeg' || t.gaugeKey === 'serPos')
              )
          );
        }
        enc.gauges[other].serCur = curGs.serCur;
        enc.gauges[other].serMin = nextMin;
        enc.gauges[other].serMax = nextMax;
        enc.gauges[other].serZone = curGs.serZone;
        const fromDef = createDefaultGaugeState(fromKey);
        curGs.serMin = fromDef.serMin;
        curGs.serMax = fromDef.serMax;
        curGs.serZone = fromDef.serZone;
        enc.active = enc.active.map((k) => (k === fromKey ? other : k));
      });
    },
    setMassScope: (scope) => setState((prev) => ({ ...prev, massScope: scope })),
    applyMassFuel: (mode, value) => {
      const scopeLabel =
        state.massScope === 'all'
          ? isEn
            ? 'all gauges (6 paddocks)'
            : 'toutes les jauges (6 enclos)'
          : isEn
          ? 'active gauges (6 paddocks)'
          : 'jauges actives (6 enclos)';
      const actionLabel =
        mode === 'add'
          ? isEn
            ? `+${fmtNum(value, locale)} fuel on ${scopeLabel}`
            : `+${fmtNum(value, locale)} carburant sur ${scopeLabel}`
          : isEn
          ? `Fuel set to ${fmtNum(value, locale)} on ${scopeLabel}`
          : `Carburant fixé à ${fmtNum(value, locale)} sur ${scopeLabel}`;
      mutateWithUndo(actionLabel, (draft) => {
        draft.enclos.forEach((enc) => {
          const keys =
            draft.massScope === 'active' ? enc.active : GAUGE_DEFS.map((g) => g.key);
          keys.forEach((k) => {
            enc.gauges[k].fuel =
              mode === 'add'
                ? clamp(enc.gauges[k].fuel + value, 0, MAX_FUEL)
                : clamp(value, 0, MAX_FUEL);
          });
        });
      });
    },
    startTimer: (key, kind) => {
      ensureAudioCtx();
      const now = Date.now();
      const created = buildTimersForGauge(currentEnclos, key, kind, state.rates10s, now);
      if (created.length === 0) return;
      const isSerGoal = kind === 'goal' && (key === 'serNeg' || key === 'serPos');
      const replaced = state.timers.some(
        (t) =>
          t.enclosId === currentEnclos.id &&
          t.kind === kind &&
          (isSerGoal ? t.gaugeKey === 'serNeg' || t.gaugeKey === 'serPos' : t.gaugeKey === key)
      );
      const first = created[0];
      const label =
        created.length > 1
          ? isEn
            ? `${created.length} waves started (${getGaugeShortLabel(key, locale)})`
            : `${created.length} vagues lancées (${getGaugeShortLabel(key, locale)})`
          : replaced
          ? isEn
            ? `Timer replaced: ${first.label}`
            : `Timer remplacé : ${first.label}`
          : isEn
          ? `Timer started: ${first.label}`
          : `Timer lancé : ${first.label}`;
      mutateWithUndo(label, (draft) => {
        draft.timers = draft.timers.filter(
          (t) =>
            !(
              t.enclosId === currentEnclos.id &&
              t.kind === kind &&
              (isSerGoal ? t.gaugeKey === 'serNeg' || t.gaugeKey === 'serPos' : t.gaugeKey === key)
            )
        );
        draft.timers.push(...created);
      });
    },
    startBothActiveGoalTimers: () => {
      ensureAudioCtx();
      const now = Date.now();
      const created = sortGaugeKeys(currentEnclos.active).flatMap((k) =>
        buildTimersForGauge(currentEnclos, k, 'goal', state.rates10s, now)
      );
      if (created.length === 0) return;
      const locEncName = getLocalizedEnclosName(currentEnclos.name, currentEnclos.id, locale);
      mutateWithUndo(
        isEn
          ? `${created.length} timer${created.length > 1 ? 's' : ''} started (${locEncName})`
          : `${created.length} timer${created.length > 1 ? 's' : ''} lancé${created.length > 1 ? 's' : ''} (${locEncName})`,
        (draft) => {
          created.forEach((timerObj) => {
            const isSerGoal = timerObj.gaugeKey === 'serNeg' || timerObj.gaugeKey === 'serPos';
            draft.timers = draft.timers.filter(
              (t) =>
                !(
                  t.enclosId === timerObj.enclosId &&
                  t.kind === 'goal' &&
                  (isSerGoal
                    ? t.gaugeKey === 'serNeg' || t.gaugeKey === 'serPos'
                    : t.gaugeKey === timerObj.gaugeKey)
                )
            );
          });
          draft.timers.push(...created);
        }
      );
    },
    deleteTimer: (id) => {
      const target = state.timers.find((t) => t.id === id);
      const now = Date.now();
      mutateWithUndo(
        isEn
          ? `Timer deleted${target ? ` (${target.shortLabel})` : ''}`
          : `Timer supprimé${target ? ` (${target.shortLabel})` : ''}`,
        (draft) => {
        const enc = target ? draft.enclos[target.enclosId] : undefined;
        const gs = enc && target ? enc.gauges[target.gaugeKey] : undefined;
        const prevLive =
          target && target.type === 'ser' && target.kind === 'goal' && target.done && gs
            ? computeLiveSerenityBatchState(
                draft.timers,
                target.enclosId,
                target.gaugeKey,
                gs,
                draft.rates10s,
                now
              )
            : null;
        draft.timers = draft.timers.filter((t) => t.id !== id);
        if (gs && prevLive && target) {
          const remLive = computeLiveSerenityBatchState(
            draft.timers,
            target.enclosId,
            target.gaugeKey,
            gs,
            draft.rates10s,
            now
          );
          gs.fuel = prevLive.liveFuel;
          if (remLive) {
            gs.serMin = remLive.liveMin;
            gs.serMax = remLive.liveMax;
          } else {
            gs.serMin = prevLive.liveMin;
            gs.serMax = prevLive.liveMax;
          }
        }
      });
    },
    clearDoneTimers: () => {
      if (doneTimerCount === 0) return;
      const now = Date.now();
      mutateWithUndo(isEn ? 'Finished timers cleared' : 'Timers terminés effacés', (draft) => {
        clearDoneTimersInState(draft, now);
      });
    },
    setAlarmMode: (alarmMode) => setState((prev) => ({ ...prev, alarmMode })),
    setAlarmVol: (alarmVol) =>
      setState((prev) => ({ ...prev, alarmVol: clamp(alarmVol, 0, 100) })),
    setSerSafetyMargin: (serSafetyMargin) =>
      setState((prev) => ({
        ...prev,
        serSafetyMargin: clamp(Math.round(serSafetyMargin), 0, 500),
      })),
    testAlarm: () => {
      ensureAudioCtx();
      triggerAlarm(
        isEn ? 'Alarm test' : "Test d'alarme",
        isEn
          ? 'The sound alarm and visual alert are working properly.'
          : "L'alarme sonore et l'alerte visuelle fonctionnent correctement.",
        state.alarmMode,
        state.alarmVol
      );
    },
    stopAlarmSound,
    dismissAlarmBanner: () => {
      stopAlarmSound();
      setAlarmBanner(null);
    },
    requestNotifications: async () => {
      if (isInIframe() || !('Notification' in window) || Notification.permission === 'denied') {
        return 'modal';
      }
      if (Notification.permission === 'granted') {
        new Notification('Élevage.opti', {
          body: isEn ? 'System notifications are active.' : 'Les notifications système sont actives.',
          icon: '/icon-256.png',
        });
        return 'done';
      }
      try {
        const perm = await Notification.requestPermission();
        setNotifPerm(perm);
      } catch {
        // ignore
      }
      return 'done';
    },
    resetAll: () => {
      stopAlarmSound();
      setAlarmBanner(null);
      mutateWithUndo(
        isEn ? 'All paddocks reset' : 'Tous les enclos réinitialisés',
        (draft) => {
        const def = createDefaultEnclosState();
        draft.selectedEnclos = def.selectedEnclos;
        draft.massScope = def.massScope;
        draft.rates10s = def.rates10s;
        draft.alarmMode = def.alarmMode;
        draft.alarmVol = def.alarmVol;
        draft.serSafetyMargin = def.serSafetyMargin;
        draft.enclos = def.enclos;
        draft.timers = def.timers;
      });
    },
  };

  return (
    <EnclosTimersContext.Provider value={value}>
      {children}
    </EnclosTimersContext.Provider>
  );
};

export function useEnclosTimers(): EnclosTimersContextValue {
  const ctx = useContext(EnclosTimersContext);
  if (!ctx) {
    throw new Error('useEnclosTimers must be used inside EnclosTimersProvider');
  }
  return ctx;
}
