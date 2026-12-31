export function fullJitterDelayMs(
  attemptIndex: number,
  { baseMs, capMs }: { baseMs: number; capMs: number },
  random: () => number,
): number {
  const ceilingMs = Math.min(capMs, baseMs * 2 ** attemptIndex);
  return random() * ceilingMs;
}
