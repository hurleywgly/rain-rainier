import type { WeatherState } from '../types/weather';

export type LivingPlateMode = 'rainier' | 'dry' | 'rain' | 'snow';

export interface LivingPlateSpec {
  id: string;
  state: WeatherState;
  mode: LivingPlateMode;
  variant: 1 | 2;
  /** Filename inside creative/plates/ */
  webpFile: string;
  pngFile: string;
  /** Seamless periodic loop duration in seconds (6-12s range). */
  loopSec: number;
  /** object-position focal coordinates [0..1, 0..1] for portrait/landscape cover crops. */
  focus: [number, number];
  /** Measured WebP size in KB (reported in picker and docs). */
  webpKb: number;
  pngKb: number;
  /** Human-readable description of the in-scene living motion. */
  motionNote: string;
}

export const LIVING_PLATE_SPECS: Record<string, LivingPlateSpec> = {
  'rainier-out-1': {
    id: 'rainier-out-1',
    state: 'RAINIER_OUT',
    mode: 'rainier',
    variant: 1,
    webpFile: 'rainier-out-1.webp',
    pngFile: 'rainier-out-1.png',
    loopSec: 10,
    focus: [0.62, 0.45],
    webpKb: 237.3,
    pngKb: 1905.0,
    motionNote: 'Alpenglow warming on Rainier snowfields, Elliott Bay water shimmer, subtle upper-sky drift (10s loop)',
  },
  'rainier-out-2': {
    id: 'rainier-out-2',
    state: 'RAINIER_OUT',
    mode: 'rainier',
    variant: 2,
    webpFile: 'rainier-out-2.webp',
    pngFile: 'rainier-out-2.png',
    loopSec: 10,
    focus: [0.62, 0.48],
    webpKb: 98.0,
    pngKb: 1607.8,
    motionNote: 'Golden sunrise shimmer across Puget Sound water and warm first light on Rainier summit (10s loop)',
  },
  'dry-1': {
    id: 'dry-1',
    state: 'DRY',
    mode: 'dry',
    variant: 1,
    webpFile: 'dry-1.webp',
    pngFile: 'dry-1.png',
    loopSec: 11,
    focus: [0.58, 0.48],
    webpKb: 154.3,
    pngKb: 1716.1,
    motionNote: 'Seamless flow-advected high cloud drift, faint horizon haze breath, Elliott Bay ripple (11s loop)',
  },
  'dry-2': {
    id: 'dry-2',
    state: 'DRY',
    mode: 'dry',
    variant: 2,
    webpFile: 'dry-2.webp',
    pngFile: 'dry-2.png',
    loopSec: 10,
    focus: [0.62, 0.48],
    webpKb: 124.7,
    pngKb: 1576.6,
    motionNote: 'Glassy Lake Union Space Needle reflection shimmer and high pewter cloud drift (10s loop)',
  },
  'raining-1': {
    id: 'raining-1',
    state: 'RAINING',
    mode: 'rain',
    variant: 1,
    webpFile: 'raining-1.webp',
    pngFile: 'raining-1.png',
    loopSec: 8,
    focus: [0.56, 0.5],
    webpKb: 258.0,
    pngKb: 1942.0,
    motionNote: 'Rain-rippled Puget Sound surface shimmer, wet cedar sheen, and 8s periodic rain cadence (8s loop)',
  },
  'raining-2': {
    id: 'raining-2',
    state: 'RAINING',
    mode: 'rain',
    variant: 2,
    webpFile: 'raining-2.webp',
    pngFile: 'raining-2.png',
    loopSec: 8,
    focus: [0.52, 0.5],
    webpKb: 343.3,
    pngKb: 2286.0,
    motionNote: 'Wet emerald fern/cedar specular shimmer, subtle canopy sway, and misty forest rain cadence (8s loop)',
  },
  'snowing-1': {
    id: 'snowing-1',
    state: 'SNOWING',
    mode: 'snow',
    variant: 1,
    webpFile: 'snowing-1.webp',
    pngFile: 'snowing-1.png',
    loopSec: 9,
    focus: [0.58, 0.5],
    webpKb: 290.6,
    pngKb: 2070.8,
    motionNote: 'Multi-depth falling snow, warm craftsman porch-light breath, and wet twilight road shimmer (9s loop)',
  },
  'snowing-2': {
    id: 'snowing-2',
    state: 'SNOWING',
    mode: 'snow',
    variant: 2,
    webpFile: 'snowing-2.webp',
    pngFile: 'snowing-2.png',
    loopSec: 9,
    focus: [0.6, 0.52],
    webpKb: 272.8,
    pngKb: 2076.0,
    motionNote: 'Green Lake dark water ripple, warm park lamp glow breath, and light-tinted falling snow (9s loop)',
  },
};

/** Recommended living plate per weather state for dev ?plates=new preview. */
export const RECOMMENDED_LIVING_PLATES: Record<WeatherState, LivingPlateSpec> = {
  RAINIER_OUT: LIVING_PLATE_SPECS['rainier-out-1'],
  DRY: LIVING_PLATE_SPECS['dry-2'],
  RAINING: LIVING_PLATE_SPECS['raining-1'],
  SNOWING: LIVING_PLATE_SPECS['snowing-2'],
};
