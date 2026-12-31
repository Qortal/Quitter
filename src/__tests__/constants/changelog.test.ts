import { describe, expect, it } from 'vitest';
import packageJson from '../../../package.json';
import {
  TORQ_CHANGELOG,
  TORQ_VERSION,
  releaseSections,
} from '../../constants/changelog';

describe('Torq changelog', () => {
  it('keeps the published version at the top of the changelog', () => {
    expect(packageJson.version).toBe(TORQ_VERSION);
    expect(TORQ_CHANGELOG[0]?.version).toBe(TORQ_VERSION);
    expect(TORQ_CHANGELOG.map((release) => release.version)).toEqual([
      '2.0.7',
      '2.0.6',
      '2.0.5',
      '2.0.4',
      '2.0.3',
      '2.0.2',
      '2.0.1',
      '2.0.0',
      '1.8.0',
      '1.7.9',
      '1.7.8',
      '1.7.7',
      '1.7.6',
      '1.7.5',
      '1.7.4',
      '1.7.3',
      '1.7.2',
      '1.7.1',
      '1.7.0',
      '1.6.2',
      '1.6.1',
      '1.6.0',
      '1.5.0',
      '1.4.0',
      '1.3.1',
      '1.3.0',
      '1.2.0',
      '1.1.1',
      '1.1.0',
      '1.0.0',
    ]);
    expect(
      TORQ_CHANGELOG.every((release) =>
        releaseSections(release).every((section) => section.notes.length > 0)
      )
    ).toBe(true);
    expect(
      TORQ_CHANGELOG.every((release) => releaseSections(release).length > 0)
    ).toBe(true);
  });
});
