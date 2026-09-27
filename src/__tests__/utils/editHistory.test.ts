import { describe, expect, it } from 'vitest';
import { buildEditView } from '../../utils/editHistory';

describe('buildEditView', () => {
  it('keeps the current post on the latest step', () => {
    const entries = buildEditView({
      created: 1_000,
      updated: 50_000,
      text: 'The post as it is now',
      pictures: ['data:image/gif;base64,now'],
      chain: [
        { at: 1_000, text: null },
        { at: 50_000, text: null },
      ],
    });

    expect(entries.map((entry) => entry.title)).toEqual(['Published', 'Edited']);
    expect(entries[0].missing).toBe(true);
    expect(entries[1].missing).toBe(false);
    expect(entries[1].text).toBe('The post as it is now');
    expect(entries[1].pictures).toEqual(['data:image/gif;base64,now']);
    expect(entries[1].at).toBe(50_000);
  });

  it('shows an older raw copy when the transaction still has the text', () => {
    const entries = buildEditView({
      created: 1_000,
      updated: 50_000,
      text: 'After the edit',
      chain: [{ at: 1_000, text: 'Original hello' }],
    });

    expect(entries[0].text).toBe('Original hello');
    expect(entries[0].missing).toBe(false);
    expect(entries[1].text).toBe('After the edit');
  });
});