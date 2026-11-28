import type { WeatherState } from '../types/weather';

export interface SceneEntry {
  id: number;
  state: WeatherState;
}

/**
 * Appends an incoming scene while preserving the existing scene's stable React key
 * so the outgoing layer continues playing smoothly during the dissolve without remounting.
 */
export function appendSceneTransition(
  scenes: readonly SceneEntry[],
  nextState: WeatherState,
  nextId: number,
  reducedMotion: boolean
): SceneEntry[] {
  const latest = scenes[scenes.length - 1];
  if (latest && latest.state === nextState) {
    return [...scenes];
  }
  if (reducedMotion || !latest) {
    return [{ id: nextId, state: nextState }];
  }
  return [latest, { id: nextId, state: nextState }];
}

/** Keeps only the active (latest) scene after the dissolve completes. */
export function pruneOutgoingScenes(scenes: readonly SceneEntry[]): SceneEntry[] {
  if (scenes.length <= 1) return [...scenes];
  return [scenes[scenes.length - 1]];
}

/**
 * Determines whether an active deck that reached `ended` must immediately restart
 * itself to prevent freezing on the final frame (e.g. while standby `play()` is
 * still pending or was rejected).
 */
export function shouldRestartEndedDeck(
  activeDeck: 0 | 1,
  endedDeck: 0 | 1
): boolean {
  return activeDeck === endedDeck;
}
