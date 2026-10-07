import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useRevDraftSummary } from '../../hooks/useRevDraftSummary';
import { currentQortalAppName } from '../../utils/hubLocation';
import {
  clearRevDraft,
  loadRevDraftSummary,
  resetRevDraftsForTests,
  saveRevDraft,
  type RevDraft,
} from '../../utils/revDrafts';

// Only the small record is written here: a summary never needs the files.
function draftOf(name: string, count: number, updatedAt = 1000): RevDraft {
  return {
    name,
    active: 0,
    updatedAt,
    revs: Array.from({ length: count }, (_, index) => ({
      id: `r${index}`,
      media: {
        type: 'image',
        mimeType: 'image/jpeg',
        width: 1080,
        height: 1920,
        fileName: 'photo.jpg',
        size: 10,
      },
      edit: {
        frame: {
          background: 'blur',
          media: { x: 540, y: 960, scale: 1, rotation: 0 },
        },
        layers: [],
        strokes: [],
      },
      likeEmoji: null,
    })),
  };
}

describe('useRevDraftSummary', () => {
  beforeEach(async () => {
    await resetRevDraftsForTests();
  });

  afterEach(async () => {
    await resetRevDraftsForTests();
  });

  it('is null without a name, and without a draft', async () => {
    const { result: nobody } = renderHook(() => useRevDraftSummary(null));
    expect(nobody.current).toBeNull();

    const { result } = renderHook(() => useRevDraftSummary('alice'));
    expect(result.current).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current).toBeNull();
  });

  it('finds a draft kept from before, such as before a reload', async () => {
    // Opens the database, then writes the record behind the module's back,
    // so nothing about alice is known until the hook reads it.
    await loadRevDraftSummary('someone');
    await putRawDraft({
      // Drafts are kept under the app's name in lower case.
      key: `${currentQortalAppName().toLowerCase()}\u001falice`,
      ...draftOf('alice', 3, 4000),
      v: 1,
    });
    const { result } = renderHook(() => useRevDraftSummary('alice'));
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(result.current).toEqual({ count: 3, updatedAt: 4000 })
    );
  });

  it('follows the draft as it is saved and cleared', async () => {
    const { result } = renderHook(() => useRevDraftSummary('alice'));
    await act(async () => {
      await saveRevDraft(draftOf('alice', 2));
    });
    expect(result.current).toEqual({ count: 2, updatedAt: 1000 });

    await act(async () => {
      await clearRevDraft('alice');
    });
    expect(result.current).toBeNull();
  });

  it('shows the draft of whichever name is signed in', async () => {
    await saveRevDraft(draftOf('alice', 1));
    await saveRevDraft(draftOf('bob', 4));
    const { result, rerender } = renderHook(
      ({ name }) => useRevDraftSummary(name),
      { initialProps: { name: 'alice' } }
    );
    await waitFor(() => expect(result.current?.count).toBe(1));
    rerender({ name: 'bob' });
    await waitFor(() => expect(result.current?.count).toBe(4));
    rerender({ name: 'carol' });
    await waitFor(() => expect(result.current).toBeNull());
  });
});

function putRawDraft(record: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('torq-rev-drafts');
    open.onsuccess = () => {
      const db = open.result;
      const writing = db.transaction('drafts', 'readwrite');
      writing.objectStore('drafts').put(record);
      writing.oncomplete = () => {
        db.close();
        resolve();
      };
      writing.onerror = () => {
        db.close();
        reject(writing.error);
      };
    };
    open.onerror = () => reject(open.error);
  });
}
