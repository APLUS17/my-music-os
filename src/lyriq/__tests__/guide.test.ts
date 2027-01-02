import { describe, expect, it } from 'vitest';
import { GUIDE_TIP, guideScreens } from '../utils/guide';

describe('first look around', () => {
  it('shows both screens to someone with no songs', () => {
    expect(guideScreens({ hasSongs: false, seen: [], replay: false })).toEqual({ home: true, editor: true });
  });
  it('never shows to someone who already had songs', () => {
    expect(guideScreens({ hasSongs: true, seen: [], replay: false })).toEqual({ home: false, editor: false });
  });
  it('recorded on Home first: the editor one still waits for the first song they open', () => {
    expect(guideScreens({ hasSongs: true, seen: [GUIDE_TIP.home], replay: false })).toEqual({ home: false, editor: true });
  });
  it('each screen is shown once', () => {
    expect(guideScreens({ hasSongs: false, seen: [GUIDE_TIP.home, GUIDE_TIP.editor], replay: false })).toEqual({ home: false, editor: false });
  });
  it('replay shows both again, even with songs', () => {
    expect(guideScreens({ hasSongs: true, seen: [GUIDE_TIP.home, GUIDE_TIP.editor], replay: true })).toEqual({ home: true, editor: true });
  });
});
