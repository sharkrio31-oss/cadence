import type {
  AudioFrame,
  LyricLine,
  LyricLiveSettings,
  LyricsResult,
  Track,
  WallpaperSceneId,
} from '@/types';
import {
  computeLineProgress,
  findActiveLineIndex,
  findActiveWordIndex,
} from '@/utils/lyricsSync';
import { AuthoritativePlaybackClock } from '@/services/playbackClock';
import { syncTelemetry } from '@/services/syncTelemetry';
import { resolveScenePalette, SCENE_RENDERERS } from '@/features/wallpaper/scenes';
import { PaletteMorpher, rgbCss, type LivePaletteRGB, type RGB } from './colorMorph';
import { resolveMoodScalar } from './types';

interface StarNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  kind: number;
}

interface GlyphParticle {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  r: number;
  hueMix: number;
  bound: boolean;
}

interface InkBlob {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  mix: number;
  phase: number;
}

interface ShockRing {
  r: number;
  maxR: number;
  alpha: number;
  mix: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

export interface LyricLiveRenderInput {
  track: Track | null;
  lyrics: LyricsResult | null;
  settings: LyricLiveSettings;
  audio: AudioFrame;
  nowMs: number;
  reducedMotion: boolean;
  previewDemo: boolean;
}

export interface LyricLiveTelemetry {
  framesRendered: number;
  simTimeSec: number;
  posMs: number;
  lineCount: number;
  activeLineIdx: number;
  activeLineText: string;
  beatCount: number;
  rms: number;
  bass: number;
  mid: number;
  high: number;
}

export const DEMO_LYRIC_LINES: LyricLine[] = [
  {
    index: 0,
    timeMs: 0,
    endTimeMs: 3600,
    text: 'Starlight bends across the quiet glass',
    hasWordTiming: true,
    words: [
      { text: 'Starlight', startMs: 0, endMs: 700 },
      { text: 'bends', startMs: 700, endMs: 1200 },
      { text: 'across', startMs: 1200, endMs: 1850 },
      { text: 'the', startMs: 1850, endMs: 2250 },
      { text: 'quiet', startMs: 2250, endMs: 2900 },
      { text: 'glass', startMs: 2900, endMs: 3600 },
    ],
  },
  {
    index: 1,
    timeMs: 3600,
    endTimeMs: 7200,
    text: 'Every low chord echoes through the night',
    hasWordTiming: true,
    words: [
      { text: 'Every', startMs: 3600, endMs: 4150 },
      { text: 'low', startMs: 4150, endMs: 4550 },
      { text: 'chord', startMs: 4550, endMs: 5100 },
      { text: 'echoes', startMs: 5100, endMs: 5750 },
      { text: 'through', startMs: 5750, endMs: 6250 },
      { text: 'the', startMs: 6250, endMs: 6600 },
      { text: 'night', startMs: 6600, endMs: 7200 },
    ],
  },
  {
    index: 2,
    timeMs: 7200,
    endTimeMs: 10800,
    text: 'Hold the pulse until the colors rise',
    hasWordTiming: true,
    words: [
      { text: 'Hold', startMs: 7200, endMs: 7750 },
      { text: 'the', startMs: 7750, endMs: 8100 },
      { text: 'pulse', startMs: 8100, endMs: 8700 },
      { text: 'until', startMs: 8700, endMs: 9300 },
      { text: 'the', startMs: 9300, endMs: 9650 },
      { text: 'colors', startMs: 9650, endMs: 10200 },
      { text: 'rise', startMs: 10200, endMs: 10800 },
    ],
  },
  {
    index: 3,
    timeMs: 10800,
    endTimeMs: 14400,
    text: 'Floating where the rhythm meets the sky',
    hasWordTiming: true,
    words: [
      { text: 'Floating', startMs: 10800, endMs: 11450 },
      { text: 'where', startMs: 11450, endMs: 11900 },
      { text: 'the', startMs: 11900, endMs: 12250 },
      { text: 'rhythm', startMs: 12250, endMs: 12900 },
      { text: 'meets', startMs: 12900, endMs: 13450 },
      { text: 'the', startMs: 13450, endMs: 13800 },
      { text: 'sky', startMs: 13800, endMs: 14400 },
    ],
  },
];

const MAX_STARS = 180;
const MAX_GLYPH_PARTICLES = 560;
const MAX_SPARKS = 80;
const MAX_INK_BLOBS = 14;
const MAX_RINGS = 8;

/**
 * Unified single-canvas LyricLive engine.
 * Environment, particles, audio reactivity, palette crossfades, album artwork core,
 * and synchronized word/line lyrics share one context, one clock, and one audio state.
 */
export class LyricLiveEngine {
  private morph = new PaletteMorpher();
  private stars: StarNode[] = [];
  private glyphParticles: GlyphParticle[] = [];
  private sparks: Spark[] = [];
  private inkBlobs: InkBlob[] = [];
  private rings: ShockRing[] = [];
  private bgSceneState: Record<string, any> = {};
  private lastBgSceneId = '';

  // Smoothed audio state
  private simTime = 2.5;
  private sRms = 0;
  private sBass = 0;
  private sMid = 0;
  private sHigh = 0;
  private sBeat = 0;
  private beatCooldown = 0;
  private framesRendered = 0;
  private beatCount = 0;
  private ambientRingTimer = 0;
  private clock = new AuthoritativePlaybackClock();
  private preloadedKey = '';
  private telemetry: LyricLiveTelemetry = {
    framesRendered: 0,
    simTimeSec: 2.5,
    posMs: 0,
    lineCount: 0,
    activeLineIdx: -1,
    activeLineText: '',
    beatCount: 0,
    rms: 0,
    bass: 0,
    mid: 0,
    high: 0,
  };

  getTelemetry(): LyricLiveTelemetry {
    return this.telemetry;
  }

  // Transition state
  private lastTrackId = '';
  private trackFade = 1;
  private lastLineIdx = -1;
  private lineEnterAge = 0;
  private prevLineText = '';
  private lastWordIdx = -1;
  private lastGlyphKey = '';
  private lastGlyphW = 0;

  // Offscreen glyph sampler for Particle mode (reused — never allocated per frame)
  private samplerCanvas: HTMLCanvasElement | null = null;
  private samplerCtx: CanvasRenderingContext2D | null = null;

  // Cached album artwork Image for Orbit core & subtle ambient backdrop
  private artworkUrl = '';
  private artworkImg: HTMLImageElement | null = null;
  private artworkReady = false;

  constructor() {
    this.seedPools();
  }

  private seedPools() {
    this.stars = Array.from({ length: MAX_STARS }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.042 + (Math.random() > 0.5 ? 0.008 : -0.008),
      vy: (Math.random() - 0.5) * 0.028 - 0.008,
      r: 0.9 + Math.random() * 2.8,
      phase: Math.random() * Math.PI * 2,
      kind: Math.floor(Math.random() * 3),
    }));

    this.glyphParticles = Array.from({ length: MAX_GLYPH_PARTICLES }, () => ({
      x: Math.random() * 800,
      y: Math.random() * 450,
      tx: Math.random() * 800,
      ty: Math.random() * 450,
      vx: 0,
      vy: 0,
      r: 1.4 + Math.random() * 1.9,
      hueMix: Math.random(),
      bound: false,
    }));

    this.inkBlobs = Array.from({ length: 6 }, (_, i) => ({
      x: 0.2 + i * 0.12,
      y: 0.32 + (i % 3) * 0.18,
      r: 0.12 + (i % 2) * 0.06,
      maxR: 0.28 + (i % 3) * 0.05,
      alpha: 0.2,
      mix: i % 3,
      phase: i * 1.35,
    }));
  }

  private ensureArtwork(url: string | null | undefined) {
    const next = url || '';
    if (next === this.artworkUrl) return;
    this.artworkUrl = next;
    this.artworkReady = false;
    if (!next) {
      this.artworkImg = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (this.artworkUrl === next) {
        this.artworkImg = img;
        this.artworkReady = true;
      }
    };
    img.src = next;
  }

  private ensureSampler(): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    if (!this.samplerCanvas) {
      this.samplerCanvas = document.createElement('canvas');
      this.samplerCtx = this.samplerCanvas.getContext('2d', { willReadFrequently: true });
    }
    return this.samplerCtx;
  }

  private sampleGlyphTargets(text: string, w: number, h: number, yCenter: number, font: string, maxParticles: number) {
    const sctx = this.ensureSampler();
    if (!sctx || !this.samplerCanvas) return;
    const sw = Math.max(120, Math.min(720, Math.floor(w * 0.72)));
    const sh = Math.max(60, Math.min(200, Math.floor(h * 0.3)));
    if (this.samplerCanvas.width !== sw || this.samplerCanvas.height !== sh) {
      this.samplerCanvas.width = sw;
      this.samplerCanvas.height = sh;
    }

    sctx.clearRect(0, 0, sw, sh);
    sctx.fillStyle = '#fff';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    let fontSize = Math.floor(sh * 0.44);
    sctx.font = font.replace('__SIZE__', `${fontSize}px`);
    let measured = sctx.measureText(text).width;
    if (measured > sw * 0.9) {
      fontSize = Math.max(16, Math.floor(fontSize * ((sw * 0.9) / measured)));
      sctx.font = font.replace('__SIZE__', `${fontSize}px`);
    }
    sctx.fillText(text, sw / 2, sh / 2);

    const data = sctx.getImageData(0, 0, sw, sh).data;
    const step = Math.max(3, Math.floor(Math.sqrt((sw * sh) / Math.max(200, maxParticles * 5.2))));
    const pts: Array<{ x: number; y: number }> = [];
    const offsetX = (w - sw) / 2;
    const offsetY = yCenter - sh / 2;

    for (let y = 0; y < sh; y += step) {
      for (let x = 0; x < sw; x += step) {
        const a = data[(y * sw + x) * 4 + 3];
        if (a > 128) {
          pts.push({ x: offsetX + x, y: offsetY + y });
        }
      }
    }

    const activeCount = Math.min(MAX_GLYPH_PARTICLES, Math.max(80, maxParticles));
    for (let i = 0; i < activeCount; i++) {
      const p = this.glyphParticles[i];
      if (pts.length > 0) {
        const pick = pts[Math.floor((i / activeCount) * pts.length) % pts.length];
        p.tx = pick.x;
        p.ty = pick.y;
        p.bound = true;
      } else {
        p.tx = w * (0.15 + Math.random() * 0.7);
        p.ty = h * (0.2 + Math.random() * 0.6);
        p.bound = false;
      }
    }
  }

  private emitSparks(cx: number, cy: number, count: number, power: number) {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = (40 + Math.random() * 140) * power;
      this.sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.45,
        r: 1.2 + Math.random() * 2.2,
      });
    }
  }

  private emitRing(maxR: number, mix = 0, alpha = 0.68) {
    if (this.rings.length >= MAX_RINGS) this.rings.shift();
    this.rings.push({ r: maxR * 0.05, maxR, alpha, mix });
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, dtSec: number, input: LyricLiveRenderInput) {
    const dt = Math.min(0.08, Math.max(0.001, dtSec));
    const { track, lyrics, settings, audio, nowMs, reducedMotion, previewDemo } = input;
    const isPlaying = previewDemo || track?.status === 'playing';

    // Track change smooth palette & crossfade
    const tid = track?.id || (previewDemo ? '__demo__' : '__idle__');
    if (tid !== this.lastTrackId) {
      this.lastTrackId = tid;
      this.trackFade = 0.0;
      this.lastLineIdx = -1;
    }
    this.trackFade = Math.min(1, this.trackFade + dt * 1.4);
    this.ensureArtwork(track?.artworkDataUrl);

    // Palette target (album-derived or custom)
    if (settings.useAlbumColors && track?.palette) {
      this.morph.setTargetHex(
        track.palette.dark || '#060812',
        track.palette.dominant || '#6366f1',
        track.palette.accent || '#a78bfa',
        track.palette.secondary || '#22d3ee',
        '#f6f8fd',
      );
    } else {
      this.morph.setTargetHex(
        '#060812',
        settings.customPrimaryColor,
        settings.customAccentColor,
        settings.customSecondaryColor,
        '#f6f8fd',
      );
    }
    this.morph.step(dt);
    const pal = this.morph.current;

    // Audio smoothing (elapsed-time exponential attack/release)
    const sens = settings.audioSensitivity * settings.animationIntensity;
    const rawRms = reducedMotion ? 0 : (audio.active ? audio.rms : previewDemo ? 0.24 + 0.12 * Math.sin(this.simTime * 2.1) : 0) * sens;
    const rawBass = reducedMotion ? 0 : (audio.active ? audio.bass : previewDemo ? 0.28 + 0.18 * Math.pow(Math.max(0, Math.sin(this.simTime * 3.14)), 3) : 0) * sens;
    const rawMid = reducedMotion ? 0 : (audio.active ? audio.mid : previewDemo ? 0.22 + 0.1 * Math.sin(this.simTime * 1.7 + 1) : 0) * sens;
    const rawHigh = reducedMotion ? 0 : (audio.active ? audio.high : previewDemo ? 0.16 + 0.12 * Math.sin(this.simTime * 4.2 + 2) : 0) * sens;
    const rawBeat = reducedMotion ? 0 : (audio.active ? (audio.beat ? Math.max(0.5, audio.beatStrength) : audio.beatStrength) : previewDemo ? (Math.sin(this.simTime * 6.28) > 0.92 ? 0.55 : 0) : 0) * sens;

    const kAtt = 1 - Math.exp(-dt / 0.055);
    const kRel = 1 - Math.exp(-dt / 0.18);
    this.sRms += (rawRms - this.sRms) * (rawRms > this.sRms ? kAtt : kRel);
    this.sBass += (rawBass - this.sBass) * (rawBass > this.sBass ? kAtt : kRel);
    this.sMid += (rawMid - this.sMid) * (rawMid > this.sMid ? kAtt : kRel);
    this.sHigh += (rawHigh - this.sHigh) * (rawHigh > this.sHigh ? kAtt : kRel);
    this.sBeat += (rawBeat - this.sBeat) * (rawBeat > this.sBeat ? 1 - Math.exp(-dt / 0.03) : 1 - Math.exp(-dt / 0.16));

    const mood = resolveMoodScalar(settings.moodProfile, this.sRms, this.sBass, this.sHigh);
    const speedFactor = (reducedMotion ? 0.25 : isPlaying ? 1.15 : 0.68) * mood.speedMult;
    this.simTime += dt * speedFactor * settings.wordTransitionSpeed;
    this.framesRendered += 1;

    // Beat impulse rings & ink blooms (derived from real audio when active; gentle idle breath only when silent)
    this.beatCooldown = Math.max(0, this.beatCooldown - dt);
    const realAudioFlowing = audio.active && (audio.rms > 0.01 || audio.bass > 0.01 || audio.beat);
    const strongBeat = realAudioFlowing
      ? audio.beat || (this.sBeat > 0.46 && this.beatCooldown <= 0)
      : previewDemo && this.sBeat > 0.42 && this.beatCooldown <= 0;
    if (strongBeat && this.beatCooldown <= 0 && !reducedMotion) {
      this.beatCooldown = 0.24;
      this.beatCount += 1;
      const diagR = Math.hypot(w, h) * 0.46;
      this.emitRing(diagR, this.beatCount % 2, 0.72);
      if (this.sBass > 0.45) {
        this.emitRing(diagR * 0.72, (this.beatCount + 1) % 2, 0.46);
      }
      if (settings.mode === 'ink') {
        if (this.inkBlobs.length >= MAX_INK_BLOBS) this.inkBlobs.shift();
        this.inkBlobs.push({
          x: 0.16 + Math.random() * 0.68,
          y: 0.18 + Math.random() * 0.64,
          r: 0.04,
          maxR: 0.34 + Math.random() * 0.16,
          alpha: 0.36,
          mix: Math.floor(Math.random() * 3),
          phase: this.simTime,
        });
      }
      this.emitSparks(
        w * (0.35 + Math.random() * 0.3),
        h * (settings.positionY / 100),
        Math.round(14 * settings.particleDensity),
        0.85 + this.sBass * 0.85,
      );
    } else if (!realAudioFlowing && !reducedMotion) {
      // Calm visual breathing ripple when paused/silent so canvas clearly remains alive (never counted as audio beats)
      this.ambientRingTimer += dt;
      if (this.ambientRingTimer >= 2.8) {
        this.ambientRingTimer = 0;
        this.emitRing(Math.min(w, h) * 0.48, 0, 0.28);
      }
    }

    // Active lyric line & word calculation using the single authoritative monotonic clock
    const useDemo = previewDemo;
    const lines = useDemo ? DEMO_LYRIC_LINES : (lyrics?.lines ?? []);
    const monoNow = typeof performance !== 'undefined' ? performance.now() : nowMs;
    this.clock.sync(useDemo ? null : track, monoNow, nowMs);
    const clk = this.clock.sample(monoNow);
    const posMs = useDemo
      ? (this.simTime * 1000) % 14400
      : clk.positionMs;
    const offsetMs = useDemo ? 0 : (lyrics?.offsetMs ?? 0);
    const activeIdx = findActiveLineIndex(lines, posMs, offsetMs);
    const safeIdx = activeIdx >= 0 ? activeIdx : -1;
    const activeLine = safeIdx >= 0 ? lines[safeIdx] : undefined;
    const lineProgress = computeLineProgress(activeLine, posMs, offsetMs, 3600);
    const wordIdx = activeLine ? findActiveWordIndex(activeLine, posMs, offsetMs) : -1;

    if (!useDemo && track?.id) {
      syncTelemetry.resetForTrack(track.id);
      syncTelemetry.recordLatencies({
        mediaUpdateDelayMs: clk.mediaUpdateDelayMs,
        audioCaptureLatencyMs: audio.captureLatencyMs ?? 0,
        renderLatencyMs: dt * 1000,
        lyricOffsetMs: offsetMs,
        isStale: clk.isStale,
      });
    }

    // Preload upcoming lyric line glyph targets in Particle mode ~450ms before transition
    // so text appears immediately on its timestamp with zero stall.
    if (settings.mode === 'particle' && safeIdx >= 0 && safeIdx + 1 < lines.length) {
      const nextLine = lines[safeIdx + 1];
      const timeToNext = nextLine.timeMs - (posMs + offsetMs);
      if (timeToNext > 0 && timeToNext <= 450 && nextLine.text.trim()) {
        const preloadKey = `${nextLine.text}|${Math.round(w)}|${Math.round(h)}`;
        if (preloadKey !== this.preloadedKey) {
          this.preloadedKey = preloadKey;
          // Warm canvas font metrics cleanly without interrupting current particles
          ctx.font = `${Math.max(700, settings.fontWeight)} ${Math.round(settings.fontSize * 0.85)}px ${settings.fontFamily}`;
          ctx.measureText(nextLine.text);
        }
      }
    }

    this.telemetry = {
      framesRendered: this.framesRendered,
      simTimeSec: this.simTime,
      posMs,
      lineCount: lines.length,
      activeLineIdx: safeIdx,
      activeLineText: activeLine?.text ?? '',
      beatCount: this.beatCount,
      rms: this.sRms,
      bass: this.sBass,
      mid: this.sMid,
      high: this.sHigh,
    };

    if (safeIdx !== this.lastLineIdx) {
      this.prevLineText = this.lastLineIdx >= 0 ? (lines[this.lastLineIdx]?.text ?? '') : '';
      this.lastLineIdx = safeIdx;
      this.lineEnterAge = 0;
      if (!useDemo && track?.id && activeLine && activeLine.text.trim()) {
        syncTelemetry.recordTransition({
          trackId: track.id,
          lineIndex: safeIdx,
          lineText: activeLine.text,
          targetTimestampMs: activeLine.timeMs,
          actualPositionMs: posMs + offsetMs,
        });
      }
      if (settings.mode === 'particle' && activeLine && activeLine.text.trim()) {
        // Scatter old bound particles outward gently before reforming into new line
        for (let i = 0; i < Math.min(MAX_GLYPH_PARTICLES, Math.floor(420 * settings.particleDensity)); i++) {
          const p = this.glyphParticles[i];
          const a = Math.random() * Math.PI * 2;
          p.vx += Math.cos(a) * (80 + this.sBass * 140);
          p.vy += Math.sin(a) * (80 + this.sBass * 140);
        }
      }
    }
    this.lineEnterAge += dt;

    if (wordIdx !== this.lastWordIdx && wordIdx >= 0) {
      this.lastWordIdx = wordIdx;
      if (!reducedMotion && (settings.mode === 'constellation' || settings.mode === 'kinetic')) {
        this.emitSparks(w * 0.5, h * (settings.positionY / 100), 6, 0.55 + this.sHigh * 0.5);
      }
    }

    // 1. Background Environment Layer
    this.renderBackground(ctx, w, h, dt, pal, settings, mood.glowMult);

    // 2. Shared Expanding Energy Rings (subtle, safety-limited)
    this.updateAndDrawRings(ctx, w, h, dt, pal, settings.environmentalIntensity * mood.glowMult);

    // 3. Shared Unified Lyric + Visual Mode Composition
    const env = {
      ctx,
      w,
      h,
      dt,
      pal,
      settings,
      activeLine,
      lines,
      safeIdx,
      lineProgress,
      wordIdx,
      bass: this.sBass,
      mid: this.sMid,
      high: this.sHigh,
      beat: this.sBeat,
      rms: this.sRms,
      moodGlow: mood.glowMult,
      moodParticles: mood.particleMult * settings.particleDensity,
      yCenter: h * (settings.positionY / 100),
      scale: settings.scale,
      reducedMotion,
    };

    switch (settings.mode) {
      case 'flow':
        this.renderFlowMode(env);
        break;
      case 'kinetic':
        this.renderKineticMode(env);
        break;
      case 'particle':
        this.renderParticleMode(env);
        break;
      case 'spiral':
        this.renderSpiralMode(env);
        break;
      case 'ink':
        this.renderInkMode(env);
        break;
      case 'horizon':
        this.renderHorizonMode(env);
        break;
      case 'orbit':
        this.renderOrbitMode(env);
        break;
      case 'constellation':
      default:
        this.renderConstellationMode(env);
        break;
    }

    // 4. Shared High-Frequency Sparks Overlay
    this.updateAndDrawSparks(ctx, dt, pal);

    // 5. Fallback / ambient visual during blank timed gaps or missing lyrics
    if ((!activeLine || !activeLine.text.trim()) && !useDemo) {
      if (activeLine && lines.length > 0) {
        // Blank instrumental gap between timed lyrics: draw subtle pulsing trio of dots
        const cy = h * (settings.positionY / 100);
        for (let di = -1; di <= 1; di++) {
          const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.simTime * 4.2 + di * 0.9));
          ctx.fillStyle = rgbCss(di === 0 ? pal.accent : pal.secondary, pulse * (0.6 + this.sBass * 0.4));
          ctx.beginPath();
          ctx.arc(w * 0.5 + di * 22, cy, 4 + this.sBass * 3.5 * pulse, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        this.renderAmbientFallbackText(ctx, w, h, track, lyrics, pal, settings);
      }
    }

    // 6. Optional subtle track caption at lower corner
    if (settings.showTrackInfo && track?.title && !previewDemo) {
      this.renderTrackCornerCaption(ctx, w, h, track, lyrics, pal);
    }

    // 7. Gentle brightness pulse limiter on strong beats (never flashes harshly!)
    if (!reducedMotion && this.sBeat > 0.25) {
      ctx.fillStyle = rgbCss(pal.accent, Math.min(0.06, this.sBeat * 0.045));
      ctx.fillRect(0, 0, w, h);
    }

    // Soft crossfade tint when switching tracks
    if (this.trackFade < 0.99) {
      ctx.fillStyle = rgbCss(pal.bg, (1 - this.trackFade) * 0.35);
      ctx.fillRect(0, 0, w, h);
    }
  }

  private renderBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    pal: LivePaletteRGB,
    settings: LyricLiveSettings,
    glowMult: number,
  ) {
    if (settings.backgroundScene !== 'integrated') {
      if (this.lastBgSceneId !== settings.backgroundScene) {
        this.lastBgSceneId = settings.backgroundScene;
        this.bgSceneState = {};
      }
      const renderer = SCENE_RENDERERS[settings.backgroundScene as WallpaperSceneId];
      if (renderer) {
        const bgPal = resolveScenePalette(settings.backgroundScene, settings.useAlbumColors ? 'auto' : 'midnight', {
          dominant: rgbCss(pal.primary),
          accent: rgbCss(pal.accent),
          secondary: rgbCss(pal.secondary),
          dark: rgbCss(pal.bg),
          light: rgbCss(pal.text),
          isDark: true,
        });
        ctx.save();
        renderer(
          {
            ctx,
            w,
            h,
            time: this.simTime,
            dt,
            audio: {
              rms: this.sRms,
              bass: this.sBass,
              mid: this.sMid,
              high: this.sHigh,
              beat: this.sBeat > 0.5,
              beatStrength: this.sBeat,
              spectrum: [],
              isSynthetic: false,
              active: true,
              error: null,
            },
            energy: Math.min(1, (this.sBass + this.sMid + this.sHigh) * 0.5),
            bass: this.sBass,
            mid: this.sMid,
            high: this.sHigh,
            beat: this.sBeat,
            palette: bgPal,
            brightness: 0.72,
          },
          this.bgSceneState,
        );
        ctx.restore();
        // Subtle vignette so lyrics read seamlessly inside the blended scene
        ctx.fillStyle = 'rgba(4,6,12,0.34)';
        ctx.fillRect(0, 0, w, h);
        return;
      }
    }

    // Integrated bespoke cinematic base gradient — keep background rich & dark even for bright thumbnails
    const bgLum = Math.max(pal.bg.r, pal.bg.g, pal.bg.b);
    const bgScale = bgLum > 26 ? 26 / bgLum : 1;
    const deepBg: RGB = {
      r: Math.max(4, pal.bg.r * bgScale),
      g: Math.max(5, pal.bg.g * bgScale),
      b: Math.max(10, pal.bg.b * bgScale),
    };
    ctx.fillStyle = rgbCss(deepBg);
    ctx.fillRect(0, 0, w, h);

    const ei = settings.environmentalIntensity * glowMult;
    const t = this.simTime;

    // Vivid sweeping aurora nebula clouds that unmistakably move & breathe with bass/mids
    const g1 = ctx.createRadialGradient(
      w * (0.30 + Math.sin(t * 0.42) * 0.22),
      h * (0.34 + Math.cos(t * 0.34) * 0.16),
      0,
      w * (0.30 + Math.sin(t * 0.42) * 0.22),
      h * (0.34 + Math.cos(t * 0.34) * 0.16),
      Math.max(w, h) * (0.52 + this.sBass * 0.18),
    );
    g1.addColorStop(0, rgbCss(pal.primary, Math.min(0.62, 0.30 * ei + this.sBass * 0.22)));
    g1.addColorStop(0.55, rgbCss(pal.primary, Math.min(0.28, 0.12 * ei + this.sBass * 0.08)));
    g1.addColorStop(1, rgbCss(deepBg, 0));
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(
      w * (0.72 + Math.cos(t * 0.36) * 0.24),
      h * (0.64 + Math.sin(t * 0.44) * 0.18),
      0,
      w * (0.72 + Math.cos(t * 0.36) * 0.24),
      h * (0.64 + Math.sin(t * 0.44) * 0.18),
      Math.max(w, h) * (0.48 + this.sMid * 0.16),
    );
    g2.addColorStop(0, rgbCss(pal.accent, Math.min(0.58, 0.26 * ei + this.sMid * 0.18)));
    g2.addColorStop(0.5, rgbCss(pal.secondary, Math.min(0.22, 0.09 * ei + this.sHigh * 0.08)));
    g2.addColorStop(1, rgbCss(deepBg, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // Subtle flowing ambient horizon ribbons so even lyric-free states feel cinematic & alive
    if (settings.mode !== 'flow' && settings.mode !== 'horizon') {
      ctx.save();
      ctx.lineWidth = 1.4 + this.sBass * 1.4;
      for (let ri = 0; ri < 2; ri++) {
        ctx.beginPath();
        const baseY = h * (ri === 0 ? 0.28 : 0.74);
        const amp = (16 + this.sBass * 34 + this.sMid * 18) * ei;
        for (let x = 0; x <= w; x += 48) {
          const nx = x / Math.max(1, w);
          const y =
            baseY +
            Math.sin(nx * Math.PI * 3.2 + t * (0.9 + ri * 0.3) + ri * 2.1) * amp +
            Math.cos(nx * Math.PI * 5.0 - t * 0.65) * amp * 0.35;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgbCss(
          ri === 0 ? pal.secondary : pal.accent,
          Math.min(0.32, 0.09 * ei + this.sBass * 0.14),
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawStarfield(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    pal: LivePaletteRGB,
    density: number,
    high: number,
  ) {
    const count = Math.min(MAX_STARS, Math.floor(135 * density));
    const speedBoost = 1 + this.sBass * 3.2 + this.sMid * 1.1;
    for (let i = 0; i < count; i++) {
      const s = this.stars[i];
      s.x += s.vx * dt * speedBoost;
      s.y += s.vy * dt * speedBoost;
      if (s.x < 0) s.x += 1;
      if (s.x > 1) s.x -= 1;
      if (s.y < 0) s.y += 1;
      if (s.y > 1) s.y -= 1;
      const tw = 0.38 + 0.5 * (0.5 + 0.5 * Math.sin(this.simTime * 3.1 + s.phase)) + high * 0.45;
      const col = s.kind === 0 ? pal.text : s.kind === 1 ? pal.secondary : pal.accent;
      const sx = s.x * w;
      const sy = s.y * h;
      const sr = s.r * (1 + high * 0.65 + this.sBass * 0.18);
      if (i % 7 === 0) {
        // Soft bokeh mote glow for richer depth
        ctx.fillStyle = rgbCss(col, Math.min(0.28, tw * 0.25));
        ctx.beginPath();
        ctx.arc(sx, sy, sr * 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgbCss(col, Math.min(0.98, tw));
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private updateAndDrawRings(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    pal: LivePaletteRGB,
    intensity: number,
  ) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.r += dt * (290 + this.sBass * 280);
      rg.alpha -= dt * 0.48;
      if (rg.alpha <= 0 || rg.r > rg.maxR) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, rg.r, 0, Math.PI * 2);
      ctx.strokeStyle = rgbCss(rg.mix === 0 ? pal.accent : pal.secondary, Math.min(0.85, rg.alpha * 0.78 * intensity));
      ctx.lineWidth = 2.0 + this.sBass * 1.6;
      ctx.stroke();
    }
  }

  private updateAndDrawSparks(ctx: CanvasRenderingContext2D, dt: number, pal: LivePaletteRGB) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.96;
      sp.vy *= 0.96;
      const a = 1 - sp.life / sp.maxLife;
      ctx.fillStyle = rgbCss(i % 2 === 0 ? pal.text : pal.secondary, a * 0.9);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * a, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private getLineWords(line: LyricLine | undefined): string[] {
    if (!line) return [];
    if (line.hasWordTiming && line.words.length > 0) return line.words.map((w) => w.text);
    return line.text.split(/\s+/).filter(Boolean);
  }

  // ---- A. CONSTELLATION ----
  private renderConstellationMode(e: any) {
    const { ctx, w, h, dt, pal, activeLine, wordIdx, lineProgress, bass, high, yCenter, scale, settings, moodParticles } = e;
    this.drawStarfield(ctx, w, h, dt, pal, moodParticles, high);
    if (!activeLine) return;

    const words = this.getLineWords(activeLine);
    const n = words.length;
    if (!n) return;

    // Arrange words in an organic constellation arc around yCenter
    const spanW = Math.min(w * 0.78, Math.max(260, n * 120 * scale));
    const nodes = words.map((word: string, i: number) => {
      const u = n === 1 ? 0.5 : i / (n - 1);
      const wave = Math.sin(i * 1.9 + this.lastLineIdx * 1.3 + this.simTime * 0.5) * Math.min(72, h * 0.14);
      const x = w * 0.5 + (u - 0.5) * spanW;
      const y = yCenter + wave;
      return { word, x, y };
    });

    // Connecting starlight filaments
    ctx.lineWidth = 1.25;
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const lit = activeLine.hasWordTiming
        ? wordIdx >= 0 && i <= wordIdx
        : i / nodes.length <= lineProgress;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = rgbCss(lit ? pal.accent : pal.secondary, lit ? 0.72 : 0.22);
      ctx.stroke();
    }

    // Secondary cross-links for true constellation geometry
    if (nodes.length > 3) {
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = rgbCss(pal.primary, 0.18 + high * 0.2);
      for (let i = 0; i < nodes.length - 2; i += 2) {
        ctx.beginPath();
        ctx.moveTo(nodes[i].x, nodes[i].y);
        ctx.lineTo(nodes[i + 2].x, nodes[i + 2].y);
        ctx.stroke();
      }
    }

    const baseFs = Math.round(settings.fontSize * 0.72 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    nodes.forEach((nd: any, i: number) => {
      const isActiveWord = activeLine.hasWordTiming
        ? i === wordIdx
        : Math.floor(lineProgress * n) === i;
      const isPast = activeLine.hasWordTiming ? (wordIdx >= 0 && i < wordIdx) : i / n < lineProgress;
      const starR = isActiveWord ? 6.5 + bass * 4.5 : isPast ? 3.8 : 2.6;

      // Glowing star node above word
      const starY = nd.y - baseFs * 0.82;
      const sg = ctx.createRadialGradient(nd.x, starY, 0, nd.x, starY, starR * 4.5);
      sg.addColorStop(0, rgbCss(pal.text, isActiveWord ? 0.98 : isPast ? 0.72 : 0.4));
      sg.addColorStop(0.35, rgbCss(isActiveWord ? pal.accent : pal.secondary, isActiveWord ? 0.6 : 0.22));
      sg.addColorStop(1, rgbCss(pal.accent, 0));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(nd.x, starY, starR * 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (isActiveWord) {
        // Cross flare rays
        ctx.strokeStyle = rgbCss(pal.text, 0.75);
        ctx.lineWidth = 1.2;
        const flare = 16 + bass * 14 + high * 8;
        ctx.beginPath();
        ctx.moveTo(nd.x - flare, starY);
        ctx.lineTo(nd.x + flare, starY);
        ctx.moveTo(nd.x, starY - flare);
        ctx.lineTo(nd.x, starY + flare);
        ctx.stroke();
      }

      ctx.font = `${isActiveWord ? 800 : settings.fontWeight} ${isActiveWord ? Math.round(baseFs * 1.18) : baseFs}px ${settings.fontFamily}`;
      ctx.fillStyle = rgbCss(isActiveWord ? pal.text : isPast ? pal.accent : pal.text, isActiveWord ? 1 : isPast ? 0.86 : 0.48);
      ctx.fillText(nd.word, nd.x, nd.y);
    });
  }

  // ---- B. FLOW (Lyrics follow actual animated wave geometry!) ----
  private renderFlowMode(e: any) {
    const { ctx, w, h, pal, activeLine, wordIdx, lineProgress, bass, mid, yCenter, scale, settings } = e;
    const layers = 5;
    const waveFn = (x: number, li: number) => {
      const nx = x / Math.max(1, w);
      const amp = (18 + bass * 38) * settings.environmentalIntensity;
      const freq = 2.6 + li * 0.45 + mid * 0.9;
      return (
        Math.sin(nx * Math.PI * freq + this.simTime * (1.2 + li * 0.18) + li * 1.1) * amp +
        Math.cos(nx * Math.PI * 4.2 - this.simTime * 0.9 + li) * amp * 0.35
      );
    };

    for (let li = 0; li < layers; li++) {
      ctx.beginPath();
      const baseY = yCenter + (li - 2) * 34;
      for (let x = 0; x <= w; x += 18) {
        const y = baseY + waveFn(x, li);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgbCss(li === 2 ? pal.accent : li % 2 === 0 ? pal.secondary : pal.primary, li === 2 ? 0.72 : 0.24);
      ctx.lineWidth = li === 2 ? 2.6 : 1.2;
      ctx.stroke();
    }

    if (!activeLine) return;
    const words = this.getLineWords(activeLine);
    const fs = Math.round(settings.fontSize * 0.9 * scale);
    ctx.font = `${settings.fontWeight} ${fs}px ${settings.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    const widths = words.map((wd: string) => ctx.measureText(wd).width);
    const gap = fs * 0.38;
    const totalW = widths.reduce((a: number, b: number) => a + b, 0) + gap * Math.max(0, words.length - 1);
    let cursor = (w - totalW) / 2;

    words.forEach((wd: string, i: number) => {
      const cx = cursor + widths[i] / 2;
      const cy = yCenter + waveFn(cx, 2) - 8;
      const slope = (waveFn(cx + 8, 2) - waveFn(cx - 8, 2)) / 16;
      const angle = Math.atan(slope) * 0.72;
      const active = activeLine.hasWordTiming ? i === wordIdx : Math.floor(lineProgress * words.length) === i;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      if (active) {
        ctx.shadowColor = rgbCss(pal.accent, 0.85);
        ctx.shadowBlur = 22;
      }
      ctx.fillStyle = rgbCss(active ? pal.text : pal.secondary, active ? 1 : 0.65);
      ctx.fillText(wd, 0, 0);
      ctx.restore();
      cursor += widths[i] + gap;
    });
  }

  // ---- C. KINETIC ----
  private renderKineticMode(e: any) {
    const { ctx, w, h, pal, activeLine, wordIdx, lineProgress, bass, beat, yCenter, scale, settings } = e;

    // Angled geometric kinetic rays pulsing to beats
    const rayCount = 8;
    ctx.save();
    ctx.translate(w * 0.5, yCenter);
    for (let i = 0; i < rayCount; i++) {
      const ang = (i / rayCount) * Math.PI * 2 + this.simTime * 0.14;
      const len = Math.max(w, h) * 0.58;
      const rw = (12 + bass * 24) * settings.environmentalIntensity;
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = rgbCss(i % 2 === 0 ? pal.primary : pal.accent, 0.055 + beat * 0.05);
      ctx.fillRect(40, -rw * 0.5, len, rw);
      ctx.restore();
    }
    ctx.restore();

    if (!activeLine) return;
    const words = this.getLineWords(activeLine);
    const activeW = activeLine.hasWordTiming
      ? (wordIdx >= 0 ? wordIdx : 0)
      : Math.min(words.length - 1, Math.floor(lineProgress * words.length));
    const displayWord = words[activeW] || activeLine.text;

    const enterT = Math.min(1, this.lineEnterAge * 3.5);
    const ease = 1 - Math.pow(1 - enterT, 3);
    const tilt = ((activeW % 2 === 0 ? -1 : 1) * (4 - bass * 2)) * (Math.PI / 180);
    const fs = Math.round(Math.min(w * 0.13, settings.fontSize * 1.95 * scale));

    ctx.save();
    ctx.translate(w * 0.5, yCenter);
    ctx.rotate(tilt);
    ctx.scale(0.84 + ease * 0.18 + beat * 0.08, 0.84 + ease * 0.18 + beat * 0.08);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${fs}px ${settings.fontFamily}`;

    // Ghost outline echo behind active word
    ctx.strokeStyle = rgbCss(pal.accent, 0.35 + beat * 0.25);
    ctx.lineWidth = 2.5;
    ctx.strokeText(displayWord.toUpperCase(), (1 - ease) * 28 + 8, 8);

    // Solid foreground impact word
    ctx.fillStyle = rgbCss(pal.text, 0.98);
    ctx.fillText(displayWord.toUpperCase(), 0, 0);
    ctx.restore();

    // Context line tucked neatly below
    ctx.font = `500 ${Math.round(settings.fontSize * 0.42 * scale)}px ${settings.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = rgbCss(pal.secondary, 0.72);
    ctx.fillText(activeLine.text, w * 0.5, yCenter + fs * 0.78);
  }

  // ---- D. PARTICLE (Particles literally assemble into lyric glyphs!) ----
  private renderParticleMode(e: any) {
    const { ctx, w, h, dt, pal, activeLine, yCenter, scale, settings, bass, beat, high, moodParticles } = e;
    const text = activeLine?.text || '';
    const key = `${text}|${Math.round(w)}|${Math.round(h)}|${Math.round(yCenter)}`;
    const activeCount = Math.min(MAX_GLYPH_PARTICLES, Math.floor(420 * moodParticles));

    if (text && (key !== this.lastGlyphKey || Math.abs(w - this.lastGlyphW) > 12)) {
      this.lastGlyphKey = key;
      this.lastGlyphW = w;
      this.sampleGlyphTargets(
        text,
        w,
        h,
        yCenter,
        `${Math.max(700, settings.fontWeight)} __SIZE__ ${settings.fontFamily}`,
        activeCount,
      );
    }

    const pull = activeLine ? 12 + this.sMid * 6 : 0.8;
    const damp = Math.exp(-dt * 4.8);
    for (let i = 0; i < activeCount; i++) {
      const p = this.glyphParticles[i];
      if (activeLine && p.bound) {
        p.vx += (p.tx - p.x) * pull * dt;
        p.vy += (p.ty - p.y) * pull * dt;
        if (beat > 0.4) {
          p.vx += (Math.random() - 0.5) * beat * 65;
          p.vy += (Math.random() - 0.5) * beat * 65;
        }
      } else {
        p.vx += Math.cos(this.simTime * 0.7 + i) * 18 * dt;
        p.vy += Math.sin(this.simTime * 0.6 + i * 1.3) * 18 * dt;
      }
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const col = p.hueMix < 0.45 ? pal.text : p.hueMix < 0.75 ? pal.accent : pal.secondary;
      ctx.fillStyle = rgbCss(col, activeLine ? 0.9 : 0.5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.9 + bass * 0.25 + high * 0.2) * (scale * 0.8 + 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- E. SPIRAL ----
  private renderSpiralMode(e: any) {
    const { ctx, w, h, pal, lines, safeIdx, lineProgress, bass, mid, yCenter, scale, settings } = e;
    const cx = w * 0.5;
    const cy = yCenter;
    const maxR = Math.hypot(w, h) * 0.52;

    // Rotating spiral ribbons
    const arms = 6;
    for (let a = 0; a < arms; a++) {
      ctx.beginPath();
      const base = (a / arms) * Math.PI * 2 + this.simTime * (0.32 + mid * 0.28);
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const r = Math.pow(t, 1.4) * maxR;
        const ang = base + t * (3.8 + bass * 1.2);
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgbCss(a % 2 === 0 ? pal.accent : pal.secondary, 0.24 + bass * 0.18);
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    if (!lines.length) return;
    const start = Math.max(0, safeIdx - 2);
    const end = Math.min(lines.length, safeIdx + 3);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let idx = start; idx < end; idx++) {
      const rel = idx - safeIdx - lineProgress * 0.15;
      const dist = Math.abs(rel);
      const active = Math.abs(idx - safeIdx) === 0;
      const angle = rel * 0.45 + Math.sin(this.simTime * 0.4) * 0.05;
      const rx = Math.sin(angle) * Math.min(w * 0.26, 220);
      const ry = rel * Math.min(82, h * 0.14);
      const s = Math.max(0.55, (1.08 - dist * 0.22) * scale);

      ctx.save();
      ctx.translate(cx + rx, cy + ry);
      ctx.rotate(rel * 0.11);
      ctx.scale(s, s);
      ctx.font = `${active ? 800 : 500} ${Math.round(settings.fontSize * 0.85)}px ${settings.fontFamily}`;
      ctx.fillStyle = rgbCss(active ? pal.text : pal.accent, active ? 1 : Math.max(0.14, 0.55 - dist * 0.2));
      ctx.fillText(lines[idx].text, 0, 0);
      ctx.restore();
    }
  }

  // ---- F. INK (Words emerge through flowing ink blooms) ----
  private renderInkMode(e: any) {
    const { ctx, w, h, dt, pal, activeLine, lineProgress, bass, yCenter, scale, settings } = e;

    // Diffusing ink blooms
    for (let i = this.inkBlobs.length - 1; i >= 0; i--) {
      const bl = this.inkBlobs[i];
      bl.r += dt * (0.045 + bass * 0.09);
      if (i >= 6) {
        bl.alpha -= dt * 0.12;
        if (bl.alpha <= 0 || bl.r > bl.maxR) {
          this.inkBlobs.splice(i, 1);
          continue;
        }
      } else if (bl.r > bl.maxR) {
        bl.r = 0.08;
      }
      const bx = bl.x * w + Math.sin(this.simTime * 0.22 + bl.phase) * 26;
      const by = bl.y * h + Math.cos(this.simTime * 0.19 + bl.phase) * 20;
      const rad = Math.max(w, h) * bl.r;
      const col = bl.mix === 0 ? pal.primary : bl.mix === 1 ? pal.accent : pal.secondary;
      const g = ctx.createRadialGradient(bx, by, rad * 0.08, bx, by, rad);
      g.addColorStop(0, rgbCss(col, bl.alpha * settings.environmentalIntensity));
      g.addColorStop(0.6, rgbCss(col, bl.alpha * 0.42));
      g.addColorStop(1, rgbCss(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!activeLine) return;
    // Ink reveal mask opens quickly so the active lyric is immediately legible on its timestamp
    const reveal = Math.min(1, this.lineEnterAge * 4.2 + lineProgress * 0.4);
    const fs = Math.round(settings.fontSize * 1.05 * scale);
    ctx.save();
    ctx.beginPath();
    const maskW = w * (0.62 + reveal * 0.38);
    ctx.ellipse(w * 0.5, yCenter, maskW * 0.52, fs * 2.1, 0, 0, Math.PI * 2);
    ctx.clip();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${settings.fontWeight} ${fs}px ${settings.fontFamily}`;
    ctx.shadowColor = rgbCss(pal.accent, 0.75);
    ctx.shadowBlur = 24;
    ctx.fillStyle = rgbCss(pal.text, 0.96);
    ctx.fillText(activeLine.text, w * 0.5, yCenter);
    ctx.restore();
  }

  // ---- G. HORIZON (Lyrics float over cinematic horizon + water reflection) ----
  private renderHorizonMode(e: any) {
    const { ctx, w, h, pal, activeLine, bass, mid, beat, scale, settings } = e;
    const hzY = h * 0.56;

    // Atmospheric orb sun
    const sunR = Math.min(w, h) * (0.14 + bass * 0.035 + beat * 0.025);
    const sg = ctx.createRadialGradient(w * 0.5, hzY - sunR * 0.15, 0, w * 0.5, hzY - sunR * 0.15, sunR * 1.7);
    sg.addColorStop(0, rgbCss(pal.text, 0.9));
    sg.addColorStop(0.32, rgbCss(pal.accent, 0.6));
    sg.addColorStop(1, rgbCss(pal.primary, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(w * 0.5, hzY - sunR * 0.15, sunR * 1.7, 0, Math.PI * 2);
    ctx.fill();

    // Horizon wave floor
    const rows = 18;
    for (let r = 0; r < rows; r++) {
      const p = (r + ((this.simTime * 0.75) % 1)) / rows;
      const z = p * p;
      const y = hzY + z * (h - hzY);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 28) {
        const ripple = Math.sin(x * 0.015 + this.simTime * 2 + r * 0.6) * (3 + bass * 14) * z;
        if (x === 0) ctx.moveTo(x, y + ripple);
        else ctx.lineTo(x, y + ripple);
      }
      ctx.strokeStyle = rgbCss(r % 2 === 0 ? pal.secondary : pal.primary, 0.1 + z * (0.45 + mid * 0.25));
      ctx.lineWidth = 0.8 + z * 1.2;
      ctx.stroke();
    }

    if (!activeLine) return;
    const fs = Math.round(settings.fontSize * 0.98 * scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = `${settings.fontWeight} ${fs}px ${settings.fontFamily}`;

    // Main floating lyric above horizon
    ctx.fillStyle = rgbCss(pal.text, 0.98);
    ctx.shadowColor = rgbCss(pal.accent, 0.75);
    ctx.shadowBlur = 18;
    ctx.fillText(activeLine.text, w * 0.5, hzY - 14);
    ctx.shadowBlur = 0;

    // Mirrored soft ripple reflection below horizon
    ctx.save();
    ctx.translate(w * 0.5, hzY + 14);
    ctx.scale(1, -0.58);
    ctx.fillStyle = rgbCss(pal.secondary, 0.3 + bass * 0.14);
    ctx.fillText(activeLine.text, Math.sin(this.simTime * 3) * (2 + bass * 4), 0);
    ctx.restore();
  }

  // ---- H. ORBIT (Words orbit a central album-artwork energy core!) ----
  private renderOrbitMode(e: any) {
    const { ctx, w, h, pal, activeLine, wordIdx, lineProgress, bass, high, yCenter, scale, settings } = e;
    const cx = w * 0.5;
    const cy = yCenter;
    const coreR = Math.min(w, h) * 0.13 * scale * (1 + bass * 0.08);
    const orbitR = Math.min(w, h) * 0.31 * scale;

    // Orbital guide rings
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, orbitR * (0.76 + i * 0.24), 0, Math.PI * 2);
      ctx.strokeStyle = rgbCss(i === 1 ? pal.accent : pal.secondary, 0.18 + high * 0.16);
      ctx.lineWidth = i === 1 ? 1.5 : 0.9;
      ctx.stroke();
    }

    // Album artwork circular energy core
    const aura = ctx.createRadialGradient(cx, cy, coreR * 0.4, cx, cy, coreR * 2.2);
    aura.addColorStop(0, rgbCss(pal.accent, 0.45 + bass * 0.2));
    aura.addColorStop(1, rgbCss(pal.bg, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.clip();
    if (settings.showArtworkCore && this.artworkReady && this.artworkImg) {
      ctx.drawImage(this.artworkImg, cx - coreR, cy - coreR, coreR * 2, coreR * 2);
    } else {
      const cg = ctx.createLinearGradient(cx - coreR, cy - coreR, cx + coreR, cy + coreR);
      cg.addColorStop(0, rgbCss(pal.primary));
      cg.addColorStop(1, rgbCss(pal.accent));
      ctx.fillStyle = cg;
      ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);
    }
    ctx.restore();
    ctx.strokeStyle = rgbCss(pal.text, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.stroke();

    if (!activeLine) return;
    const words = this.getLineWords(activeLine);
    const n = words.length;
    const activeW = activeLine.hasWordTiming
      ? (wordIdx >= 0 ? wordIdx : 0)
      : Math.min(n - 1, Math.floor(lineProgress * n));
    const fs = Math.round(settings.fontSize * 0.62 * scale);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      // Active word rotates smoothly to top apex (-PI/2)
      const rel = i - activeW;
      const ang = -Math.PI / 2 + rel * (Math.PI * 2 / Math.max(4, n)) + Math.sin(this.simTime * 0.4) * 0.03;
      const x = cx + Math.cos(ang) * orbitR;
      const y = cy + Math.sin(ang) * orbitR;
      const active = i === activeW;
      ctx.font = `${active ? 800 : 500} ${active ? Math.round(fs * 1.32) : fs}px ${settings.fontFamily}`;
      ctx.fillStyle = rgbCss(active ? pal.text : pal.secondary, active ? 1 : 0.58);
      if (active) {
        ctx.shadowColor = rgbCss(pal.accent, 0.9);
        ctx.shadowBlur = 18;
      }
      ctx.fillText(words[i], x, y);
      ctx.shadowBlur = 0;
    }
  }

  private renderAmbientFallbackText(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    track: Track | null,
    lyrics: LyricsResult | null,
    pal: LivePaletteRGB,
    settings: LyricLiveSettings,
  ) {
    const label =
      lyrics?.status === 'instrumental'
        ? '♪ Instrumental'
        : lyrics?.status === 'loading'
        ? 'Syncing lyrics…'
        : track?.title
        ? settings.showTrackInfo
          ? 'Ambient audio-reactive canvas'
          : track.title
        : 'LyricLive Ambient';
    const maxW = w * 0.72;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const basePx = Math.round(settings.fontSize * 0.56 * settings.scale);
    ctx.font = `500 ${basePx}px ${settings.fontFamily}`;
    const trimmed = this.truncateToWidth(ctx, label, maxW);
    ctx.fillStyle = rgbCss(pal.text, track?.title && settings.showTrackInfo ? 0.38 : 0.62);
    ctx.fillText(trimmed, w * 0.5, h * (settings.positionY / 100));
  }

  private renderTrackCornerCaption(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    track: Track,
    lyrics: LyricsResult | null,
    pal: LivePaletteRGB,
  ) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const padX = 42;
    const padY = h - 42;
    const maxW = Math.max(220, w * 0.45);
    ctx.font = '700 18px Inter, Segoe UI, sans-serif';
    ctx.fillStyle = rgbCss(pal.text, 0.88);
    ctx.fillText(this.truncateToWidth(ctx, track.title, maxW), padX, padY - 19);
    ctx.font = '500 13px Inter, Segoe UI, sans-serif';
    ctx.fillStyle = rgbCss(pal.secondary, 0.78);
    const syncTag = lyrics?.hasWordSync
      ? ' · Word-synced'
      : lyrics?.status === 'syncedLine'
        ? ' · Line-synced'
        : '';
    ctx.fillText(
      this.truncateToWidth(ctx, `${track.artist || track.sourceAppName}${syncTag}`, maxW),
      padX,
      padY,
    );
  }

  private truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
    if (ctx.measureText(text).width <= maxW) return text;
    let out = text;
    while (out.length > 4 && ctx.measureText(`${out}…`).width > maxW) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }
}
