import type { AudioFrame, ColorPalette, WallpaperSceneId } from '@/types';
import { WALLPAPER_PALETTES, WALLPAPER_SCENES, type WallpaperPalette } from './registry';

export interface SceneRenderCtx {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  time: number;
  dt: number;
  audio: AudioFrame;
  energy: number; // smoothed combined reaction 0..1
  bass: number;
  mid: number;
  high: number;
  beat: number;
  palette: WallpaperPalette;
  brightness: number;
}

export function resolveScenePalette(
  sceneId: string,
  paletteChoice: string,
  albumPalette?: ColorPalette,
): WallpaperPalette {
  if (paletteChoice === 'auto' && albumPalette) {
    return {
      id: 'auto',
      label: 'Album',
      bg: albumPalette.dark || '#070910',
      a: albumPalette.dominant || '#6366f1',
      b: albumPalette.accent || '#a855f7',
      c: albumPalette.secondary || '#22d3ee',
      glow: albumPalette.accent || '#818cf8',
    };
  }
  if (paletteChoice in WALLPAPER_PALETTES) {
    return WALLPAPER_PALETTES[paletteChoice];
  }
  const meta = WALLPAPER_SCENES.find((s) => s.id === sceneId);
  return WALLPAPER_PALETTES[meta?.defaultPalette || 'midnight'];
}

const rgbaMemo = new Map<string, string>();
function rgba(hex: string, alpha: number): string {
  const qAlpha = Math.round(Math.max(0, Math.min(1, alpha)) * 100) / 100;
  const key = `${hex}|${qAlpha}`;
  const hit = rgbaMemo.get(key);
  if (hit) return hit;
  const c = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  let res: string;
  if (c.length !== 6) {
    res = `rgba(124,157,255,${qAlpha})`;
  } else {
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    res = `rgba(${r},${g},${b},${qAlpha})`;
  }
  if (rgbaMemo.size > 512) rgbaMemo.clear();
  rgbaMemo.set(key, res);
  return res;
}

type SceneFn = (s: SceneRenderCtx, state: Record<string, any>) => void;

const neonOcean: SceneFn = ({ ctx, w, h, time, bass, mid, high, beat, palette }) => {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, palette.bg);
  bg.addColorStop(0.46, rgba(palette.b, 0.22));
  bg.addColorStop(0.55, rgba(palette.a, 0.34));
  bg.addColorStop(1, '#030408');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const horizon = h * 0.48;
  // Glowing sun orb
  const sunR = Math.min(w, h) * (0.14 + bass * 0.03 + beat * 0.025);
  const sunG = ctx.createRadialGradient(w * 0.5, horizon - sunR * 0.2, sunR * 0.1, w * 0.5, horizon - sunR * 0.1, sunR * 1.6);
  sunG.addColorStop(0, rgba('#ffffff', 0.85));
  sunG.addColorStop(0.35, rgba(palette.b, 0.65));
  sunG.addColorStop(0.7, rgba(palette.a, 0.2));
  sunG.addColorStop(1, rgba(palette.a, 0));
  ctx.fillStyle = sunG;
  ctx.beginPath();
  ctx.arc(w * 0.5, horizon - sunR * 0.12, sunR * 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal wave scanlines
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizon, w, h - horizon);
  ctx.clip();

  const rows = 26;
  const cols = 44;
  for (let r = 0; r < rows; r++) {
    const p = (r + ((time * 0.8) % 1)) / rows;
    const z = Math.pow(p, 2.2);
    const yBase = horizon + z * (h - horizon) * 1.04;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const nx = (c / cols - 0.5) * 2;
      const spread = 0.55 + z * 2.1;
      const x = w * 0.5 + nx * (w * 0.52) * spread;
      const wave =
        Math.sin(nx * 5.2 + time * 1.6 + r * 0.45) * (6 + bass * 24) * z +
        Math.cos(nx * 9.0 - time * 1.1 + r * 0.25) * (3 + mid * 12) * z;
      const y = yBase - wave;
      if (c === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(r % 3 === 0 ? palette.c : palette.a, 0.14 + z * (0.55 + high * 0.28));
    ctx.lineWidth = 0.8 + z * 1.6;
    ctx.stroke();
  }
  ctx.restore();

  // Horizon line gleam
  const gleam = ctx.createLinearGradient(0, horizon - 2, 0, horizon + 6);
  gleam.addColorStop(0, rgba(palette.c, 0));
  gleam.addColorStop(0.5, rgba('#ffffff', 0.55 + beat * 0.35));
  gleam.addColorStop(1, rgba(palette.a, 0));
  ctx.fillStyle = gleam;
  ctx.fillRect(0, horizon - 2, w, 8);
};

const glassSculpture: SceneFn = ({ ctx, w, h, time, bass, mid, high, beat, palette }) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  // Ambient soft background mesh
  const orbs = [
    { x: 0.24, y: 0.32, r: 0.36, col: palette.a, ph: 0 },
    { x: 0.78, y: 0.65, r: 0.42, col: palette.b, ph: 2.1 },
    { x: 0.54, y: 0.25, r: 0.32, col: palette.c, ph: 4.3 },
  ];
  for (const o of orbs) {
    const cx = w * (o.x + Math.sin(time * 0.26 + o.ph) * 0.08);
    const cy = h * (o.y + Math.cos(time * 0.22 + o.ph) * 0.08);
    const rad = Math.max(w, h) * o.r * (0.95 + bass * 0.14);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, rgba(o.col, 0.34));
    g.addColorStop(1, rgba(o.col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Refractive glass sculptures
  const count = 6;
  for (let i = 0; i < count; i++) {
    const ph = i * 1.15;
    const cx = w * (0.5 + Math.sin(time * 0.35 + ph) * 0.3);
    const cy = h * (0.5 + Math.cos(time * 0.28 + ph * 1.3) * 0.26);
    const r = Math.min(w, h) * (0.09 + (i % 3) * 0.045) * (1 + bass * 0.18 + beat * 0.08);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 0.12 * (i % 2 === 0 ? 1 : -1) + i);

    const g = ctx.createRadialGradient(-r * 0.32, -r * 0.35, r * 0.08, 0, 0, r * 1.05);
    g.addColorStop(0, rgba('#ffffff', 0.32 + high * 0.18));
    g.addColorStop(0.45, rgba(i % 2 === 0 ? palette.c : palette.a, 0.16 + mid * 0.12));
    g.addColorStop(0.85, rgba(palette.b, 0.28));
    g.addColorStop(1, rgba('#ffffff', 0.05));

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (1.06 + Math.sin(time + i) * 0.06), r * (0.94 + Math.cos(time + i) * 0.06), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = rgba('#ffffff', 0.24 + high * 0.2);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Specular highlight arc
    ctx.beginPath();
    ctx.arc(-r * 0.2, -r * 0.2, r * 0.52, Math.PI * 1.12, Math.PI * 1.56);
    ctx.strokeStyle = rgba('#ffffff', 0.48);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.restore();
  }
};

const vortex: SceneFn = ({ ctx, w, h, time, bass, mid, beat, palette }) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = Math.hypot(w, h) * 0.55;

  const arms = 10;
  for (let a = 0; a < arms; a++) {
    ctx.beginPath();
    const baseAngle = (a / arms) * Math.PI * 2 + time * (0.35 + mid * 0.35);
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = Math.pow(t, 1.45) * maxR;
      const twist = t * (4.2 + bass * 1.6) + Math.sin(time * 0.8 + t * 5) * 0.25;
      const ang = baseAngle + twist;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(a % 3 === 0 ? palette.c : a % 2 === 0 ? palette.a : palette.b, 0.24 + bass * 0.35);
    ctx.lineWidth = 1.6 + (a % 2) * 1.8 + beat * 1.4;
    ctx.stroke();
  }

  // Glowing center singularity
  const coreR = Math.min(w, h) * (0.18 + bass * 0.08 + beat * 0.06);
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
  core.addColorStop(0, rgba('#ffffff', 0.45 + beat * 0.35));
  core.addColorStop(0.28, rgba(palette.glow, 0.42));
  core.addColorStop(1, rgba(palette.bg, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
  ctx.fill();
};

const koiPond: SceneFn = ({ ctx, w, h, time, dt, bass, beat, palette }, state) => {
  // Deep serene pond gradient
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, '#0a2433');
  bg.addColorStop(0.65, '#061722');
  bg.addColorStop(1, '#030b12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (!state.koi) {
    state.koi = [
      { angle: 0, rx: 0.28, ry: 0.24, speed: 0.26, col: '#fb7185', spot: '#fff7ed', size: 1.0 },
      { angle: 2.2, rx: 0.22, ry: 0.30, speed: -0.22, col: '#f59e0b', spot: '#fef3c7', size: 0.88 },
      { angle: 4.1, rx: 0.34, ry: 0.22, speed: 0.19, col: '#f8fafc', spot: '#ef4444', size: 0.94 },
    ];
    state.ripples = [] as Array<{ x: number; y: number; r: number; a: number }>;
    state.lastBeat = 0;
  }

  // Spawn ripple on beat or gentle interval
  if ((beat > 0.35 && time - state.lastBeat > 0.45) || time - state.lastBeat > 2.6) {
    state.lastBeat = time;
    state.ripples.push({
      x: w * (0.18 + Math.random() * 0.64),
      y: h * (0.18 + Math.random() * 0.64),
      r: 8,
      a: 0.48,
    });
  }

  // Draw ripples
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const rp = state.ripples[i];
    rp.r += dt * (46 + bass * 42);
    rp.a -= dt * 0.22;
    if (rp.a <= 0) {
      state.ripples.splice(i, 1);
      continue;
    }
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(palette.c, rp.a * 0.55);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Draw articulated koi fish
  for (const k of state.koi) {
    k.angle += dt * k.speed * (1 + bass * 0.55);
    const scale = Math.min(w, h) * 0.0012 * k.size;
    const segs = 12;
    const pts: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < segs; i++) {
      const a = k.angle - i * (k.speed > 0 ? 0.048 : -0.048);
      const sway = Math.sin(time * 4.5 - i * 0.65) * i * 2.2 * scale;
      const x = w * 0.5 + Math.cos(a) * w * k.rx + Math.sin(a) * sway;
      const y = h * 0.5 + Math.sin(a) * h * k.ry - Math.cos(a) * sway;
      const width = Math.sin(((segs - i) / segs) * Math.PI * 0.85) * 20 * scale + 2 * scale;
      pts.push({ x, y, r: width });
    }
    // Soft underwater shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x + 8, p.y + 12, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Body segments tail -> head
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = i % 3 === 1 ? k.spot : k.col;
      ctx.fill();
    }
  }

  // Lily pads floating gently
  const pads = [
    { x: 0.16, y: 0.24, r: 0.055, notch: 0.4 },
    { x: 0.84, y: 0.72, r: 0.068, notch: 2.1 },
    { x: 0.78, y: 0.22, r: 0.048, notch: 3.9 },
    { x: 0.22, y: 0.78, r: 0.052, notch: 1.2 },
  ];
  for (const pad of pads) {
    const px = w * pad.x + Math.sin(time * 0.4 + pad.notch) * 6;
    const py = h * pad.y + Math.cos(time * 0.35 + pad.notch) * 5;
    const pr = Math.min(w, h) * pad.r;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(pad.notch + Math.sin(time * 0.2) * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, pr, 0.22, Math.PI * 2 - 0.22);
    ctx.closePath();
    const pg = ctx.createRadialGradient(-pr * 0.2, -pr * 0.2, 2, 0, 0, pr);
    pg.addColorStop(0, '#1f6f54');
    pg.addColorStop(1, '#0d3f31');
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
};

const marble: SceneFn = ({ ctx, w, h, time, bass, mid, palette }) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  const bands = 18;
  for (let i = 0; i < bands; i++) {
    const t = i / bands;
    ctx.beginPath();
    const steps = 70;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x = u * w;
      const warp =
        Math.sin(u * 6.0 + time * 0.35 + t * 5.2) * h * (0.09 + bass * 0.05) +
        Math.cos(u * 10.5 - time * 0.28 + t * 3.7) * h * (0.045 + mid * 0.03) +
        Math.sin(u * 3.2 + t * 8.0 + time * 0.18) * h * 0.05;
      const y = h * (t * 1.15 - 0.08) + warp;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const col = i % 3 === 0 ? palette.a : i % 3 === 1 ? palette.b : palette.c;
    ctx.fillStyle = rgba(col, 0.08 + (i % 2) * 0.06);
    ctx.fill();
    // Mineral veining edge
    ctx.strokeStyle = rgba('#fef3c7', 0.1 + bass * 0.14);
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
};

const forestLight: SceneFn = ({ ctx, w, h, time, dt, bass, high, palette }, state) => {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#071816');
  sky.addColorStop(0.55, '#0f2d28');
  sky.addColorStop(1, '#040a09');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Diagonal volumetric god rays
  for (let i = 0; i < 6; i++) {
    const rx = w * (0.12 + i * 0.16) + Math.sin(time * 0.22 + i) * 28;
    const rw = w * (0.09 + (i % 2) * 0.05);
    const rg = ctx.createLinearGradient(rx, 0, rx + w * 0.12, h * 0.9);
    rg.addColorStop(0, rgba(palette.b, 0.18 + bass * 0.09));
    rg.addColorStop(0.7, rgba(palette.c, 0.05));
    rg.addColorStop(1, rgba(palette.b, 0));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(rx - rw * 0.5, 0);
    ctx.lineTo(rx + rw * 0.5, 0);
    ctx.lineTo(rx + w * 0.2 + rw * 0.8, h);
    ctx.lineTo(rx + w * 0.2 - rw * 0.6, h);
    ctx.closePath();
    ctx.fill();
  }

  // Drifting pollen motes
  if (!state.motes) {
    state.motes = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      s: 1 + Math.random() * 2.5,
      sp: 0.015 + Math.random() * 0.03,
      ph: Math.random() * Math.PI * 2,
    }));
  }
  for (const m of state.motes) {
    m.y -= m.sp * dt * (1 + bass * 0.8);
    m.x += Math.sin(time * 0.6 + m.ph) * 0.002 * dt * 10;
    if (m.y < -0.02) {
      m.y = 1.02;
      m.x = Math.random();
    }
    ctx.fillStyle = rgba('#fef9c3', 0.25 + high * 0.35);
    ctx.beginPath();
    ctx.arc(m.x * w, m.y * h, m.s * (1 + bass * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle layered tree trunk silhouettes
  const layers = [
    { count: 14, color: 'rgba(6, 20, 17, 0.45)', wScale: 0.018 },
    { count: 9, color: 'rgba(4, 12, 10, 0.72)', wScale: 0.032 },
  ];
  layers.forEach((layer, li) => {
    ctx.fillStyle = layer.color;
    for (let i = 0; i < layer.count; i++) {
      const tx = ((i + 0.5) / layer.count) * w + Math.sin(i * 4.7 + li) * 28;
      const tw = w * layer.wScale * (0.7 + ((i * 7) % 5) * 0.14);
      ctx.fillRect(tx - tw * 0.5, 0, tw, h);
    }
  });
};

const cosmicParticles: SceneFn = ({ ctx, w, h, time, dt, bass, mid, beat, palette }, state) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  // Soft nebula wash
  const neb = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.6);
  neb.addColorStop(0, rgba(palette.a, 0.22 + bass * 0.14));
  neb.addColorStop(0.45, rgba(palette.b, 0.12));
  neb.addColorStop(1, rgba(palette.bg, 0));
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, w, h);

  if (!state.stars) {
    state.stars = Array.from({ length: 190 }, () => ({
      x: Math.random() * 2 - 1,
      y: Math.random() * 2 - 1,
      z: 0.1 + Math.random() * 0.9,
      c: Math.floor(Math.random() * 3),
    }));
  }

  const cx = w * 0.5;
  const cy = h * 0.5;
  const speed = 0.08 + bass * 0.22 + beat * 0.18;

  for (const s of state.stars) {
    s.z -= dt * speed;
    if (s.z <= 0.04) {
      s.x = Math.random() * 2 - 1;
      s.y = Math.random() * 2 - 1;
      s.z = 1.0;
    }
    const px = cx + (s.x / s.z) * w * 0.45;
    const py = cy + (s.y / s.z) * h * 0.45;
    const size = (1 - s.z) * (3.2 + bass * 2.2);
    const col = s.c === 0 ? '#ffffff' : s.c === 1 ? palette.c : palette.b;
    ctx.fillStyle = rgba(col, Math.min(1, (1 - s.z) * 1.15));
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.6, size), 0, Math.PI * 2);
    ctx.fill();
  }

  // Orbital rings
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * (0.06 + i * 0.04) * (i === 0 ? 1 : -1) + i * 0.7);
    ctx.strokeStyle = rgba(i === 0 ? palette.c : palette.a, 0.2 + mid * 0.24);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.min(w, h) * (0.28 + i * 0.11), Math.min(w, h) * (0.09 + i * 0.05), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
};

const rainGlass: SceneFn = ({ ctx, w, h, time, dt, bass, high, palette }, state) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  // Soft warm/cool night city bokeh behind frosted glass
  if (!state.bokeh) {
    state.bokeh = Array.from({ length: 18 }, (_, i) => ({
      x: (i + 0.5) / 18 + (Math.random() - 0.5) * 0.05,
      y: 0.25 + Math.random() * 0.55,
      r: 0.06 + Math.random() * 0.11,
      c: i % 3 === 0 ? palette.a : i % 3 === 1 ? palette.c : '#fbbf24',
      ph: Math.random() * Math.PI * 2,
    }));
    state.drops = Array.from({ length: 64 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 10 + Math.random() * 28,
      sp: 0.06 + Math.random() * 0.22,
      r: 1.5 + Math.random() * 3.0,
    }));
  }

  for (const b of state.bokeh) {
    const bx = b.x * w + Math.sin(time * 0.15 + b.ph) * 14;
    const by = b.y * h;
    const br = Math.min(w, h) * b.r * (1 + bass * 0.12);
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    g.addColorStop(0, rgba(b.c, 0.22 + high * 0.08));
    g.addColorStop(1, rgba(b.c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sliding rain streaks & beaded droplets
  for (const d of state.drops) {
    d.y += dt * d.sp * (1 + bass * 0.7);
    if (d.y > 1.05) {
      d.y = -0.05;
      d.x = Math.random();
    }
    const px = d.x * w;
    const py = d.y * h;
    const trail = ctx.createLinearGradient(px, py - d.len * 2.2, px, py);
    trail.addColorStop(0, 'rgba(255,255,255,0)');
    trail.addColorStop(1, 'rgba(220,235,255,0.22)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = d.r * 0.65;
    ctx.beginPath();
    ctx.moveTo(px, py - d.len * 2.2);
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.fillStyle = 'rgba(240,248,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(px, py, d.r * 0.75, d.r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
};

const vinylUniverse: SceneFn = ({ ctx, w, h, time, audio, bass, beat, palette }) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const rBase = Math.min(w, h) * 0.27;

  // Ambient aura
  const aura = ctx.createRadialGradient(cx, cy, rBase * 0.3, cx, cy, rBase * 2.2);
  aura.addColorStop(0, rgba(palette.a, 0.3 + bass * 0.2));
  aura.addColorStop(0.5, rgba(palette.b, 0.14));
  aura.addColorStop(1, rgba(palette.bg, 0));
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  // Outer spectrum ring
  const bars = audio.spectrum.length || 24;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(time * 0.15);
  for (let i = 0; i < bars; i++) {
    const val = audio.spectrum[i] ?? 0.1;
    const ang = (i / bars) * Math.PI * 2;
    const len = 14 + val * rBase * 0.52;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * (rBase * 1.12), Math.sin(ang) * (rBase * 1.12));
    ctx.lineTo(Math.cos(ang) * (rBase * 1.12 + len), Math.sin(ang) * (rBase * 1.12 + len));
    ctx.strokeStyle = rgba(i % 2 === 0 ? palette.c : palette.b, 0.4 + val * 0.55);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Spinning celestial vinyl disc
  const rDisc = rBase * (1 + beat * 0.04);
  ctx.beginPath();
  ctx.arc(0, 0, rDisc, 0, Math.PI * 2);
  const discGrad = ctx.createRadialGradient(0, 0, rDisc * 0.18, 0, 0, rDisc);
  discGrad.addColorStop(0, '#12151f');
  discGrad.addColorStop(0.85, '#07090f');
  discGrad.addColorStop(1, '#1a1f32');
  ctx.fillStyle = discGrad;
  ctx.fill();

  for (let g = 0; g < 16; g++) {
    const gr = rDisc * (0.38 + g * 0.036);
    ctx.beginPath();
    ctx.arc(0, 0, gr, 0, Math.PI * 2);
    ctx.strokeStyle = rgba('#ffffff', g % 4 === 0 ? 0.08 : 0.035);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Conic-like sheen wedges
  for (let k = 0; k < 2; k++) {
    const ang = k * Math.PI + time * 0.55;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rDisc, ang, ang + 0.55);
    ctx.closePath();
    ctx.fillStyle = rgba(palette.glow, 0.075);
    ctx.fill();
  }

  // Center label
  const lblR = rDisc * 0.30;
  const lblG = ctx.createLinearGradient(-lblR, -lblR, lblR, lblR);
  lblG.addColorStop(0, palette.a);
  lblG.addColorStop(1, palette.b);
  ctx.fillStyle = lblG;
  ctx.beginPath();
  ctx.arc(0, 0, lblR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.bg;
  ctx.beginPath();
  ctx.arc(0, 0, lblR * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

const inkBloom: SceneFn = ({ ctx, w, h, time, dt, bass, beat, palette }, state) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  if (!state.blooms) {
    state.blooms = Array.from({ length: 5 }, (_, i) => ({
      x: 0.2 + (i * 0.15),
      y: 0.3 + ((i * 2) % 3) * 0.2,
      r: 0.18 + (i % 2) * 0.08,
      c: i % 3 === 0 ? palette.a : i % 3 === 1 ? palette.b : palette.c,
      ph: i * 1.4,
    }));
    state.lastBloom = 0;
  }

  if (beat > 0.35 && time - state.lastBloom > 0.55) {
    state.lastBloom = time;
    state.blooms.push({
      x: 0.18 + Math.random() * 0.64,
      y: 0.2 + Math.random() * 0.6,
      r: 0.04,
      c: Math.random() > 0.5 ? palette.a : palette.b,
      ph: time,
      ephemeral: true,
      alpha: 0.42,
    });
    if (state.blooms.length > 10) state.blooms.shift();
  }

  for (let i = state.blooms.length - 1; i >= 0; i--) {
    const bl = state.blooms[i];
    if (bl.ephemeral) {
      bl.r += dt * (0.14 + bass * 0.18);
      bl.alpha -= dt * 0.16;
      if (bl.alpha <= 0) {
        state.blooms.splice(i, 1);
        continue;
      }
    }
    const bx = bl.x * w + Math.sin(time * 0.22 + bl.ph) * 28;
    const by = bl.y * h + Math.cos(time * 0.19 + bl.ph) * 22;
    const br = Math.max(w, h) * bl.r * (1 + bass * 0.14);
    const alpha = bl.ephemeral ? bl.alpha : 0.26;
    const g = ctx.createRadialGradient(bx, by, br * 0.05, bx, by, br);
    g.addColorStop(0, rgba(bl.c, alpha));
    g.addColorStop(0.55, rgba(bl.c, alpha * 0.45));
    g.addColorStop(1, rgba(bl.c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
};

export const SCENE_RENDERERS: Record<WallpaperSceneId, SceneFn> = {
  'neon-ocean': neonOcean,
  'glass-sculpture': glassSculpture,
  vortex,
  'koi-pond': koiPond,
  marble,
  'forest-light': forestLight,
  'cosmic-particles': cosmicParticles,
  'rain-glass': rainGlass,
  'vinyl-universe': vinylUniverse,
  'ink-bloom': inkBloom,
};
