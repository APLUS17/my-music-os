/**
 * Phase 1: the smaller first loop (empty Home, new song, add a beat, sections, record,
 * transcribe, take lyrics, words in place). Nothing cut is deleted: it is only hidden
 * while this is on. Set NEXT_PUBLIC_PHASE_ONE=0 to see the full app again.
 */
export const PHASE_ONE: boolean = process.env.NEXT_PUBLIC_PHASE_ONE !== '0';
