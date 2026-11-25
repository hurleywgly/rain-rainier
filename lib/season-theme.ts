import type { WeatherState } from '@/types/weather';

/**
 * Presentation-only art direction for each weather state ("season").
 * Nothing here affects how the state is determined — it only styles it.
 *
 * Principle: let the Seattle scene stay vivid and unobstructed; keep grading,
 * scrims, and atmosphere subtle so they live inside the scene rather than
 * veiling it.
 */
export interface SeasonTheme {
  /** Poster still (optimized WebP) shown immediately and for reduced motion. */
  poster: string;
  /** Looping background video. */
  video: string;
  /** Solid fallback while the poster is still decoding. */
  base: string;
  /** Focal point framing across portrait mobile and landscape desktop crops. */
  posterPosition: string;
  /** Per-state filmic colour treatment applied directly to footage & poster plate. */
  filter: string;
  /** Subtle playback pacing tailored to each scene's natural cadence. */
  playbackRate: number;
  /** Optical A/B dissolve duration (seconds) across loop boundaries. */
  crossfadeSec: number;
  /** Light directional colour wash — never dims or dulls the hero subject. */
  grade: string;
  /** Localized ambient light shift matching each scene's real light source. */
  lightBloom: string;
  /** Focused readability scrim protecting only headline & bottom metrics zones. */
  scrim: string;
  /** Accent used for labels, the rule, and small UI details. */
  accent: string;
  /** Soft glow behind the headline so it lifts cleanly without heavy dark scrims. */
  glow: string;
  /** Whisper-thin film grain opacity (kept low so scenes stay razor-sharp). */
  grainOpacity: number;
  /** Which subtle ambient layer to render inside the scene. */
  atmosphere: 'alpenglow' | 'haze' | 'rain' | 'snow';
}

export const seasonThemes: Record<WeatherState, SeasonTheme> = {
  // Vivid golden-hour alpenglow on Mount Rainier with crisp deep cobalt sky.
  RAINIER_OUT: {
    poster: '/images/rainier-out.webp',
    video: '/videos/rainier-out.mp4',
    base: '#202b3d',
    posterPosition: '52% 42%',
    filter: 'contrast(1.07) saturate(1.15) brightness(1.02)',
    playbackRate: 0.94,
    crossfadeSec: 1.35,
    grade:
      'linear-gradient(155deg, rgba(20,36,64,0.1) 0%, rgba(255,190,130,0.08) 46%, rgba(16,22,36,0.12) 100%)',
    lightBloom:
      'radial-gradient(44% 38% at 76% 24%, rgba(255,208,148,0.24) 0%, rgba(255,178,120,0.08) 48%, rgba(255,160,110,0) 76%)',
    scrim:
      'radial-gradient(92% 52% at 0% 0%, rgba(14,20,36,0.5) 0%, rgba(14,20,36,0.16) 44%, rgba(14,20,36,0) 68%), linear-gradient(0deg, rgba(10,14,26,0.72) 0%, rgba(10,14,26,0.28) 22%, rgba(10,14,26,0) 44%)',
    accent: '#F6C98B',
    glow: 'rgba(255, 198, 138, 0.42)',
    grainOpacity: 0.014,
    atmosphere: 'alpenglow',
  },
  // Crisp, vivid Puget Sound pewter-teal skyline — no muddy desaturation or heavy haze veil.
  DRY: {
    poster: '/images/dry.webp',
    video: '/videos/dry.mp4',
    base: '#2c3740',
    posterPosition: '38% 48%',
    filter: 'contrast(1.07) saturate(1.14) brightness(1.04)',
    playbackRate: 0.92,
    crossfadeSec: 1.4,
    grade:
      'linear-gradient(180deg, rgba(190,214,228,0.06) 0%, rgba(110,136,152,0) 48%, rgba(22,30,38,0.12) 100%)',
    lightBloom:
      'radial-gradient(46% 32% at 68% 20%, rgba(226,238,246,0.16) 0%, rgba(200,220,232,0.04) 48%, rgba(200,220,232,0) 74%)',
    scrim:
      'radial-gradient(90% 50% at 0% 0%, rgba(18,26,34,0.48) 0%, rgba(18,26,34,0.16) 42%, rgba(18,26,34,0) 66%), linear-gradient(0deg, rgba(14,20,26,0.72) 0%, rgba(14,20,26,0.28) 22%, rgba(14,20,26,0) 44%)',
    accent: '#D2E0EC',
    glow: 'rgba(196, 218, 234, 0.28)',
    grainOpacity: 0.015,
    atmosphere: 'haze',
  },
  // Deep luminous Pacific Northwest emerald forest with living rain cadence.
  RAINING: {
    poster: '/images/raining.webp',
    video: '/videos/raining.mp4',
    base: '#12201d',
    posterPosition: '46% 50%',
    filter: 'contrast(1.09) saturate(1.16) brightness(0.99)',
    playbackRate: 0.98,
    crossfadeSec: 1.25,
    grade:
      'linear-gradient(170deg, rgba(22,58,52,0.12) 0%, rgba(16,38,36,0.04) 50%, rgba(6,16,16,0.18) 100%)',
    lightBloom:
      'radial-gradient(42% 48% at 62% 18%, rgba(198,232,228,0.16) 0%, rgba(148,196,192,0.05) 50%, rgba(148,196,192,0) 76%)',
    scrim:
      'radial-gradient(92% 52% at 0% 0%, rgba(6,14,14,0.54) 0%, rgba(6,14,14,0.2) 42%, rgba(6,14,14,0) 66%), linear-gradient(0deg, rgba(4,11,12,0.74) 0%, rgba(4,11,12,0.3) 22%, rgba(4,11,12,0) 44%)',
    accent: '#A5DBD0',
    glow: 'rgba(128, 202, 190, 0.32)',
    grainOpacity: 0.018,
    atmosphere: 'rain',
  },
  // Sparkling blue-slate winter quiet — focused corner scrims keep snow bright and vivid on mobile.
  SNOWING: {
    poster: '/images/snowing.webp',
    video: '/videos/snowing.mp4',
    base: '#4a5a70',
    posterPosition: '58% 54%',
    filter: 'contrast(1.08) saturate(1.08) brightness(1.02)',
    playbackRate: 0.9,
    crossfadeSec: 1.45,
    grade:
      'linear-gradient(180deg, rgba(110,148,196,0.09) 0%, rgba(160,192,228,0) 45%, rgba(28,42,68,0.1) 100%)',
    lightBloom:
      'radial-gradient(48% 36% at 34% 28%, rgba(232,244,255,0.16) 0%, rgba(196,220,248,0.04) 48%, rgba(196,220,248,0) 74%)',
    scrim:
      'radial-gradient(104% 58% at 0% 0%, rgba(16,26,46,0.6) 0%, rgba(16,26,46,0.26) 40%, rgba(16,26,46,0) 62%), linear-gradient(0deg, rgba(14,22,40,0.74) 0%, rgba(14,22,40,0.34) 22%, rgba(14,22,40,0) 42%)',
    accent: '#D8E8FF',
    glow: 'rgba(176, 208, 248, 0.38)',
    grainOpacity: 0.014,
    atmosphere: 'snow',
  },
};
