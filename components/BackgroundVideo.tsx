'use client';

import { useEffect, useRef, useState } from 'react';
import type { WeatherState } from '@/types/weather';
import { seasonThemes } from '@/lib/season-theme';
import { Atmosphere } from '@/components/Atmosphere';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { useSubtleParallax } from '@/lib/use-subtle-parallax';

interface BackgroundVideoProps {
  state: WeatherState;
}

const STATE_CROSSFADE_MS = 1350;

interface SceneLayerProps {
  state: WeatherState;
  isIncoming: boolean;
  reducedMotion: boolean;
}

function SceneLayer({ state, isIncoming, reducedMotion }: SceneLayerProps) {
  const theme = seasonThemes[state];
  const crossfadeSec = theme.crossfadeSec;
  const crossfadeMs = Math.round(crossfadeSec * 1000);
  const deckARef = useRef<HTMLVideoElement>(null);
  const deckBRef = useRef<HTMLVideoElement>(null);
  const activeDeckRef = useRef<0 | 1>(0);
  const crossfadingRef = useRef(false);
  const pauseTimerRef = useRef<number | null>(null);

  const [activeDeck, setActiveDeck] = useState<0 | 1>(0);
  const [fadingFrom, setFadingFrom] = useState<0 | 1 | null>(null);
  const [deckReady, setDeckReady] = useState<[boolean, boolean]>([false, false]);

  useEffect(() => {
    const deckA = deckARef.current;
    const deckB = deckBRef.current;
    activeDeckRef.current = 0;
    crossfadingRef.current = false;
    setActiveDeck(0);
    setFadingFrom(null);
    setDeckReady([false, false]);

    if (reducedMotion || !deckA || !deckB) return;

    let deckBLoaded = false;

    const startDeck = (video: HTMLVideoElement) => {
      video.currentTime = 0;
      video.playbackRate = theme.playbackRate;
      // Autoplay can be refused (e.g. iOS Low Power Mode). The poster covers
      // the frame seamlessly, so refusal is handled silently.
      video.play().catch(() => {});
    };

    // Primary deck already starts loading via preload="metadata" on the freshly keyed SceneLayer;
    // avoid aborting/restarting it with a redundant load(), and lazy-load deck B only before the loop seam.
    startDeck(deckA);

    const onTimeUpdate = (deckIndex: 0 | 1) => {
      if (activeDeckRef.current !== deckIndex || crossfadingRef.current) return;
      const current = deckIndex === 0 ? deckA : deckB;
      const nextIndex: 0 | 1 = deckIndex === 0 ? 1 : 0;
      const next = nextIndex === 0 ? deckA : deckB;

      const { duration, currentTime } = current;
      // Only crossfade clips long enough to dissolve smoothly; shorter clips fall back to ended restart.
      if (!Number.isFinite(duration) || duration < crossfadeSec * 2.4) return;

      const remaining = duration - currentTime;
      // Warm up deck B once deck A is well underway and approaching the loop seam.
      if (!deckBLoaded && remaining <= crossfadeSec * 2.6) {
        deckBLoaded = true;
        deckB.load();
      }
      if (remaining > crossfadeSec) return;

      crossfadingRef.current = true;
      next.currentTime = 0;
      next.playbackRate = theme.playbackRate;
      next
        .play()
        .then(() => {
          activeDeckRef.current = nextIndex;
          // Keep outgoing deck opaque underneath while incoming deck dissolves in on top
          // (true 100%-opaque optical dissolve with zero poster bleed-through).
          setFadingFrom(deckIndex);
          setActiveDeck(nextIndex);
          setDeckReady(prev =>
            nextIndex === 0 ? [true, prev[1]] : [prev[0], true]
          );

          if (pauseTimerRef.current !== null) {
            window.clearTimeout(pauseTimerRef.current);
          }
          pauseTimerRef.current = window.setTimeout(() => {
            current.pause();
            current.currentTime = 0;
            setFadingFrom(null);
            crossfadingRef.current = false;
          }, crossfadeMs + 140);
        })
        .catch(() => {
          crossfadingRef.current = false;
        });
    };

    const handleTimeA = () => onTimeUpdate(0);
    const handleTimeB = () => onTimeUpdate(1);

    // Fallback when a clip is too short to crossfade or a backgrounded tab skips the seam window.
    const handleEnded = (deckIndex: 0 | 1) => {
      if (activeDeckRef.current !== deckIndex || crossfadingRef.current) return;
      const current = deckIndex === 0 ? deckA : deckB;
      current.currentTime = 0;
      current.playbackRate = theme.playbackRate;
      current.play().catch(() => {});
    };
    const handleEndedA = () => handleEnded(0);
    const handleEndedB = () => handleEnded(1);

    deckA.addEventListener('timeupdate', handleTimeA);
    deckB.addEventListener('timeupdate', handleTimeB);
    deckA.addEventListener('ended', handleEndedA);
    deckB.addEventListener('ended', handleEndedB);

    return () => {
      deckA.removeEventListener('timeupdate', handleTimeA);
      deckB.removeEventListener('timeupdate', handleTimeB);
      deckA.removeEventListener('ended', handleEndedA);
      deckB.removeEventListener('ended', handleEndedB);
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
      }
      deckA.pause();
      deckB.pause();
    };
  }, [state, reducedMotion, crossfadeSec, crossfadeMs, theme.playbackRate]);

  const deckClass = (index: 0 | 1) => {
    const isIncoming = activeDeck === index && deckReady[index];
    const isOutgoing = fadingFrom === index;
    const zClass = isIncoming ? 'z-10' : 'z-0';
    const opacityClass = isIncoming || isOutgoing ? 'opacity-100' : 'opacity-0';
    // Only animate opacity on the incoming top deck so the outgoing deck stays solid beneath it.
    const transitionClass = isIncoming ? 'transition-opacity ease-in-out' : '';
    return `absolute inset-0 w-full h-full object-cover ${zClass} ${opacityClass} ${transitionClass}`;
  };

  return (
    <div
      className={`absolute inset-0 w-full h-full ${isIncoming ? 'animate-scene-crossfade' : ''}`}
      style={{ backgroundColor: theme.base }}
    >
      {/* Media plate: poster + dual-deck seamless loop video with subtle in-scene light life */}
      <div
        className={`season-media-plane season-life--${theme.atmosphere} absolute inset-0 w-full h-full`}
      >
        {/* High-priority WebP poster — decoded asynchronously so text/overlay paint is never blocked */}
        <img
          src={theme.poster}
          alt=""
          fetchPriority="high"
          decoding="async"
          className={`absolute inset-0 w-full h-full object-cover ${
            !reducedMotion ? 'animate-poster-drift' : ''
          }`}
          style={{
            objectPosition: theme.posterPosition,
            filter: theme.filter,
          }}
        />

        {/* Dual-deck video loop: no native loop attribute so outgoing deck never wraps mid-dissolve,
            and decks only reveal via onPlaying so refused autoplay (e.g. iOS Low Power Mode) keeps the poster visible. */}
        {!reducedMotion && (
          <>
            <video
              ref={deckARef}
              className={deckClass(0)}
              style={{
                objectPosition: theme.posterPosition,
                filter: theme.filter,
                transitionDuration: `${crossfadeMs}ms`,
              }}
              autoPlay
              muted
              playsInline
              preload="metadata"
              poster={theme.poster}
              onPlaying={() => setDeckReady(prev => [true, prev[1]])}
            >
              <source src={theme.video} type="video/mp4" />
            </video>

            <video
              ref={deckBRef}
              className={deckClass(1)}
              style={{
                objectPosition: theme.posterPosition,
                filter: theme.filter,
                transitionDuration: `${crossfadeMs}ms`,
              }}
              muted
              playsInline
              preload="none"
              poster={theme.poster}
              onPlaying={() => setDeckReady(prev => [prev[0], true])}
            >
              <source src={theme.video} type="video/mp4" />
            </video>
          </>
        )}
      </div>

      {/* Colour grade: pulls each piece of footage into its season's palette */}
      <div className="absolute inset-0" style={{ background: theme.grade }} />

      {/* Directional ambient light bloom matching each scene's real light source */}
      <div className="season-light-plane absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0 mix-blend-screen animate-light-breathe"
          style={{ background: theme.lightBloom }}
        />
      </div>

      {/* Ambient atmospheric depth plane (alpenglow, haze, rain, snow) */}
      <div className="season-atmo-plane absolute inset-0">
        <Atmosphere kind={theme.atmosphere} />
      </div>

      {/* Subtle 35mm film grain unifying video compression and overlays */}
      <div
        className="absolute inset-0 season-grain pointer-events-none"
        style={{ opacity: theme.grainOpacity }}
      />

      {/* Readability scrim: sculpted behind headline and metrics */}
      <div className="absolute inset-0" style={{ background: theme.scrim }} />

      {/* Soft cinema vignette to frame the composition */}
      <div className="absolute inset-0 season-vignette" />
    </div>
  );
}

export function BackgroundVideo({ state }: BackgroundVideoProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const prevStateRef = useRef<WeatherState>(state);
  const [outgoingState, setOutgoingState] = useState<WeatherState | null>(null);

  useSubtleParallax(containerRef);

  useEffect(() => {
    const prev = prevStateRef.current;
    if (state === prev) return;
    prevStateRef.current = state;

    if (reducedMotion) {
      setOutgoingState(null);
      return;
    }

    setOutgoingState(prev);
  }, [state, reducedMotion]);

  // Dedicated cleanup timer keyed only on outgoingState so changing state
  // never cancels the unmount of the previous scene's video and canvas layers.
  useEffect(() => {
    if (!outgoingState) return;
    if (reducedMotion) {
      setOutgoingState(null);
      return;
    }

    const timer = window.setTimeout(() => {
      setOutgoingState(null);
    }, STATE_CROSSFADE_MS);

    return () => window.clearTimeout(timer);
  }, [outgoingState, reducedMotion]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-0 isolate w-full h-full overflow-hidden"
      style={{ backgroundColor: seasonThemes[state].base }}
      aria-hidden="true"
    >
      {outgoingState && (
        <div className="absolute inset-0 z-0">
          <SceneLayer
            key={`out-${outgoingState}`}
            state={outgoingState}
            isIncoming={false}
            reducedMotion={reducedMotion}
          />
        </div>
      )}

      <div className="absolute inset-0 z-10">
        <SceneLayer
          key={`in-${state}`}
          state={state}
          isIncoming={outgoingState !== null}
          reducedMotion={reducedMotion}
        />
      </div>
    </div>
  );
}
