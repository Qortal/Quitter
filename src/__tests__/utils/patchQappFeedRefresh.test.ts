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
    // resetSearch resolves when the refetch lands, for pull-to-refresh.
    expect(
      patched.match(
        /deleteSearchCache\(listName\);\n {4}return getResourceList\(\);/g
      )
    ).toHaveLength(2);
    expect(patched).toContain('function torqPlayableVideoType(mimeType, filename)');
    expect(patched).toContain('video/x-m4v');
    expect(patched).toContain('video/3gpp');
    expect(patched).toContain('ext === "webm"');
    expect(patched).toContain('type: torqPlayableVideoType(encryption.mimeType, filename)');
    expect(patched).toContain('type: torqPlayableVideoType(type, filename)');
    expect(patched).not.toContain('type: encryption.mimeType || "video/mp4"');
    expect(patchQappFeedRefresh(patched)).toBe(patched);
  });

  it('pages the feed as soon as the reader needs it', () => {
    const patched = patchQappFeedRefresh(source);

    // One load-more per list at a time; callers learn how many posts came.
    expect(patched).toContain('__torqLoadMoreInflight');
    expect(patched.match(/const getResourceMoreListRaw = /g)).toHaveLength(2);
    expect(
      patched.match(/return \(responseData \|\| \[\]\)\.length;/g)
    ).toHaveLength(2);
    expect(
      patched.match(/return getResourceMoreList\(displayLimit\);/g)
    ).toHaveLength(2);
    // The bottom sentinel re-arms when its page arrives, not on a 12s timer.
    expect(patched).toContain('setTorqRearm((value) => value + 1)');
    expect(patched).not.toContain('hasTriggeredRef.firedAt');
    // The home feed's first page does not sit behind a 500ms pause.
    expect(patched).toContain(
      'listName !== "LIST_POSTS_FEED" && listName !== "LIST_POSTS_FEED_FOLLOWING_SUB"'
    );
  });

  it('downloads bodies only for the posts a merged page shows', () => {
    const patched = patchQappFeedRefresh(source);
    const merge = patched.slice(
      patched.indexOf('const fetchResourcesWithPriority = useCallback6('),
      patched.indexOf('const addNewResources = useCallback6(')
    );

    expect(merge).toContain('existingIdentifiers,\n              true\n');
    expect(merge).toContain(
      'fetchDataFromResults(allResults, returnType, listName);\n      return allResults;'
    );
    expect(
      patched.match(/if \(!skipBodies\) fetchDataFromResults\([^)]*listName\)/g)
    ).toHaveLength(4);
  });

  it("lets Torq's feeds hold each body until its row is near the screen", () => {
    const patched = patchQappFeedRefresh(source);
    const start = patched.indexOf('const fetchDataFromResults = useCallback6(');
    const fetchAll = patched.slice(start, patched.indexOf('\n  );', start));

    expect(fetchAll).toContain('(responseData, returnType, listName) => {');
    expect(fetchAll).toContain('globalThis.__torqFetchBodiesWhenNear');
    // Asked before the page's loop, so a held page fetches nothing now.
    expect(fetchAll).toMatch(
      /whenNear\(\s*listName,\s*\(item\) => fetchIndividualPublishJson\(item, returnType, false\),\s*responseData\s*\)\) return;\n\s+for \(const item of responseData\)/
    );
    // The row waiting for its body is told which item it is.
    expect(
      patched.match(
        /renderListItemLoader\(validResource === null \? "LOADING" : "ERROR", item\)/g
      )
    ).toHaveLength(2);
  });

  it('keeps one empty list for list hooks that have no list yet', () => {
    const patched = patchQappFeedRefresh(source);
    const start = patched.indexOf('function useListReturn(listName) {');
    const hook = patched.slice(start, patched.indexOf('\n}\n', start));

    expect(patched).toContain('var TORQ_NO_LIST_ITEMS = Object.freeze([]);');
    expect(hook).toContain(
      'state.lists[listName]?.items : TORQ_NO_LIST_ITEMS) || TORQ_NO_LIST_ITEMS'
    );
    expect(hook).toContain('if (!listName) return TORQ_NO_LIST_ITEMS;');
    expect(hook).not.toMatch(/: \[\]\)/);
  });

  it('hands Torq its list and body stores for the last Home page', () => {
    const patched = patchQappFeedRefresh(source);
    const handOut = patched.indexOf(
      'globalThis.__torqQappStores = { useCacheStore, useListStore };'
    );

    expect(handOut).toBeGreaterThan(patched.indexOf('var useListStore = '));
    expect(handOut).toBeGreaterThan(patched.indexOf('var useCacheStore = '));
  });
});
