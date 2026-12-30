import React, { useEffect, useRef } from 'react';
import { Crown, Sparkles, Trophy } from 'lucide-react';
import { CelebrationEvent } from '../../store/useBreedingStore';

interface ConfettiOverlayProps {
  celebration: CelebrationEvent | null;
  onDismiss: () => void;
}

type ParticleShape = 'rect' | 'diamond' | 'spark' | 'star';

interface ConfettiParticle {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  w: number;
  h: number;
  color: string;
  shape: ParticleShape;
  angle: number;
  spin: number;
  tilt: number;
  tiltSpeed: number;
  flutterPhase: number;
  flutterAmp: number;
  twinkle: boolean;
  trail: boolean;
  age: number;
  life: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  age: number;
  life: number;
}

const MAX_PARTICLES = 320;

const MOUNT_BASE_PALETTE = ['#f5b82e', '#34d399', '#f4f4f5'];
const ACHIEVEMENT_BASE_PALETTE = [
  '#f5b82e',
  '#fde047',
  '#34d399',
  '#38bdf8',
  '#f4f4f5',
];
const SPECIES_FINALE_PALETTE = [
  '#f5b82e',
  '#fde047',
  '#fef3c7',
  '#34d399',
  '#a7f3d0',
  '#a78bfa',
  '#f4f4f5',
];

/**
 * Lifts dark mount coat colors (e.g. Ebene, Indigo) so every confetti piece
 * remains crisp and legible on the #0c0d10 console canvas.
 */
export function ensureVibrantOnDark(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return '#f5b82e';
  const raw = match[1];
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  if (luminance >= 0.34) return `#${raw}`;

  const mix = Math.min(0.65, (0.42 - luminance) * 1.6);
  const nr = Math.round(r + (244 - r) * mix);
  const ng = Math.round(g + (244 - g) * mix);
  const nb = Math.round(b + (245 - b) * mix);
  return `#${nr.toString(16).padStart(2, '0')}${ng
    .toString(16)
    .padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clampOrigin(
  anchor: { x: number; y: number } | undefined,
  width: number,
  height: number
): { x: number; y: number } {
  if (!anchor) {
    return { x: width * 0.5, y: height * 0.45 };
  }
  return {
    x: Math.max(28, Math.min(width - 28, anchor.x)),
    y: Math.max(36, Math.min(height - 24, anchor.y)),
  };
}

function computeEdgeTiltDeg(originX: number, width: number): number {
  if (width <= 0) return 0;
  const ratio = originX / width;
  if (ratio > 0.78) return -18;
  if (ratio < 0.22) return 18;
  return 0;
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, outerR: number, innerR: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function createBurstParticles(opts: {
  count: number;
  originX: number;
  originY: number;
  originJitterX: number;
  originJitterY: number;
  angleMinDeg: number;
  angleMaxDeg: number;
  speedMin: number;
  speedMax: number;
  gravity: number;
  drag: number;
  lifeMin: number;
  lifeMax: number;
  scale: number;
  palette: string[];
  shapes?: readonly ParticleShape[];
  twinkle?: boolean;
  trail?: boolean;
}): ConfettiParticle[] {
  const out: ConfettiParticle[] = [];
  const shapes = opts.shapes ?? (['rect', 'rect', 'diamond', 'spark'] as const);

  for (let i = 0; i < opts.count; i++) {
    const rad = (randomBetween(opts.angleMinDeg, opts.angleMaxDeg) * Math.PI) / 180;
    const speed = randomBetween(opts.speedMin, opts.speedMax);
    const shape = pickRandom(shapes);
    const baseSize = randomBetween(5.5, 9.5) * opts.scale;
    const px = opts.originX + randomBetween(-opts.originJitterX, opts.originJitterX);
    const py = opts.originY + randomBetween(-opts.originJitterY, opts.originJitterY);

    out.push({
      x: px,
      y: py,
      prevX: px,
      prevY: py,
      vx: Math.cos(rad) * speed,
      vy: Math.sin(rad) * speed,
      gravity: opts.gravity,
      drag: opts.drag,
      w: shape === 'spark' ? baseSize * 0.55 : baseSize,
      h: shape === 'rect' ? baseSize * randomBetween(0.45, 0.72) : baseSize * 0.85,
      color: pickRandom(opts.palette),
      shape,
      angle: randomBetween(0, Math.PI * 2),
      spin: randomBetween(-9, 9),
      tilt: randomBetween(0, Math.PI * 2),
      tiltSpeed: randomBetween(5, 11),
      flutterPhase: randomBetween(0, Math.PI * 2),
      flutterAmp: randomBetween(14, 34),
      twinkle: !!opts.twinkle && (shape === 'star' || shape === 'spark'),
      trail: !!opts.trail && (shape === 'spark' || shape === 'star'),
      age: 0,
      life: randomBetween(opts.lifeMin, opts.lifeMax),
    });
  }

  return out;
}

function buildPalette(celebration: CelebrationEvent): string[] {
  const base =
    celebration.kind === 'species'
      ? SPECIES_FINALE_PALETTE
      : celebration.kind === 'achievement'
      ? ACHIEVEMENT_BASE_PALETTE
      : MOUNT_BASE_PALETTE;
  const lifted = celebration.accentColors.map(ensureVibrantOnDark);
  return Array.from(new Set([...lifted, ...base]));
}

export const ConfettiOverlay: React.FC<ConfettiOverlayProps> = ({
  celebration,
  onDismiss,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ConfettiParticle[]>([]);
  const ringsRef = useRef<ShockwaveRing[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const waveTimersRef = useRef<number[]>([]);
  const reducedMotionRef = useRef(false);

  const [prefersReducedMotion, setPrefersReducedMotion] = React.useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    reducedMotionRef.current = prefersReducedMotion;
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!celebration) return;
    const durationMs =
      celebration.kind === 'species'
        ? 4400
        : celebration.kind === 'achievement'
        ? 2900
        : 1900;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [celebration, onDismiss]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    syncSize();
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  useEffect(() => {
    if (!celebration || reducedMotionRef.current) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = buildPalette(celebration);
    const origin = clampOrigin(celebration.anchor, width, height);
    const edgeTilt = computeEdgeTiltDeg(origin.x, width);
    const speedScale = Math.max(0.75, Math.min(1, width / 960));

    const appendParticles = (batch: ConfettiParticle[]) => {
      const merged = particlesRef.current.concat(batch);
      particlesRef.current =
        merged.length > MAX_PARTICLES
          ? merged.slice(merged.length - MAX_PARTICLES)
          : merged;
    };

    const ensureLoop = () => {
      if (rafRef.current !== null) return;
      lastTimeRef.current = performance.now();

      const tick = (now: number) => {
        const dt = Math.min((now - lastTimeRef.current) / 1000, 0.05);
        lastTimeRef.current = now;

        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);

        if (!document.hidden) {
          const aliveRings: ShockwaveRing[] = [];
          for (const ring of ringsRef.current) {
            ring.age += dt;
            if (ring.age >= ring.life) continue;
            const t = ring.age / ring.life;
            const eased = 1 - Math.pow(1 - t, 3);
            const radius = 8 + (ring.maxRadius - 8) * eased;
            const alpha = Math.max(0, (1 - t) * 0.85);

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = ring.color;
            ctx.lineWidth = Math.max(1, ring.lineWidth * (1 - t * 0.6));
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            aliveRings.push(ring);
          }
          ringsRef.current = aliveRings;

          const alive: ConfettiParticle[] = [];

          for (const p of particlesRef.current) {
            p.age += dt;
            if (p.age >= p.life || p.y > h + 40) continue;

            p.prevX = p.x;
            p.prevY = p.y;

            const damp = Math.exp(-p.drag * dt);
            p.vx *= damp;
            p.vy = p.vy * damp + p.gravity * dt;

            p.x +=
              (p.vx + Math.sin(p.age * 7 + p.flutterPhase) * p.flutterAmp) * dt;
            p.y += p.vy * dt;
            p.angle += p.spin * dt;
            p.tilt += p.tiltSpeed * dt;

            const progress = p.age / p.life;
            let alpha =
              progress < 0.62
                ? 1
                : Math.max(0, 1 - (progress - 0.62) / 0.38);

            if (p.twinkle) {
              alpha *= 0.6 + 0.4 * Math.sin(p.age * 20 + p.flutterPhase);
            }

            if (p.trail && p.age > 0.02) {
              ctx.save();
              ctx.globalAlpha = alpha * 0.38;
              ctx.strokeStyle = p.color;
              ctx.lineWidth = Math.max(1.2, p.w * 0.32);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(p.prevX, p.prevY);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.fillStyle = p.color;

            if (p.shape === 'rect') {
              const scaleY = 0.35 + 0.65 * Math.abs(Math.cos(p.tilt));
              ctx.fillRect(-p.w / 2, (-p.h * scaleY) / 2, p.w, p.h * scaleY);
            } else if (p.shape === 'diamond') {
              const s = p.w * 0.55;
              const scaleX = 0.45 + 0.55 * Math.abs(Math.cos(p.tilt));
              ctx.beginPath();
              ctx.moveTo(0, -s);
              ctx.lineTo(s * scaleX, 0);
              ctx.lineTo(0, s);
              ctx.lineTo(-s * scaleX, 0);
              ctx.closePath();
              ctx.fill();
            } else if (p.shape === 'star') {
              const pulse = 0.75 + 0.25 * Math.abs(Math.cos(p.tilt));
              drawFourPointStar(ctx, p.w * 0.72 * pulse, p.w * 0.24 * pulse);
            } else {
              ctx.beginPath();
              ctx.arc(0, 0, p.w * 0.48, 0, Math.PI * 2);
              ctx.fill();
            }

            ctx.restore();
            alive.push(p);
          }

          particlesRef.current = alive;
        }

        if (particlesRef.current.length > 0 || ringsRef.current.length > 0) {
          rafRef.current = window.requestAnimationFrame(tick);
        } else {
          ctx.clearRect(0, 0, w, h);
          rafRef.current = null;
        }
      };

      rafRef.current = window.requestAnimationFrame(tick);
    };

    if (celebration.kind === 'mount') {
      appendParticles(
        createBurstParticles({
          count: 26,
          originX: origin.x,
          originY: origin.y,
          originJitterX: 12,
          originJitterY: 6,
          angleMinDeg: -135 + edgeTilt,
          angleMaxDeg: -45 + edgeTilt,
          speedMin: 155 * speedScale,
          speedMax: 295 * speedScale,
          gravity: 520,
          drag: 2.5,
          lifeMin: 0.72,
          lifeMax: 1.05,
          scale: 0.88,
          palette,
        })
      );
      ensureLoop();
    } else if (celebration.kind === 'achievement') {
      // Slightly boosted full-generation achievement burst anchored at the button
      const mainPlume = createBurstParticles({
        count: 60,
        originX: origin.x,
        originY: origin.y,
        originJitterX: 20,
        originJitterY: 12,
        angleMinDeg: -158 + edgeTilt,
        angleMaxDeg: -22 + edgeTilt,
        speedMin: 280 * speedScale,
        speedMax: 590 * speedScale,
        gravity: 540,
        drag: 1.82,
        lifeMin: 1.45,
        lifeMax: 2.15,
        scale: 1.18,
        palette,
      });

      const radialRing = createBurstParticles({
        count: 30,
        originX: origin.x,
        originY: origin.y,
        originJitterX: 12,
        originJitterY: 12,
        angleMinDeg: -180,
        angleMaxDeg: 180,
        speedMin: 155 * speedScale,
        speedMax: 320 * speedScale,
        gravity: 430,
        drag: 2.25,
        lifeMin: 1.2,
        lifeMax: 1.75,
        scale: 1.08,
        palette,
      });

      appendParticles([...mainPlume, ...radialRing]);
      ensureLoop();

      const waveTimer = window.setTimeout(() => {
        if (reducedMotionRef.current) return;
        const wNow = window.innerWidth;
        const hNow = window.innerHeight;
        const oNow = clampOrigin(celebration.anchor, wNow, hNow);
        const tiltNow = computeEdgeTiltDeg(oNow.x, wNow);
        const sNow = Math.max(0.75, Math.min(1, wNow / 960));

        appendParticles(
          createBurstParticles({
            count: 36,
            originX: oNow.x,
            originY: Math.max(36, oNow.y - 8),
            originJitterX: 28,
            originJitterY: 12,
            angleMinDeg: -148 + tiltNow,
            angleMaxDeg: -32 + tiltNow,
            speedMin: 230 * sNow,
            speedMax: 460 * sNow,
            gravity: 495,
            drag: 1.85,
            lifeMin: 1.35,
            lifeMax: 2.0,
            scale: 1.12,
            palette,
          })
        );
        ensureLoop();
      }, 140);
      waveTimersRef.current.push(waveTimer);
    } else {
      // Grand G10 / full-species finale: shockwave rings + anchored core burst + twin salvo + star rain
      ringsRef.current.push(
        {
          x: origin.x,
          y: origin.y,
          maxRadius: 210,
          color: '#f5b82e',
          lineWidth: 3,
          age: 0,
          life: 0.65,
        },
        {
          x: origin.x,
          y: origin.y,
          maxRadius: 145,
          color: '#34d399',
          lineWidth: 2.2,
          age: 0,
          life: 0.52,
        }
      );

      const corePlume = createBurstParticles({
        count: 64,
        originX: origin.x,
        originY: origin.y,
        originJitterX: 22,
        originJitterY: 12,
        angleMinDeg: -165 + edgeTilt,
        angleMaxDeg: -15 + edgeTilt,
        speedMin: 280 * speedScale,
        speedMax: 650 * speedScale,
        gravity: 510,
        drag: 1.7,
        lifeMin: 1.7,
        lifeMax: 2.5,
        scale: 1.24,
        palette,
        shapes: ['rect', 'diamond', 'star', 'spark'],
        twinkle: true,
        trail: true,
      });

      const coreRing = createBurstParticles({
        count: 28,
        originX: origin.x,
        originY: origin.y,
        originJitterX: 12,
        originJitterY: 12,
        angleMinDeg: -180,
        angleMaxDeg: 180,
        speedMin: 180 * speedScale,
        speedMax: 360 * speedScale,
        gravity: 390,
        drag: 2.1,
        lifeMin: 1.4,
        lifeMax: 2.0,
        scale: 1.15,
        palette,
        shapes: ['star', 'diamond', 'spark'],
        twinkle: true,
        trail: true,
      });

      appendParticles([...corePlume, ...coreRing]);
      ensureLoop();

      const salvoTimer = window.setTimeout(() => {
        if (reducedMotionRef.current) return;
        const wNow = window.innerWidth;
        const hNow = window.innerHeight;
        const sNow = Math.max(0.75, Math.min(1, wNow / 960));

        const leftCannon = createBurstParticles({
          count: 42,
          originX: wNow * 0.1,
          originY: Math.min(hNow * 0.42, 420),
          originJitterX: 14,
          originJitterY: 14,
          angleMinDeg: -72,
          angleMaxDeg: -22,
          speedMin: 480 * sNow,
          speedMax: 840 * sNow,
          gravity: 540,
          drag: 1.65,
          lifeMin: 1.75,
          lifeMax: 2.5,
          scale: 1.22,
          palette,
          shapes: ['rect', 'diamond', 'star'],
          twinkle: true,
        });

        const rightCannon = createBurstParticles({
          count: 42,
          originX: wNow * 0.9,
          originY: Math.min(hNow * 0.42, 420),
          originJitterX: 14,
          originJitterY: 14,
          angleMinDeg: -158,
          angleMaxDeg: -108,
          speedMin: 480 * sNow,
          speedMax: 840 * sNow,
          gravity: 540,
          drag: 1.65,
          lifeMin: 1.75,
          lifeMax: 2.5,
          scale: 1.22,
          palette,
          shapes: ['rect', 'diamond', 'star'],
          twinkle: true,
        });

        appendParticles([...leftCannon, ...rightCannon]);
        ensureLoop();
      }, 170);

      const crownRainTimer = window.setTimeout(() => {
        if (reducedMotionRef.current) return;
        const wNow = window.innerWidth;
        const hNow = window.innerHeight;
        const oNow = clampOrigin(celebration.anchor, wNow, hNow);

        ringsRef.current.push({
          x: oNow.x,
          y: oNow.y,
          maxRadius: 260,
          color: '#fde047',
          lineWidth: 2,
          age: 0,
          life: 0.72,
        });

        const starRain = createBurstParticles({
          count: 44,
          originX: wNow * 0.5,
          originY: Math.min(124, hNow * 0.15),
          originJitterX: Math.min(wNow * 0.34, 340),
          originJitterY: 14,
          angleMinDeg: 65,
          angleMaxDeg: 115,
          speedMin: 90,
          speedMax: 230,
          gravity: 270,
          drag: 1.5,
          lifeMin: 1.9,
          lifeMax: 2.8,
          scale: 1.2,
          palette,
          shapes: ['star', 'rect', 'diamond'],
          twinkle: true,
          trail: true,
        });

        appendParticles(starRain);
        ensureLoop();
      }, 420);

      waveTimersRef.current.push(salvoTimer, crownRainTimer);
    }
  }, [celebration]);

  useEffect(() => {
    return () => {
      for (const id of waveTimersRef.current) {
        window.clearTimeout(id);
      }
      waveTimersRef.current = [];
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const showBanner =
    celebration !== null &&
    !celebration.hideBanner &&
    (celebration.kind === 'species' ||
      celebration.kind === 'achievement' ||
      prefersReducedMotion);

  const anchoredStyle = React.useMemo<React.CSSProperties | undefined>(() => {
    if (!celebration || celebration.kind === 'species' || typeof window === 'undefined') {
      return undefined;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const origin = clampOrigin(celebration.anchor, w, h);
    const pillX = Math.max(150, Math.min(w - 150, origin.x));
    const placeAbove = origin.y > 140;
    const pillY = placeAbove
      ? Math.max(76, origin.y - 26)
      : Math.min(h - 76, origin.y + 26);

    return {
      left: `${pillX}px`,
      top: `${pillY}px`,
      transform: placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
    };
  }, [celebration]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[60]"
      />

      {showBanner && celebration && (
        celebration.kind === 'species' ? (
          <div
            key={celebration.id}
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed top-28 left-1/2 z-[61] -translate-x-1/2"
          >
            <div className="animate-celebration-in celebration-finale-frame rounded-xl p-[1.5px] shadow-[0_18px_48px_rgba(0,0,0,0.75)]">
              <div className="flex items-center gap-3.5 rounded-[10.5px] bg-[#0e1312]/95 px-5 py-3 backdrop-blur-md">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/50 bg-[#1a160c] shadow-inner">
                  <Crown className="h-5 w-5 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <p className="whitespace-nowrap text-sm font-extrabold tracking-tight text-amber-100">
                    {celebration.title}
                  </p>
                  {celebration.subtitle && (
                    <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                      <Trophy className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{celebration.subtitle}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            key={celebration.id}
            role="status"
            aria-live="polite"
            style={anchoredStyle}
            className="pointer-events-none fixed z-[61]"
          >
            <div className="animate-celebration-in">
              {celebration.kind === 'achievement' ? (
                <div className="flex items-center gap-2.5 rounded-lg border border-emerald-400/50 bg-[#111a16]/95 px-3.5 py-2 shadow-2xl backdrop-blur-sm">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                    <Trophy className="h-4 w-4 text-amber-300" />
                  </span>
                  <div className="min-w-0">
                    <p className="whitespace-nowrap text-xs font-bold text-emerald-100">
                      {celebration.title}
                    </p>
                    {celebration.subtitle && (
                      <p className="whitespace-nowrap font-mono text-[0.6875rem] text-emerald-300/90 tabular-nums">
                        {celebration.subtitle}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-md border border-amber-400/35 bg-[#13151a]/95 px-3 py-1.5 shadow-xl backdrop-blur-sm">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="whitespace-nowrap text-xs font-semibold text-zinc-100">
                    {celebration.title}
                  </span>
                  {celebration.subtitle && (
                    <span className="whitespace-nowrap font-mono text-[0.6875rem] text-zinc-400 tabular-nums">
                      · {celebration.subtitle}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      )}
    </>
  );
};
