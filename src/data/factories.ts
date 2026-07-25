import { nanoid } from 'nanoid';
import {
  CAMPAIGN_SCHEMA_VERSION,
  type BloodStain,
  type Campaign,
  type CoverPage,
  type Mission,
  type Objective,
  type SpecialRule,
} from './types';

export function createCoverPage(overrides: Partial<CoverPage> = {}): CoverPage {
  return {
    enabled: false,
    illustrationDataUrl: null,
    caption: 'RULES & MISSIONS',
    flags: '🇬🇧🇺🇸',
    ...overrides,
  };
}

export function createCampaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    id: nanoid(),
    title: 'New Campaign',
    edition: 'Zombicide: 2nd Edition',
    docType: 'MISSIONS',
    coverPage: createCoverPage(),
    pageSize: 'A4',
    missions: [],
    ...overrides,
  };
}

export function createMission(overrides: Partial<Mission> = {}): Mission {
  return {
    id: nanoid(),
    name: 'M0 - New Z Land',
    difficulty: 'easy',
    survivors: 3,
    duration: 30,
    description: '',
    objectives: [],
    specialRules: [],
    map: { tiles: [], tokens: [] },
    bloodStains: [],
    legendPosition: 'auto',
    ...overrides,
  };
}

export function createObjective(overrides: Partial<Objective> = {}): Objective {
  return { id: nanoid(), text: '', ...overrides };
}

export function createSpecialRule(overrides: Partial<SpecialRule> = {}): SpecialRule {
  return { id: nanoid(), title: '', description: '', ...overrides };
}

export function createBloodStain(overrides: Partial<BloodStain> = {}): BloodStain {
  return {
    id: nanoid(),
    type: 'X',
    offsetX: 1,
    offsetY: 1,
    rotation: 0,
    size: 64,
    ...overrides,
  };
}
