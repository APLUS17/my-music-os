import { describe, expect, it } from 'vitest';
import { pickNudge, type NudgeEnv } from '../nudges';

const DAY = 86_400_000;
const base: NudgeEnv = { now: 100 * DAY, songCount: 3, isIosBrowser: false, isInstalled: false, lastBackupAt: null, dismissed: {} };

describe('pickNudge', () => {
  it('stays quiet with no songs', () => expect(pickNudge({ ...base, songCount: 0 })).toBeNull());
  it('asks iPhone Safari users to install first', () => expect(pickNudge({ ...base, isIosBrowser: true })).toBe('install'));
  it('does not ask once installed, and falls to backup', () => expect(pickNudge({ ...base, isIosBrowser: true, isInstalled: true })).toBe('backup'));
  it('wants a backup when none was ever made', () => expect(pickNudge(base)).toBe('backup'));
  it('leaves a recent backup alone', () => expect(pickNudge({ ...base, lastBackupAt: base.now - 3 * DAY })).toBeNull());
  it('asks again after 14 days', () => expect(pickNudge({ ...base, lastBackupAt: base.now - 15 * DAY })).toBe('backup'));
  it('respects a dismissal for a week', () => {
    expect(pickNudge({ ...base, dismissed: { backup: base.now - 2 * DAY } })).toBeNull();
    expect(pickNudge({ ...base, dismissed: { backup: base.now - 8 * DAY } })).toBe('backup');
  });
  it('stays quiet for the first item, even on iPhone Safari', () => expect(pickNudge({ ...base, songCount: 1, isIosBrowser: true })).toBeNull());
});
