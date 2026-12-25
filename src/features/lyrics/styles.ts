import type { LyricStyleId } from '@/types';

export interface LyricStyleMeta {
  id: LyricStyleId;
  name: string;
  description: string;
}

export const LYRIC_STYLES: LyricStyleMeta[] = [
  { id: 'lines', name: 'Lines', description: 'Clean editorial scrolling lines with crisp active focus.' },
  { id: 'big-words', name: 'Big Words', description: 'Bold center-stage word or phrase impact typography.' },
  { id: 'lens', name: 'Lens', description: 'Optical depth blur drawing focus tightly to the active line.' },
  { id: 'stars', name: 'Stars', description: 'Luminous lyrics suspended across a drifting starfield.' },
  { id: 'terminal', name: 'Terminal', description: 'Monospace command-line readout with glowing caret.' },
  { id: 'chrome', name: 'Chrome', description: 'Liquid metallic sheen gradient across high-contrast type.' },
  { id: 'fly-through', name: 'Fly-Through', description: 'Perspective 3D drift rushing forward on each line.' },
  { id: 'tunnel', name: 'Tunnel', description: 'Concentric echoing depth frames converging to center.' },
  { id: 'spiral', name: 'Spiral', description: 'Curved orbital flow turning softly around the active verse.' },
  { id: 'globe', name: 'Globe', description: 'Spherical wrap perspective with curved horizon parallax.' },
  { id: 'zoom', name: 'Zoom', description: 'Dynamic scale punch synced to line changes and beats.' },
  { id: 'waveform', name: 'Waveform', description: 'Lyrics framed above live WASAPI frequency bars.' },
  { id: 'collage', name: 'Collage', description: 'Editorial tilted typography cards layered in motion.' },
  { id: 'wave', name: 'Wave', description: 'Fluid sine-displaced ribbon lettering floating across screen.' },
];
