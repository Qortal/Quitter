import { describe, expect, it } from 'vitest';
import packageJson from '../../../package.json';
import { TORQ_CHANGELOG, TORQ_VERSION } from '../../constants/changelog';

describe('Torq changelog', () => {
  it('keeps the published version at the top of the changelog', () => {
    expect(packageJson.version).toBe(TORQ_VERSION);
    expect(TORQ_CHANGELOG[0]?.version).toBe(TORQ_VERSION);
    expect(TORQ_CHANGELOG.map((release) => release.version)).toEqual([
      '1.1.1',
      '1.1.0',
      '1.0.0',
    ]);
    expect(TORQ_CHANGELOG.every((release) => release.notes.length > 0)).toBe(
      true
    );
  });
});
