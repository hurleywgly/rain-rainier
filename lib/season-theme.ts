import type { WeatherState } from '@/types/weather';

/**
 * Presentation-only art direction for each weather state ("season").
 * Nothing here affects how the state is determined — it only styles it.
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
  /** Per-state filmic colour treatment applied to footage & poster plate. */
  filter: string;
  /** Colour-grade wash laid over the footage to unify it with the palette. */
  grade: string;
  /** Directional ambient light layer (screen-blended, breathes gently). */
  lightBloom: string;
  /** Readability scrim — darkens behind the headline and the metrics row. */
  scrim: string;
  /** Accent used for labels, the rule, and small UI details. */
  accent: string;
  /** Soft glow behind the headline so it lifts off busy footage. */
  glow: string;
  /** Subtle 35mm film grain opacity to unify video compression and overlays. */
  grainOpacity: number;
  /** Which ambient layer to render on top of the footage. */
  atmosphere: 'alpenglow' | 'haze' | 'rain' | 'snow';
}

export const seasonThemes: Record<WeatherState, SeasonTheme> = {
  // Clear, crisp alpine sky with warm golden-hour alpenglow from upper right.
  RAINIER_OUT: {
    poster: '/images/rainier-out.webp',
    video: '/videos/rainier-out.mp4',
    base: '#242e40',
    posterPosition: '52% 42%',
    filter: 'contrast(1.06) saturate(1.09) brightness(1.01)',
    grade:
      'linear-gradient(155deg, rgba(24,38,64,0.22) 0%, rgba(255,186,126,0.14) 44%, rgba(255,154,96,0.08) 68%, rgba(16,22,36,0.26) 100%)',
    lightBloom:
      'radial-gradient(52% 44% at 78% 20%, rgba(255,204,142,0.34) 0%, rgba(255,172,118,0.12) 45%, rgba(255,160,110,0) 75%), radial-gradient(40% 30% at 64% 48%, rgba(255,216,170,0.12) 0%, rgba(255,216,170,0) 70%)',
    scrim:
      'radial-gradient(115% 65% at 0% 0%, rgba(16,22,38,0.62) 0%, rgba(16,22,38,0.24) 46%, rgba(16,22,38,0) 72%), linear-gradient(0deg, rgba(12,16,28,0.82) 0%, rgba(12,16,28,0.4) 28%, rgba(12,16,28,0) 56%)',
    accent: '#F6C98B',
    glow: 'rgba(255, 196, 140, 0.38)',
    grainOpacity: 0.032,
    atmosphere: 'alpenglow',
  },
  // Puget Sound pewter — misty teal-grey overcast framing the Space Needle.
  DRY: {
    poster: '/images/dry.webp',
    video: '/videos/dry.mp4',
    base: '#313a42',
    posterPosition: '38% 48%',
    filter: 'contrast(1.04) saturate(0.88) brightness(0.98)',
    grade:
      'linear-gradient(180deg, rgba(168,190,204,0.14) 0%, rgba(92,114,128,0.12) 48%, rgba(30,38,48,0.22) 100%)',
    lightBloom:
      'radial-gradient(58% 42% at 66% 24%, rgba(214,228,238,0.2) 0%, rgba(188,208,220,0.08) 48%, rgba(188,208,220,0) 76%)',
    scrim:
      'radial-gradient(120% 68% at 0% 0%, rgba(22,28,36,0.62) 0%, rgba(22,28,36,0.24) 46%, rgba(22,28,36,0) 72%), linear-gradient(0deg, rgba(18,22,28,0.84) 0%, rgba(18,22,28,0.4) 30%, rgba(18,22,28,0) 58%)',
    accent: '#C9D6E2',
    glow: 'rgba(200, 214, 228, 0.24)',
    grainOpacity: 0.036,
    atmosphere: 'haze',
  },
  // Deep Pacific Northwest evergreen and wet slate with luminous rain mist.
  RAINING: {
    poster: '/images/raining.webp',
    video: '/videos/raining.mp4',
    base: '#121d1b',
    posterPosition: '46% 50%',
    filter: 'contrast(1.08) saturate(1.07) brightness(0.93)',
    grade:
      'linear-gradient(170deg, rgba(30,62,58,0.28) 0%, rgba(18,38,38,0.14) 52%, rgba(7,15,16,0.34) 100%)',
    lightBloom:
      'radial-gradient(48% 55% at 62% 16%, rgba(188,224,222,0.18) 0%, rgba(140,188,186,0.06) 52%, rgba(140,188,186,0) 78%)',
    scrim:
      'radial-gradient(118% 68% at 0% 0%, rgba(7,15,15,0.68) 0%, rgba(7,15,15,0.3) 46%, rgba(7,15,15,0) 72%), linear-gradient(0deg, rgba(5,11,12,0.86) 0%, rgba(5,11,12,0.42) 30%, rgba(5,11,12,0) 58%)',
    accent: '#9FD3C7',
    glow: 'rgba(120, 190, 178, 0.28)',
    grainOpacity: 0.04,
    atmosphere: 'rain',
  },
  // Blue-slate winter quiet — sculpted dark-slate scrim lifts cream type off bright snow.
  SNOWING: {
    poster: '/images/snowing.webp',
    video: '/videos/snowing.mp4',
    base: '#4e5b6e',
    posterPosition: '58% 54%',
    filter: 'contrast(1.04) saturate(0.95) brightness(0.96)',
    grade:
      'linear-gradient(180deg, rgba(96,128,172,0.26) 0%, rgba(148,176,210,0.12) 48%, rgba(32,46,72,0.24) 100%)',
    lightBloom:
      'radial-gradient(54% 40% at 32% 28%, rgba(220,236,255,0.2) 0%, rgba(180,208,242,0.06) 52%, rgba(180,208,242,0) 78%)',
    scrim:
      'radial-gradient(132% 80% at 0% 0%, rgba(18,28,48,0.8) 0%, rgba(18,28,48,0.44) 46%, rgba(18,28,48,0) 74%), linear-gradient(0deg, rgba(16,24,42,0.88) 0%, rgba(16,24,42,0.52) 32%, rgba(16,24,42,0) 60%)',
    accent: '#CFE3FF',
    glow: 'rgba(170, 200, 240, 0.34)',
    grainOpacity: 0.032,
    atmosphere: 'snow',
  },
};
