/**
 * First look around: points out where things are, never what to do next. Pure, so it can be tested.
 * People arrive with a beat, with words or with a melody, so no order is suggested:
 *  - Home: the + button, then Beat / Song / Record as three equal ways in.
 *  - Editor: the beat, the page and the record button, all at once.
 * Each screen is shown once and leaves as soon as something is used.
 */
export type GuideScreen = 'home' | 'editor';
export type GuideTarget = 'add' | 'start' | 'beat' | 'write' | 'record';

export const GUIDE_TIP: Record<GuideScreen, string> = { home: 'guide-home', editor: 'guide-editor' };

/** What each marked control says. The beat button already carries its own name. */
export const GUIDE_TEXT: Record<GuideTarget, string> = {
  add: 'Start here',
  start: 'Start any way you like',
  beat: '',
  write: 'Write or paste',
  record: 'Record any time',
};

/**
 * Which screens still need their look around. Only for people who are new: no songs yet, or they
 * had the Home one on an earlier visit and have not opened a song since.
 */
export function guideScreens(opts: { hasSongs: boolean; seen: readonly string[]; replay: boolean }): Record<GuideScreen, boolean> {
  if (opts.replay) return { home: true, editor: true };
  const homeSeen = opts.seen.includes(GUIDE_TIP.home);
  const editorSeen = opts.seen.includes(GUIDE_TIP.editor);
  return { home: !opts.hasSongs && !homeSeen, editor: !editorSeen && (!opts.hasSongs || homeSeen) };
}
