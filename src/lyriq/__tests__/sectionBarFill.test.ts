import { describe, it, expect } from 'vitest';
import { sectionBarFill, getSectionColorPalette } from '../components/MasterPlaybackDock';

describe('sectionBarFill', () => {
  it('gives each section type its own colour', () => {
    expect(sectionBarFill('verse', false, true)).toBe(getSectionColorPalette('verse').translucent);
    expect(sectionBarFill('chorus', false, true)).toBe(getSectionColorPalette('chorus').translucent);
    expect(sectionBarFill('verse', false, true)).not.toBe(sectionBarFill('chorus', false, true));
  });
  it('makes the playing section brightest and upcoming bars dimmer', () => {
    const p = getSectionColorPalette('hook');
    expect(sectionBarFill('hook', true, true)).toBe(p.solid);
    expect(sectionBarFill('hook', true, false)).toBe(p.translucent);
    expect(sectionBarFill('hook', false, false)).toBe(p.dim);
  });
});

describe('getSectionColorPalette', () => {
  it('keeps one hue per section at every strength, so upcoming sections show their colour', () => {
    const v = getSectionColorPalette('verse');
    expect(v.solid).toBe('#f59e0b');
    expect(v.translucent).toBe('rgba(245, 158, 11, 0.7)');
    expect(v.dim).toBe('rgba(245, 158, 11, 0.38)');
    expect(getSectionColorPalette('bridge').dim).toBe('rgba(168, 85, 247, 0.38)');
  });
});
