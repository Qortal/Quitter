/** Subscreen's hashes, as Subscreen computes them: ratings and people pages are named by them. */

function toInt32(value: number): number {
  const wrapped = value | 0;
  return wrapped;
}

/** Same FNV mix Subscreen uses so a rating published here is the rating there. */
export function subscreenTitleHash(
  service: string,
  name: string,
  identifier: string
): string {
  return subscreenHash(`${service}:${name}:${identifier}`);
}

/**
 * Subscreen's hash: two 32-bit FNV-1a-style hashes over the text's UTF-16
 * code units (the second mixes in each unit's position), 16 hex digits.
 */
export function subscreenHash(input: string): string {
  let h1 = toInt32(0x811c9dc5);
  let h2 = toInt32(0x811c9dc5);
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = toInt32(Math.imul(h1 ^ code, 0x01000193));
    h2 = toInt32(Math.imul(h2 ^ (code + i * 13), 0x01000193));
  }
  const hex = (value: number) => (value >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2);
}
