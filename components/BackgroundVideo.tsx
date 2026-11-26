'use client';

import { useEffect, useRef, useState } from 'react';
import type { WeatherState } from '@/types/weather';
import { seasonThemes } from '@/lib/season-theme';
import { Atmosphere } from '@/components/Atmosphere';
import { LivingPlate } from '@/components/LivingPlate';
import { RECOMMENDED_LIVING_PLATES } from '@/lib/living-plate-config';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { useSubtleParallax } from '@/lib/use-subtle-parallax';
import {
  appendSceneTransition,
  pruneOutgoingScenes,
  shouldRestartEndedDeck,
  type SceneEntry,
} from '@/lib/video-loop';

export type DevPlateMode = 'prod' | 'new' | 'veo';

interface BackgroundVideoProps {
  state: WeatherState;
  /** Dev-only preview mode (?plates=new | ?plates=veo). Production always stays 'prod'. */
  plateMode?: DevPlateMode;
}

const STATE_CROSSFADE_MS = 1350;

const VEO_LOOP_FILES: Record<WeatherState, string> = {
  RAINIER_OUT: 'rainier-out-veo-web.mp4',
  DRY: 'dry-veo-web.mp4',
  RAINING: 'raining-veo-web.mp4',
  SNOWING: 'snowing-veo-web.mp4',
};

interface SceneLayerProps {
  state: WeatherState;
  isIncoming: boolean;
  reducedMotion: boolean;
  plateMode: DevPlateMode;
}

function SceneLayer({ state, isIncoming, reducedMotion, plateMode }: SceneLayerProps) {
  const theme = seasonThemes[state];
  const crossfadeSec = theme.crossfadeSec;
  const crossfadeMs = Math.round(crossfadeSec * 1000);
  const deckARef = useRef<HTMLVideoElement>(null);
  const deckBRef = useRef<HTMLVideoElement>(null);
  const activeDeckRef = useRef<0 | 1>(0);
  const crossfadingRef = useRef(false);
  const handoffVersionRef = useRef(0);
  const pauseTimerRef = useRef<number | null>(null);
  const deckBWarmupTimerRef = useRef<number | null>(null);

  const [activeDeck, setActiveDeck] = useState<0 | 1>(0);
  const [fadingFrom, setFadingFrom] = useState<0 | 1 | null>(null);
  const [deckReady, setDeckReady] = useState<[boolean, boolean]>([false, false]);
  const [veoVideoPlaying, setVeoVideoPlaying] = useState(false);

  useEffect(() => {
    const deckA = deckARef.current;
    const deckB = deckBRef.current;
    activeDeckRef.current = 0;
    crossfadingRef.current = false;
    handoffVersionRef.current += 1;
    setActiveDeck(0);
    setFadingFrom(null);
    setDeckReady([false, false]);
    setVeoVideoPlaying(false);

    if (reducedMotion || plateMode !== 'prod' || !deckA || !deckB) return;

    let deckBLoaded = false;

    const restartDeck = (video: HTMLVideoElement) => {
      video.currentTime = 0;
      video.playbackRate = theme.playbackRate;
      // Autoplay can be refused (e.g. iOS Low Power Mode). The poster covers
      // the frame seamlessly, so refusal is handled silently.
      video.play().catch(() => {});
    };

    const warmDeckB = () => {
      if (deckBLoaded) return;
      deckBLoaded = true;
      deckB.load();
    };

    // Primary deck already starts loading via preload="metadata" on the freshly keyed SceneLayer;
    // warm deck B 1.4s after deck A begins playing so it is ready before the loop seam
    // without competing with initial text/poster paint.
    restartDeck(deckA);

    const onDeckAPlaying = () => {
      if (!deckBLoaded && deckBWarmupTimerRef.current === null) {
        deckBWarmupTimerRef.current = window.setTimeout(warmDeckB, 1400);
      }
    };

    const onTimeUpdate = (deckIndex: 0 | 1) => {
      if (activeDeckRef.current !== deckIndex || crossfadingRef.current) return;
      const current = deckIndex === 0 ? deckA : deckB;
      const nextIndex: 0 | 1 = deckIndex === 0 ? 1 : 0;
      const next = nextIndex === 0 ? deckA : deckB;

      const { duration, currentTime } = current;
      // Only crossfade clips long enough to dissolve smoothly; shorter clips fall back to ended restart.
      if (!Number.isFinite(duration) || duration < crossfadeSec * 2.4) return;

      const remaining = duration - currentTime;
      if (!deckBLoaded && remaining <= crossfadeSec * 2.6) {
        warmDeckB();
      }
      if (remaining > crossfadeSec) return;

      crossfadingRef.current = true;
      const version = ++handoffVersionRef.current;
      next.currentTime = 0;
      next.playbackRate = theme.playbackRate;
      next
        .play()
        .then(() => {
          // Ignore stale resolution if the active deck already restarted on `ended` or unmounted.
          if (handoffVersionRef.current !== version) {
            next.pause();
            next.currentTime = 0;
            return;
          }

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
          if (handoffVersionRef.current !== version) return;
          crossfadingRef.current = false;
          // If the visible deck ended or paused while standby play() failed, restart immediately.
          if (current.ended || current.paused) {
            restartDeck(current);
          }
        });
    };

    const handleTimeA = () => onTimeUpdate(0);
    const handleTimeB = () => onTimeUpdate(1);

    // Never allow the currently active deck to freeze on its last frame — even if a standby
    // play() handoff is still pending or was rejected, immediately restart the active deck.
    const handleEnded = (deckIndex: 0 | 1) => {
      if (!shouldRestartEndedDeck(activeDeckRef.current, deckIndex)) return;
      const current = deckIndex === 0 ? deckA : deckB;
      handoffVersionRef.current += 1;
      crossfadingRef.current = false;
      restartDeck(current);
    };
    const handleEndedA = () => handleEnded(0);
    const handleEndedB = () => handleEnded(1);

    deckA.addEventListener('playing', onDeckAPlaying);
    deckA.addEventListener('timeupdate', handleTimeA);
    deckB.addEventListener('timeupdate', handleTimeB);
    deckA.addEventListener('ended', handleEndedA);
    deckB.addEventListener('ended', handleEndedB);

    return () => {
      handoffVersionRef.current += 1;
      deckA.removeEventListener('playing', onDeckAPlaying);
      deckA.removeEventListener('timeupdate', handleTimeA);
      deckB.removeEventListener('timeupdate', handleTimeB);
      deckA.removeEventListener('ended', handleEndedA);
      deckB.removeEventListener('ended', handleEndedB);
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
      if (deckBWarmupTimerRef.current !== null) {
        window.clearTimeout(deckBWarmupTimerRef.current);
        deckBWarmupTimerRef.current = null;
      }
      deckA.pause();
      deckB.pause();
    };
  }, [state, reducedMotion, plateMode, crossfadeSec, crossfadeMs, theme.playbackRate]);

  if (plateMode === 'new' || plateMode === 'veo') {
    const spec = RECOMMENDED_LIVING_PLATES[state];
    const veoSrc = `/api/dev-plate/${VEO_LOOP_FILES[state]}`;
    const objectPosition = `${Math.round(spec.focus[0] * 100)}% ${Math.round(spec.focus[1] * 100)}%`;

    return (
      <div
        className={`absolute inset-0 w-full h-full ${isIncoming ? 'animate-scene-crossfade' : ''}`}
        style={{ backgroundColor: theme.base }}
      >
        {/* Living Plate base (serves ?plates=new directly and gracefully backs ?plates=veo if MP4 is not yet generated) */}
        <div className="season-media-plane absolute inset-0 w-full h-full">
          <LivingPlate spec={spec} src={`/api/dev-plate/${spec.webpFile}`} />
          {plateMode === 'veo' && !reducedMotion && (
            <video
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${
                veoVideoPlaying ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ objectPosition }}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              onPlaying={() => setVeoVideoPlaying(true)}
              onError={() => setVeoVideoPlaying(false)}
            >
              <source src={veoSrc} type="video/mp4" />
            </video>
          )}
        </div>

        {/* Focused corner readability scrim only, leaving the vivid living scene unobstructed */}
        <div className="absolute inset-0" style={{ background: theme.scrim }} />
      </div>
    );
  }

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

export function BackgroundVideo({ state, plateMode = 'prod' }: BackgroundVideoProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const nextSceneIdRef = useRef(1);
  const [scenes, setScenes] = useState<SceneEntry[]>(() => [{ id: 1, state }]);

  useSubtleParallax(containerRef);

  useEffect(() => {
    setScenes(prev =>
      appendSceneTransition(prev, state, ++nextSceneIdRef.current, reducedMotion)
    );
  }, [state, reducedMotion]);

  // Dedicated cleanup timer keyed on scene count/latest id so changing state
  // never cancels the unmount of outgoing scene videos and canvases, and outgoing
  // scenes retain their exact React key so they never remount or freeze during fade-out.
  const hasOutgoing = scenes.length > 1;
  const latestSceneId = scenes[scenes.length - 1]?.id ?? 0;

  useEffect(() => {
    if (!hasOutgoing) return;
    if (reducedMotion) {
      setScenes(prev => pruneOutgoingScenes(prev));
      return;
    }

    const timer = window.setTimeout(() => {
      setScenes(prev => pruneOutgoingScenes(prev));
    }, STATE_CROSSFADE_MS);

    return () => window.clearTimeout(timer);
  }, [hasOutgoing, latestSceneId, reducedMotion]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-0 isolate w-full h-full overflow-hidden"
      style={{ backgroundColor: seasonThemes[state].base }}
      aria-hidden="true"
    >
      {scenes.map((scene, index) => {
        const isLatest = index === scenes.length - 1;
        return (
          <div key={scene.id} className={`absolute inset-0 ${isLatest ? 'z-10' : 'z-0'}`}>
            <SceneLayer
              state={scene.state}
              isIncoming={isLatest && scenes.length > 1}
              reducedMotion={reducedMotion}
              plateMode={plateMode}
            />
          </div>
        );
      })}
    </div>
  );
}
