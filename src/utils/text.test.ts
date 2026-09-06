import { describe, expect, it } from 'vitest';
import { withTerminalPeriod } from './text';

describe('withTerminalPeriod', () => {
  it('appends a period when the text has no terminal punctuation', () => {
    expect(withTerminalPeriod('Coded Door')).toBe('Coded Door.');
  });

  it('leaves text ending in terminal punctuation untouched', () => {
    expect(withTerminalPeriod('Coded Door.')).toBe('Coded Door.');
    expect(withTerminalPeriod('Ready?')).toBe('Ready?');
    expect(withTerminalPeriod('Run!')).toBe('Run!');
    expect(withTerminalPeriod('Wait...')).toBe('Wait...');
    expect(withTerminalPeriod('Wait…')).toBe('Wait…');
  });

  it('trims trailing whitespace before deciding/appending', () => {
    expect(withTerminalPeriod('Coded Door  ')).toBe('Coded Door.');
  });

  it('returns an empty string for empty or whitespace-only input', () => {
    expect(withTerminalPeriod('')).toBe('');
    expect(withTerminalPeriod('   ')).toBe('');
  });
});
