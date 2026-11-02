import type { LibraryMission } from './types';

let cached: Promise<LibraryMission[]> | null = null;

/**
 * Lazily loads the generated mission library. The dynamic import keeps the
 * (potentially large) generated data in its own chunk - nothing in the main
 * bundle may import `missionLibrary.generated` statically.
 */
export function loadMissionLibrary(): Promise<LibraryMission[]> {
  if (!cached) {
    cached = import('../missionLibrary.generated').then((m) => m.MISSION_LIBRARY);
    // Don't cache a failure forever.
    cached.catch(() => {
      cached = null;
    });
  }
  return cached;
}
