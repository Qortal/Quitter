import {
  DEFAULT_TORQ_HEADLINE,
  TORQ_HEADLINES,
  TORQ_HEADLINE_WEIGHTS,
} from '../data/torqHeadlines';

export { DEFAULT_TORQ_HEADLINE };
export const TORQ_HEADLINE_ROTATE_MS = 14000;
export const TORQ_HEADLINE_FADE_MS = 1600;

export function headlinePool(
  headlines: readonly string[] = TORQ_HEADLINES,
  weights: Record<string, number> = TORQ_HEADLINE_WEIGHTS
): string[] {
  const pool: string[] = [];
  headlines.forEach((headline) => {
    const copies = Math.max(1, weights[headline] ?? 1);
    for (let i = 0; i < copies; i += 1) {
      pool.push(headline);
    }
  });
  return pool;
}

export function nextTorqHeadline(
  current: string,
  random = Math.random,
  pool = headlinePool()
): string {
  if (pool.length === 0) return current;
  const choices = pool.filter((headline) => headline !== current);
  const source = choices.length > 0 ? choices : pool;
  return source[Math.floor(random() * source.length)] ?? current;
}
