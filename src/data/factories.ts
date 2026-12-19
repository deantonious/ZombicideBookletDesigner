import { nanoid } from 'nanoid';
import {
  CAMPAIGN_SCHEMA_VERSION,
  type BloodStain,
  type Campaign,
  type CoverPage,
  type InfoBox,
  type Mission,
  type NumberedCard,
  type Objective,
  type PlacedArtwork,
  type SpecialRule,
} from './types';
import { DEFAULT_EDITION_THEME_ID } from './editionThemes';
import { DEFAULT_CAMPAIGN_SETTINGS } from './campaignSettings';

export function createCoverPage(overrides: Partial<CoverPage> = {}): CoverPage {
  return {
    enabled: false,
    illustrationDataUrl: null,
    caption: 'CUSTOM CAMPAIGN',
    titleOffsetX: 0,
    titleOffsetY: 0,
    showFlags: true,
    showAuthor: true,
    ...overrides,
  };
}

export function createCampaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    id: nanoid(),
    title: 'New Campaign',
    edition: DEFAULT_EDITION_THEME_ID,
    docType: 'MISSIONS',
    // New campaigns get fixed defaults (alternating ribbon, page numbers on,
    // faded tiles, materials by game) - they do NOT inherit last-used values.
    ribbonSide: 'alternate',
    settings: { ...DEFAULT_CAMPAIGN_SETTINGS },
    coverPage: createCoverPage(),
    customArtworks: [],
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
    artworks: [],
    legendPosition: 'auto',
    legendEnabled: true,
    layout: {},
    ...overrides,
  };
}

export function createObjective(overrides: Partial<Objective> = {}): Objective {
  return { id: nanoid(), text: '', ...overrides };
}

export function createSpecialRule(overrides: Partial<SpecialRule> = {}): SpecialRule {
  return { id: nanoid(), title: '', description: '', ...overrides };
}

export function createNumberedCard(overrides: Partial<NumberedCard> = {}): NumberedCard {
  return { id: nanoid(), story: '', text: '', ...overrides };
}

export function createInfoBox(overrides: Partial<InfoBox> = {}): InfoBox {
  return { id: nanoid(), title: '', color: '#ffcb05', icon: 'alert', content: '', width: 1, ...overrides };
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

export function createArtwork(overrides: Partial<PlacedArtwork> = {}): PlacedArtwork {
  return {
    id: nanoid(),
    source: '',
    offsetX: 100,
    offsetY: 100,
    rotation: 0,
    size: 64,
    ...overrides,
  };
}
