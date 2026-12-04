import { describe, expect, it } from 'vitest';
import { commandForZone } from './musicBridge';

describe('commandForZone', () => {
  it('maps the left zone to the previous track', () => {
    expect(commandForZone('left')).toBe('previous');
  });

  it('maps the center zone to play/pause', () => {
    expect(commandForZone('center')).toBe('playpause');
  });

  it('maps the right zone to the next track', () => {
    expect(commandForZone('right')).toBe('next');
  });
});
