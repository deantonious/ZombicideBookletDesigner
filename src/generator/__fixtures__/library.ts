import type { LibraryMission } from '../../data/missionLibrary/types';

function fake(id: string, over: Partial<LibraryMission> = {}): LibraryMission {
  return {
    id,
    source: 'wm',
    code: id.toUpperCase(),
    title: `Mission ${id}`,
    difficulty: 'medium',
    difficultyLabel: 'Medium',
    survivors: { min: 3, max: 6 },
    durationMin: 30,
    durationMax: 60,
    materials: ['base'],
    intro: `Intro for ${id}.`,
    objectives: ['Take all Objectives.', 'Reach the Exit.'],
    objectivesOrdered: true,
    specialRules: [{ title: 'Setup', description: 'Place Walkers.' }],
    tiles: [
      { tileName: '1R', gridX: 0, gridY: 0, rotation: 0, confidence: 1 },
      { tileName: '2R', gridX: 1, gridY: 0, rotation: 90, confidence: 0.9 },
    ],
    mapReady: true,
    tags: [],
    ...over,
  };
}

export const FIXTURE_LIBRARY: LibraryMission[] = [
  fake('wm-a', { difficulty: 'easy', difficultyLabel: 'Easy', durationMin: 20, durationMax: 30 }),
  fake('wm-b', { difficulty: 'medium' }),
  fake('wm-c', { difficulty: 'hard', difficultyLabel: 'Hard', durationMin: 60, durationMax: 90, tags: ['boss'] }),
  fake('orig-d', { source: 'original', survivors: null, tags: ['solo-friendly'], mapReady: false }),
  fake('fan-e', { source: 'fanmade', author: 'Jane Doe', materials: ['base', 'fh'], difficulty: 'easy', difficultyLabel: 'Easy' }),
  fake('arc-1', { arc: { id: 'dawn', part: 1 }, difficulty: 'easy', difficultyLabel: 'Easy', durationMin: 25, durationMax: 35 }),
  fake('arc-2', { arc: { id: 'dawn', part: 2 }, difficulty: 'medium', durationMin: 25, durationMax: 35 }),
  fake('arc-3', { arc: { id: 'dawn', part: 3 }, difficulty: 'hard', difficultyLabel: 'Hard', durationMin: 25, durationMax: 35 }),
  fake('rio-f', { materials: ['base', 'rio'], survivors: { min: 1, max: 2 } }),
];
