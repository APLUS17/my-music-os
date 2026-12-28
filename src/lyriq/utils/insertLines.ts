const key = (line: string) => line.trim().toLowerCase();

/** The sung lines a section does not have yet. A line sung twice needs to be written twice. */
export function missingLines(text: string, lines: string[]): string[] {
  const have = new Map<string, number>();
  for (const l of text.split('\n')) if (key(l)) have.set(key(l), (have.get(key(l)) ?? 0) + 1);
  return lines.map(l => l.trim()).filter(l => {
    if (!l) return false;
    const n = have.get(key(l)) ?? 0;
    if (n > 0) have.set(key(l), n - 1);
    return n === 0;
  });
}
