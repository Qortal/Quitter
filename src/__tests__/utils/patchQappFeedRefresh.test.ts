import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { patchQappFeedRefresh } from '../../utils/patchQappFeedRefresh';

const source = readFileSync(
  resolve('node_modules/qapp-core/dist/index.mjs'),
  'utf8'
);

describe('patchQappFeedRefresh', () => {
  it('keeps an already loaded list on screen while it refetches', () => {
    const patched = patchQappFeedRefresh(source);

    expect(patched).toContain('/* torq-keep-feed-posts */');
    expect(patched).toContain('globalThis.__torqKeepLoadedFeedPosts');
    expect(patched).toContain('globalThis.__torqShouldSkipFeedRefetch');
    expect(patched).toContain('inflightBody?.signal?.aborted');
    expect(patched).toContain('slotFreed');
    expect(patched).toContain('__torqResourceAborts');
    expect(patched).toContain('__torqReleaseRequestQueues');
    expect(patched).toContain('releaseStuck');
    expect(patched).not.toContain(
      'hasTriggeredRef.current = false;\n      }, 1e3);'
    );
    expect(patched).toContain('loadMoreRequest');
    expect(patched).toContain(
      'globalThis.__torqVideoOrientation === "landscape" ? "landscape" : "portrait"'
    );
    expect(patched).toContain('globalThis.__torqPortraitFullscreen === true');
    expect(patched).toContain('globalThis.__torqVideoOrientation = "portrait"');
    expect(patched).not.toContain('screen.orientation.lock("landscape")');
    expect(patched).toContain('generationKey');
    expect(patched).toContain('__torqFeedTrustIncoming');
    expect(patched).toContain('getTemporaryResources(listName)');
    expect(patched).toContain('fresh.concat(current)');
    expect(patched).toContain('loaderList && isLoading && !resultsLength');
    expect(patched).not.toContain('!isLoading && resultsLength > 0');
    expect(patched).not.toContain(
      'lists.deleteList(listName);\n    getResourceList();'
    );
    expect(patchQappFeedRefresh(patched)).toBe(patched);
  });
});
