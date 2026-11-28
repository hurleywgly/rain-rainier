'use client';

import { useMemo, type CSSProperties } from 'react';
import type { WeatherData, WeatherDisplayState, WeatherState } from '@/types/weather';
import { seasonThemes } from '@/lib/season-theme';

interface WeatherOverlayProps {
  data: WeatherData;
  isUpdating?: boolean;
}

const stateTextMap: Record<WeatherDisplayState, string> = {
  RAINING: "It's Raining.",
  RAINIER_OUT: "Rainier is Out.",
  DRY: "It's Dry.",
  SNOWING: "It's Snowing.",
  UNKNOWN: 'Conditions Unknown.',
};

function resolveThemeState(state: WeatherDisplayState | null): WeatherState {
  if (!state || state === 'UNKNOWN') return 'DRY';
  return state;
}

function getTimeAgo(timestamp: string): string {
  const now = new Date();
  const then = new Date(timestamp);
  const diffMs = now.getTime() - then.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return 'just now';
  if (diffMins === 1) return '1 min ago';
  if (diffMins < 60) return `${diffMins} mins ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours === 1) return '1 hour ago';
  return `${diffHours} hours ago`;
}

interface MetricProps {
  label: string;
  value: number | null;
  unit: string;
  hero?: boolean;
  delay: number;
}

function formatMetricNumber(value: number): number {
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function Metric({ label, value, unit, hero = false, delay }: MetricProps) {
  const hasValue = value !== null && Number.isFinite(value);

  return (
    <div className="flex flex-col min-w-0 animate-rise" style={{ animationDelay: `${delay}ms` }}>
      <div
        className={`font-serif italic tracking-[0.015em] text-[color:var(--season-accent)] mb-1.5 sm:mb-2 ${
          hero ? 'text-xl sm:text-lg md:text-xl xl:text-2xl' : 'text-[15px] min-[390px]:text-base sm:text-lg md:text-xl xl:text-2xl'
        }`}
      >
        {label}
      </div>
      <div className="text-white season-text-shadow tabular-nums whitespace-nowrap">
        {hasValue ? (
          <>
            <span
              className={`font-sans font-medium leading-none tracking-[-0.03em] ${
                hero
                  ? 'text-[76px] min-[390px]:text-[80px] sm:text-5xl md:text-[56px] xl:text-[64px]'
                  : 'text-3xl min-[390px]:text-4xl sm:text-5xl md:text-[56px] xl:text-[64px]'
              }`}
            >
              {formatMetricNumber(value)}
            </span>
            <span
              className={`font-sans font-light text-white/80 ${
                hero ? 'text-5xl sm:text-3xl md:text-[34px] xl:text-4xl' : 'text-lg min-[390px]:text-xl sm:text-3xl md:text-[34px] xl:text-4xl'
              } ${unit === '°' ? 'align-top' : 'ml-0.5 sm:ml-1'}`}
            >
              {unit}
            </span>
          </>
        ) : (
          <span
            className={`font-sans font-light leading-none text-white/60 ${
              hero
                ? 'text-[76px] min-[390px]:text-[80px] sm:text-5xl md:text-[56px] xl:text-[64px]'
                : 'text-3xl min-[390px]:text-4xl sm:text-5xl md:text-[56px] xl:text-[64px]'
            }`}
          >
            <span aria-hidden="true">—</span>
            <span className="sr-only">{label} unavailable</span>
          </span>
        )}
      </div>
    </div>
  );
}

export function WeatherOverlay({ data, isUpdating = false }: WeatherOverlayProps) {
  const timeAgo = useMemo(() => getTimeAgo(data.timestamp), [data.timestamp]);
  const isStale = data.dataStatus === 'stale';
  const isError = data.dataStatus === 'error';
  const displayState: WeatherDisplayState | null = data.state;
  const isUnknown = displayState === 'UNKNOWN';
  const theme = seasonThemes[resolveThemeState(displayState)];

  const themeVars = {
    '--season-accent': theme.accent,
    '--season-glow': theme.glow,
  } as CSSProperties;

  const headlineText = displayState ? stateTextMap[displayState] : 'Checking Sky…';

  return (
    <div
      className="short-landscape-container relative z-10 flex flex-col h-full w-full max-w-full overflow-x-clip px-6 sm:px-10 md:px-14 lg:px-20 xl:px-36 pt-16 sm:pt-14 md:pt-16 lg:pt-14 xl:pt-24 pb-24 xl:pb-28"
      style={themeVars}
    >
      {/* Main headline - upper left */}
      {/* Monotonic fluid scale across mobile, tablet portrait/landscape, and desktop */}
      <h1
        key={displayState ?? 'loading'}
        aria-live="polite"
        className="short-landscape-headline font-serif font-bold text-cream leading-[0.92] tracking-[-0.048em] season-headline -ml-[0.025em]"
      >
        <span className="short-landscape-city block text-[clamp(42px,11.5vw,48px)] sm:text-[clamp(56px,7.5vw,76px)] md:text-[clamp(68px,7.5vw,84px)] lg:text-[clamp(76px,7vw,120px)] animate-rise">
          Seattle,
        </span>
        <span
          className="short-landscape-state block text-[clamp(50px,14.5vw,64px)] sm:text-[clamp(68px,9.5vw,88px)] md:text-[clamp(80px,9.8vw,104px)] lg:text-[clamp(96px,9.8vw,180px)] xl:text-[clamp(112px,10.5vw,180px)] mt-1.5 sm:mt-2 animate-rise"
          style={{ animationDelay: '40ms' }}
        >
          {headlineText}
        </span>
      </h1>

      {/* Spacer to push weather data to bottom */}
      <div className="flex-1" />

      {/* Status line: freshness + any data warning */}
      <div
        className="short-landscape-status mb-4 sm:mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 font-sans font-light text-xs sm:text-[13px] tracking-[0.03em] text-white/75 animate-rise"
        style={{ animationDelay: '70ms' }}
      >
        <span className="inline-flex items-center gap-2">
          <span
            className="w-1.5 h-1.5 rounded-full animate-dot-pulse"
            style={{
              backgroundColor: theme.accent,
              boxShadow: `0 0 8px ${theme.accent}`,
            }}
            aria-hidden="true"
          />
          {isUpdating ? 'Updating conditions…' : `Updated ${timeAgo}`}
        </span>
        {(isError || isStale || isUnknown) && (
          <span className="inline-flex items-center gap-2" role="status">
            <span
              className={`w-1.5 h-1.5 rounded-full ${isError ? 'bg-amber-400' : 'bg-yellow-400'}`}
              aria-hidden="true"
            />
            {isError
              ? 'Weather data may be unavailable'
              : isUnknown
                ? 'Precipitation status unavailable'
                : 'Data may be outdated'}
          </span>
        )}
      </div>

      {/* Hairline rule in the season's accent — draws smoothly from left */}
      <div
        key={`rule-${displayState ?? 'loading'}`}
        className="short-landscape-rule h-px w-full max-w-5xl mb-6 sm:mb-7 xl:mb-8 origin-left animate-rule-reveal"
        style={{
          animationDelay: '90ms',
          background: `linear-gradient(90deg, ${theme.accent} 0%, ${theme.accent}55 38%, transparent 100%)`,
        }}
        aria-hidden="true"
      />

      {/* Weather data - bottom left */}
      {/* Mobile (<640px): Hero Temp + Row of 3 */}
      {/* Tablet Portrait (640-1023px): Balanced 2x2 grid */}
      {/* Short Landscape (<=500px tall): Compact 4-across row */}
      {/* Tablet Landscape & Desktop (1024px+): Horizontal row of all 4 */}
      <div className="short-landscape-metrics flex flex-col sm:grid sm:grid-cols-2 sm:max-w-lg md:max-w-xl lg:max-w-none lg:flex lg:flex-row lg:items-end gap-6 sm:gap-x-12 sm:gap-y-6 md:gap-x-16 md:gap-y-7 lg:gap-10 xl:gap-16 mb-6 xl:mb-10">
        <Metric label="Temperature" value={data.temperature} unit="°" hero delay={100} />

        {/* Secondary Metrics Container - Row on Mobile, flattened on Tablet/Desktop */}
        <div className="short-landscape-secondary flex flex-row justify-between sm:contents gap-3">
          <Metric label="Feels Like" value={data.feelsLike} unit="°" delay={130} />
          <Metric
            label="Precipitation"
            value={data.precipitationChance}
            unit="%"
            delay={160}
          />
          <Metric label="Visibility" value={data.visibility} unit="mi" delay={190} />
        </div>
      </div>
    </div>
  );
}
