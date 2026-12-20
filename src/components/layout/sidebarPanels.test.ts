import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PANEL_STATE,
  nextPanelState,
  parsePanelState,
} from './sidebarPanels';

describe('parsePanelState', () => {
  it('falls back to default for missing, corrupt, non-object, or unknown values', () => {
    expect(parsePanelState(null)).toEqual(DEFAULT_PANEL_STATE);
    expect(parsePanelState('{not-json')).toEqual(DEFAULT_PANEL_STATE);
    expect(parsePanelState('[]')).toEqual(DEFAULT_PANEL_STATE);
    expect(parsePanelState('"campaign"')).toEqual(DEFAULT_PANEL_STATE);
    expect(parsePanelState(JSON.stringify({ panel: 'unknown', collapsed: true }))).toEqual({
      panel: 'campaign',
      collapsed: true,
    });
    expect(parsePanelState(JSON.stringify({ panel: 'missions', collapsed: 'yes' }))).toEqual({
      panel: 'missions',
      collapsed: false,
    });
  });

  it('parses valid persisted states', () => {
    expect(parsePanelState(JSON.stringify({ panel: 'artwork', collapsed: true }))).toEqual({
      panel: 'artwork',
      collapsed: true,
    });
    expect(parsePanelState(JSON.stringify({ panel: 'missions', collapsed: false }))).toEqual({
      panel: 'missions',
      collapsed: false,
    });
    expect(parsePanelState(JSON.stringify({ panel: 'cards', collapsed: false }))).toEqual({
      panel: 'cards',
      collapsed: false,
    });
    expect(parsePanelState(JSON.stringify({ panel: 'campaigns', collapsed: false }))).toEqual({
      panel: 'campaigns',
      collapsed: false,
    });
  });
});

describe('nextPanelState', () => {
  it('toggles collapsed when clicking the active panel on desktop', () => {
    const collapsed = nextPanelState({ panel: 'campaign', collapsed: false }, 'campaign', true);
    expect(collapsed).toEqual({ panel: 'campaign', collapsed: true });
    const reopened = nextPanelState(collapsed, 'campaign', true);
    expect(reopened).toEqual({ panel: 'campaign', collapsed: false });
  });

  it('switches to another panel and expands it on desktop', () => {
    expect(nextPanelState({ panel: 'campaign', collapsed: true }, 'missions', true)).toEqual({
      panel: 'missions',
      collapsed: false,
    });
    expect(nextPanelState({ panel: 'missions', collapsed: false }, 'artwork', true)).toEqual({
      panel: 'artwork',
      collapsed: false,
    });
    expect(nextPanelState({ panel: 'artwork', collapsed: true }, 'cards', true)).toEqual({
      panel: 'cards',
      collapsed: false,
    });
    expect(nextPanelState({ panel: 'campaign', collapsed: true }, 'campaigns', true)).toEqual({
      panel: 'campaigns',
      collapsed: false,
    });
  });

  it('never collapses and preserves desktop collapsed flag when allowCollapse is false', () => {
    expect(nextPanelState({ panel: 'campaign', collapsed: false }, 'campaign', false)).toEqual({
      panel: 'campaign',
      collapsed: false,
    });
    expect(nextPanelState({ panel: 'campaign', collapsed: true }, 'missions', false)).toEqual({
      panel: 'missions',
      collapsed: true,
    });
  });
});
