/** 1234 → "1.2K", for counts in tight places. */
export function compactCount(count: number): string {
  if (count < 1000) return String(count);
  try {
    return new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(count);
  } catch {
    return String(count);
  }
}
