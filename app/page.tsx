'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BackgroundVideo, type DevPlateMode } from '@/components/BackgroundVideo';
import { WeatherOverlay } from '@/components/WeatherOverlay';
import { Footer } from '@/components/Footer';
import { isWeatherState, type WeatherData, type WeatherState } from '@/types/weather';

const REFRESH_INTERVAL = 60 * 1000; // 1 minute in milliseconds
// Focus and visibilitychange usually fire together when a tab returns; skip
// back-to-back refetches inside this window.
const MIN_REFETCH_GAP = 10 * 1000;
const SESSION_CACHE_KEY = 'rain-or-rainier:last-weather';

function createInitialPlaceholder(overrideState: WeatherState | null): WeatherData {
  return {
    state: overrideState,
    temperature: null,
    feelsLike: null,
    precipitationChance: null,
    visibility: null,
    timestamp: new Date(0).toISOString(),
    dataStatus: 'fresh',
  };
}

function FirstPaintShell() {
  return (
    <main className="relative w-full h-viewport overflow-hidden">
      <BackgroundVideo state="DRY" />
      <WeatherOverlay data={createInitialPlaceholder(null)} isUpdating />
      <Footer />
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<FirstPaintShell />}>
      <WeatherHome />
    </Suspense>
  );
}

function WeatherHome() {
  const searchParams = useSearchParams();
  const stateOverride = searchParams.get('state');
  const platesParam = searchParams.get('plates');
  const debug = searchParams.get('debug');

  const resolvedDevOverride: WeatherState | null =
    stateOverride &&
    process.env.NODE_ENV === 'development' &&
    isWeatherState(stateOverride.toUpperCase())
      ? (stateOverride.toUpperCase() as WeatherState)
      : null;

  // Dev-only preview flag (?plates=new | ?plates=veo) — compiled out of production bundles
  const plateMode: DevPlateMode =
    process.env.NODE_ENV === 'development' && platesParam?.toLowerCase() === 'new'
      ? 'new'
      : process.env.NODE_ENV === 'development' && platesParam?.toLowerCase() === 'veo'
        ? 'veo'
        : 'prod';

  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [fetchMetrics, setFetchMetrics] = useState<{
    durationMs: number;
    ageSeconds?: number;
    cacheControl?: string;
    responseDate?: string;
  } | null>(null);

  const isDebugMode =
    debug?.toLowerCase() === 'true' || debug === '1';

  const lastFetchStartedAt = useRef(0);

  // Hydrate last known weather from sessionStorage immediately on mount (if no dev override)
  // so repeat checks render live values on frame 0 without waiting on network.
  useEffect(() => {
    if (resolvedDevOverride) return;
    try {
      const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as WeatherData;
      if (parsed && parsed.state) {
        setWeatherData(prev => prev ?? { ...parsed, dataStatus: 'stale' });
      }
    } catch {
      // Ignore storage access errors
    }
  }, [resolvedDevOverride]);

  const fetchWeather = useCallback(async () => {
    const startTime = performance.now();
    lastFetchStartedAt.current = Date.now();

    try {
      const response = await fetch('/api/weather', {
        cache: 'no-store',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch weather data');
      }

      const data: WeatherData = await response.json();
      const durationMs = Math.round(performance.now() - startTime);

      setFetchMetrics({
        durationMs,
        ageSeconds: response.headers.get('age')
          ? Number(response.headers.get('age'))
          : undefined,
        cacheControl: response.headers.get('cache-control') ?? undefined,
        responseDate: response.headers.get('date') ?? undefined,
      });
      setLastUpdated(Date.now());

      if (!resolvedDevOverride && data.state && data.dataStatus === 'fresh') {
        try {
          window.sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(data));
        } catch {
          // Ignore storage quota/privacy errors
        }
      }

      // Allow overriding state via URL parameter for testing (e.g. ?state=SNOWING)
      // (dev builds only — the check is compiled out of production bundles)
      if (resolvedDevOverride) {
        data.state = resolvedDevOverride;
      }

      setWeatherData(data);
      setError(false);
    } catch (err) {
      console.error('Error fetching weather:', err);
      // If dev override is active, keep displaying the overridden scene even if upstream fails.
      if (resolvedDevOverride) {
        setWeatherData(prev => prev ?? createInitialPlaceholder(resolvedDevOverride));
        setError(false);
      } else {
        setError(true);
      }
    } finally {
      setLoading(false);
    }
  }, [resolvedDevOverride]);

  useEffect(() => {
    // Initial fetch
    fetchWeather();

    // Set up auto-refresh interval and focus/visibility refresh
    // Don't poll while the tab is hidden; we refetch when it comes back.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchWeather();
      }
    }, REFRESH_INTERVAL);

    const refetchIfIdle = () => {
      if (Date.now() - lastFetchStartedAt.current >= MIN_REFETCH_GAP) {
        fetchWeather();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refetchIfIdle();
      }
    };

    window.addEventListener('focus', refetchIfIdle);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Cleanup interval on unmount
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refetchIfIdle);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchWeather]);

  if (!loading && (error || !weatherData || !weatherData.state)) {
    return (
      <main className="fixed inset-0 flex items-center justify-center bg-[radial-gradient(120%_90%_at_20%_0%,#3b4654_0%,#1c222b_55%,#12161c_100%)]">
        <div className="text-center space-y-4 px-6 animate-rise" role="alert">
          <h1 className="text-cream font-serif font-bold tracking-[-0.04em] text-5xl sm:text-7xl">
            Weather Unavailable
          </h1>
          <p className="text-white/75 font-sans text-base sm:text-lg">Please try again later.</p>
          <button
            onClick={() => {
              setLoading(true);
              fetchWeather();
            }}
            className="mt-6 px-7 py-3 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white font-sans text-sm tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  // Render meaningful first paint immediately (headline, scene, metrics frame, footer)
  // while /api/weather resolves — never block behind a full-screen spinner.
  const activeData = weatherData ?? createInitialPlaceholder(resolvedDevOverride);
  const sceneState: WeatherState =
    activeData.state && activeData.state !== 'UNKNOWN'
      ? activeData.state
      : resolvedDevOverride ?? 'DRY';

  return (
    <main className="relative w-full h-viewport overflow-hidden">
      <BackgroundVideo state={sceneState} plateMode={plateMode} />
      <WeatherOverlay data={activeData} isUpdating={loading && !weatherData} />
      <Footer />
      {isDebugMode ? (
        <div className="absolute bottom-4 left-4 z-50 max-w-xs rounded-lg bg-black/70 p-3 text-xs font-mono text-white shadow-lg">
          <div className="text-sm font-semibold">Weather Debug</div>
          <div className="mt-1 space-y-1">
            <div>
              Last fetch:{' '}
              {lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : '—'}
            </div>
            <div>
              Duration: {fetchMetrics ? `${fetchMetrics.durationMs} ms` : '—'}
            </div>
            <div>
              Cache age:{' '}
              {fetchMetrics?.ageSeconds !== undefined ? `${fetchMetrics.ageSeconds}s` : '—'}
            </div>
            <div className="truncate">
              Cache-Control: {fetchMetrics?.cacheControl ?? '—'}
            </div>
            <div className="truncate">
              Response date: {fetchMetrics?.responseDate ?? '—'}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
