const MARKER = '/* torq-keep-feed-posts */';

function replaceExactly(
  code: string,
  from: string,
  to: string,
  expected: number,
  label: string
): string {
  const count = code.split(from).length - 1;
  if (count !== expected) {
    throw new Error(
      `torq feed refresh patch expected ${expected} ${label}, found ${count}`
    );
  }
  return code.split(from).join(to);
}

/**
 * qapp-core hides a list while it refetches and then replaces every row with
 * the latest page. Keep rows that are already on screen, and keep older pages
 * that were already fetched.
 */
export function patchQappFeedRefresh(code: string): string {
  if (code.includes(MARKER)) return code;

  let next = replaceExactly(
    code,
    `  async process() {
    if (this.isPaused) return;
    while (this.queue.length > 0 && this.currentlyProcessing < this.maxConcurrent) {
      this.currentlyProcessing++;
      const { request, resolve, reject } = this.queue.shift();
      try {
        const response = await request();
        resolve(response);
      } catch (error) {
        reject(error);
      } finally {
        this.currentlyProcessing--;
        await this.process();
      }
    }
  }`,
    `  generation = 0;
  async process() {
    if (this.isPaused) return;
    const generation = this.generation || 0;
    while (this.queue.length > 0 && this.currentlyProcessing < this.maxConcurrent && generation === (this.generation || 0)) {
      this.currentlyProcessing++;
      const { request, resolve, reject } = this.queue.shift();
      let settled = false;
      let slotFreed = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      const freeSlot = () => {
        if (slotFreed || generation !== (this.generation || 0)) return;
        slotFreed = true;
        this.currentlyProcessing = Math.max(0, this.currentlyProcessing - 1);
        void this.process();
      };
      const timer = setTimeout(() => {
        finish(reject, new Error("torq request timeout"));
        freeSlot();
      }, 12e3);
      try {
        const response = await request();
        clearTimeout(timer);
        finish(resolve, response);
      } catch (error) {
        clearTimeout(timer);
        finish(reject, error);
      } finally {
        clearTimeout(timer);
        freeSlot();
      }
    }
  }
  releaseStuck() {
    this.generation = (this.generation || 0) + 1;
    const dropped = this.queue.splice(0, this.queue.length);
    for (const item of dropped) {
      try {
        item.reject(new Error("torq request released"));
      } catch (error) {
      }
    }
    this.currentlyProcessing = 0;
    this.isPaused = false;
    this.process();
  }`,
    1,
    'request queue timeout'
  );
  next = replaceExactly(
    next,
    'var requestQueueSearchResources = new RequestQueueWithPromise(12);',
    `var requestQueueSearchResources = new RequestQueueWithPromise(12);
globalThis.__torqReleaseRequestQueues = () => {
  const aborts = globalThis.__torqResourceAborts;
  if (aborts) {
    aborts.forEach((controller) => {
      try {
        controller.abort();
      } catch (error) {
      }
    });
    aborts.clear();
  }
  requestQueueProductPublishes.releaseStuck();
  requestQueueProductPublishesBackup.releaseStuck();
  requestQueueResourcesResultsOnly.releaseStuck();
  requestQueueSearchResources.releaseStuck();
};`,
    1,
    'release stuck searches'
  );
  next = replaceExactly(
    next,
    'loaderList && isLoading && /* @__PURE__ */ jsx23(Fragment8, { children: loaderList("LOADING") }),',
    'loaderList && isLoading && !resultsLength && /* @__PURE__ */ jsx23(Fragment8, { children: loaderList("LOADING") }),',
    1,
    'list loading placeholder'
  );
  next = replaceExactly(
    next,
    '!loaderList && isLoading && /* @__PURE__ */ jsxs14(',
    '!loaderList && isLoading && !resultsLength && /* @__PURE__ */ jsxs14(',
    1,
    'default list spinner'
  );
  next = replaceExactly(
    next,
    '!isLoading && resultsLength > 0 &&',
    'resultsLength > 0 &&',
    1,
    'visible list results'
  );
  next = replaceExactly(
    next,
    `lists.deleteList(listName);
    getResourceList();`,
    // Returned so a pull-to-refresh can stop its spinner when the page is in.
    `globalThis.__torqFeedTrustIncoming = listName;
    useCacheStore.getState().deleteSearchCache(listName);
    return getResourceList();`,
    2,
    'resetSearch list deletes'
  );
  next = replaceExactly(
    next,
    `      if (!generatedIdentifier) return;
      setIsLoading(true);
      await new Promise((res) => {
        setTimeout(() => {
          res(null);
        }, 500);
      });
      lastItemTimestampRef.current = null;
      const parsedParams = { ...JSON.parse(memoizedParams) };
      const parsedSecondarySources = stringifiedSecondaryDataSources ? JSON.parse(stringifiedSecondaryDataSources) : void 0;
      const responseData = await lists.fetchResourcesWithPriority(
        parsedParams,
        parsedSecondarySources,
        listName,
        returnType,
        true,
        // cancelRequests
        "initial",
        // paginationMode
        filterDuplicateIdentifiers?.enabled || false,
        identifierOperations,
        void 0
        // No current list on initial fetch
      );
      addList(listName, responseData || []);`,
    `      if (!generatedIdentifier) return;
      const feedBusy = globalThis.__torqFeedFetchBusy || (globalThis.__torqFeedFetchBusy = {});
      const startedAt = Date.now();
      feedBusy[listName] = startedAt;
      const generationKey = listName + ":gen";
      const generation = (feedBusy[generationKey] = (feedBusy[generationKey] || 0) + 1);
      const trustIncoming = globalThis.__torqFeedTrustIncoming === listName;
      if (trustIncoming) globalThis.__torqFeedTrustIncoming = "";
      try {
      const alreadyShowing = (useListStore.getState().lists[listName]?.items?.length || 0) > 0;
      if (!alreadyShowing) {
        setIsLoading(true);
        if (listName !== "LIST_POSTS_FEED" && listName !== "LIST_POSTS_FEED_FOLLOWING_SUB") {
          await new Promise((res) => {
            setTimeout(() => {
              res(null);
            }, 500);
          });
        }
      }
      lastItemTimestampRef.current = null;
      const parsedParams = { ...JSON.parse(memoizedParams) };
      const queryParams = { ...parsedParams };
      delete queryParams.after;
      delete queryParams.before;
      delete queryParams.offset;
      const parsedSecondarySources = stringifiedSecondaryDataSources ? JSON.parse(stringifiedSecondaryDataSources) : void 0;
      const fetchPromise = lists.fetchResourcesWithPriority(
        parsedParams,
        parsedSecondarySources,
        listName,
        returnType,
        // cancelRequests: every list shares one qapp-core lists object, so
        // cancelling here aborted the home feed's post bodies whenever another
        // list opened. The generation check below drops stale results instead.
        false,
        "initial",
        // paginationMode
        filterDuplicateIdentifiers?.enabled || false,
        identifierOperations,
        void 0
        // No current list on initial fetch
      );
      const raced = await Promise.race([
        fetchPromise,
        new Promise((resolve) => setTimeout(() => resolve("__torq_feed_timeout"), alreadyShowing ? 45e3 : 8e3))
      ]);
      const applyFeed = (responseData) => {
        if (feedBusy[generationKey] !== generation) return;
        const incoming = responseData || [];
        const loadedItems = useListStore.getState().lists[listName]?.items || [];
        const temporaryItems = useCacheStore.getState().getTemporaryResources(listName) || [];
        const loadedNow = temporaryItems.concat(loadedItems);
        const keep = globalThis.__torqKeepLoadedFeedPosts;
        const merged = typeof keep === "function" ? keep(incoming, loadedNow, listName, JSON.stringify(queryParams), !trustIncoming) : incoming.length ? incoming : loadedNow;
        addList(listName, merged);
        if (!incoming.length) return;
        const rememberQuery = globalThis.__torqRememberFeedQuery;
        if (typeof rememberQuery === "function") rememberQuery(listName, JSON.stringify(queryParams));
      };
      if (raced === "__torq_feed_timeout") {
        setIsLoading(false);
        if (globalThis.__torqReleaseRequestQueues) {
          const retryKey = listName + ":retry";
          const lastRetry = feedBusy[retryKey] || 0;
          if (Date.now() - lastRetry > 2e4) {
            feedBusy[retryKey] = Date.now();
            globalThis.__torqReleaseRequestQueues();
            setTimeout(() => getResourceList(), 50);
          }
        }
        fetchPromise.then((late) => {
          const current = feedBusy[listName];
          if (typeof current === "number" && current !== startedAt) return;
          applyFeed(late);
        }).catch(() => {});
      } else {
        applyFeed(raced);
      }
      } finally {
        feedBusy[listName] = false;
      }`,
    1,
    'feed refetch'
  );
  next = replaceExactly(
    next,
    `    sessionStorage.removeItem(\`scroll-position-\${listName}\`);
    getResourceList();
  }, [getResourceList, listName]);`,
    `    let normalizedQuery = "";
    if (typeof memoizedParams === "string") {
      const copyQuery = { ...JSON.parse(memoizedParams) };
      delete copyQuery.after;
      delete copyQuery.before;
      delete copyQuery.offset;
      normalizedQuery = JSON.stringify(copyQuery);
    }
    const loadedCount = useListStore.getState().lists[listName]?.items?.length || 0;
    const skipRefetch = globalThis.__torqShouldSkipFeedRefetch;
    if (typeof skipRefetch === "function" && skipRefetch(listName, normalizedQuery, loadedCount)) {
      setIsLoading(false);
      return;
    }
    const feedStarted = globalThis.__torqFeedFetchBusy?.[listName];
    if (typeof feedStarted === "number" && Date.now() - feedStarted < 45e3) return;
    sessionStorage.removeItem(\`scroll-position-\${listName}\`);
    getResourceList();
  }, [getResourceList, listName]);`,
    1,
    'repeat feed fetch'
  );
  next = replaceExactly(
    next,
    `  const getArbitraryResource = async (url, key) => {
    let controller = requestControllers.get(key);
    if (!controller) {
      controller = new AbortController();
      requestControllers.set(key, controller);
    }`,
    `  const getArbitraryResource = async (url, key) => {
    let controller = requestControllers.get(key);
    if (!controller) {
      controller = new AbortController();
      controller.torqStarted = Date.now();
      requestControllers.set(key, controller);
    }
    const resourceAborts = globalThis.__torqResourceAborts || (globalThis.__torqResourceAborts = /* @__PURE__ */ new Set());
    resourceAborts.add(controller);`,
    1,
    'track post body fetches'
  );
  next = replaceExactly(
    next,
    `    } finally {
      requestControllers.delete(key);
    }
  };
  const cancelAllRequests = useCallback6(() => {`,
    `    } finally {
      requestControllers.delete(key);
      globalThis.__torqResourceAborts?.delete(controller);
    }
  };
  const cancelAllRequests = useCallback6(() => {`,
    1,
    'drop finished post body fetch'
  );
  next = replaceExactly(
    next,
    `        if (cachedProduct) return cachedProduct;
        setResourceCache(`,
    `        if (cachedProduct) return cachedProduct;
        const inflightBody = requestControllers.get(key);
        if (inflightBody?.signal?.aborted) {
          requestControllers.delete(key);
        } else if (inflightBody && Date.now() - (inflightBody.torqStarted || 0) < 15e3) {
          return null;
        } else if (inflightBody) {
          try {
            inflightBody.abort();
          } catch (error) {
          }
          requestControllers.delete(key);
        }
        setResourceCache(`,
    1,
    'in-flight post body'
  );
  next = replaceExactly(
    next,
    `  useEffect25(() => {
    if (inView && !hasTriggeredRef.current) {
      hasTriggeredRef.current = true;
      setIsLoading(true);
      onLoadMore().finally(() => {
        setIsLoading(false);
      });
      setTimeout(() => {
        hasTriggeredRef.current = false;
      }, 1e3);
    }
  }, [inView]);`,
    `  const [torqRearm, setTorqRearm] = useState20(0);
  useEffect25(() => {
    if (!inView || hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;
    setIsLoading(true);
    let added = 0;
    Promise.resolve(onLoadMore()).then((count) => {
      added = typeof count === "number" ? count : 0;
    }).catch(() => {
    }).finally(() => {
      setIsLoading(false);
      setTimeout(() => {
        hasTriggeredRef.current = false;
        setTorqRearm((value) => value + 1);
      }, added > 0 ? 300 : 3e3);
    });
  }, [inView, torqRearm]);`,
    1,
    'load more rearm'
  );
  next = replaceExactly(
    next,
    `      ref.current = { resetSearch };`,
    `      ref.current = { resetSearch, loadMore: () => ref.current?.loadMoreRequest?.(), loadMoreRequest: ref.current?.loadMoreRequest };`,
    2,
    'feed list load more'
  );
  next = replaceExactly(
    next,
    '  const getResourceMoreList = useCallback26(',
    '  const getResourceMoreListRaw = useCallback26(',
    1,
    'feed load more body'
  );
  next = replaceExactly(
    next,
    '  const getResourceMoreList = useCallback27(',
    '  const getResourceMoreListRaw = useCallback27(',
    1,
    'preloaded load more body'
  );
  next = replaceExactly(
    next,
    '        addItems(listName, responseData || []);',
    `        addItems(listName, responseData || []);
        return (responseData || []).length;`,
    2,
    'load more count'
  );
  next = replaceExactly(
    next,
    '      getResourceMoreList(displayLimit);',
    '      return getResourceMoreList(displayLimit);',
    2,
    'load more promise'
  );
  next = replaceExactly(
    next,
    `  const disabledVirutalizationStyles = useMemo22(() => {`,
    `  const getResourceMoreList = useCallback26(
    (displayLimit) => {
      const inflight = globalThis.__torqLoadMoreInflight || (globalThis.__torqLoadMoreInflight = {});
      if (inflight[listName]) return inflight[listName];
      const run = Promise.resolve(getResourceMoreListRaw(displayLimit)).finally(() => {
        if (inflight[listName] === run) delete inflight[listName];
      });
      inflight[listName] = run;
      return run;
    },
    [getResourceMoreListRaw, listName]
  );
  useEffect26(() => {
    if (ref?.current) ref.current.loadMoreRequest = () => getResourceMoreList();
  }, [getResourceMoreList]);
  const disabledVirutalizationStyles = useMemo22(() => {`,
    1,
    'feed load more request'
  );
  next = replaceExactly(
    next,
    `  const disabledVirutalizationStyles = useMemo23(() => {`,
    `  const getResourceMoreList = useCallback27(
    (displayLimit) => {
      const inflight = globalThis.__torqLoadMoreInflight || (globalThis.__torqLoadMoreInflight = {});
      if (inflight[listName]) return inflight[listName];
      const run = Promise.resolve(getResourceMoreListRaw(displayLimit)).finally(() => {
        if (inflight[listName] === run) delete inflight[listName];
      });
      inflight[listName] = run;
      return run;
    },
    [getResourceMoreListRaw, listName]
  );
  useEffect27(() => {
    if (ref?.current) ref.current.loadMoreRequest = () => getResourceMoreList();
  }, [getResourceMoreList]);
  const disabledVirutalizationStyles = useMemo23(() => {`,
    1,
    'preloaded load more request'
  );
  next = replaceExactly(
    next,
    `      if (ref.requestFullscreen) {
        await ref.requestFullscreen();
      } else if (ref.webkitRequestFullscreen) {
        await ref.webkitRequestFullscreen();
      }
      if (typeof screen.orientation !== "undefined" && "lock" in screen.orientation && typeof screen.orientation.lock === "function") {
        try {
          await screen.orientation.lock("landscape");
        } catch (err) {
          console.warn("Orientation lock failed:", err);
        }
      }
      await qortalRequest({
        action: "SCREEN_ORIENTATION",
        mode: "landscape"
      });`,
    `      const orientationMode = globalThis.__torqVideoOrientation === "landscape" ? "landscape" : "portrait";
      if (globalThis.__torqPortraitFullscreen === true && orientationMode !== "landscape") {
        globalThis.__torqVideoOrientation = "portrait";
        await qortalRequest({
          action: "SCREEN_ORIENTATION",
          mode: "portrait"
        });
        return;
      }
      if (ref.requestFullscreen) {
        await ref.requestFullscreen();
      } else if (ref.webkitRequestFullscreen) {
        await ref.webkitRequestFullscreen();
      }
      const fullscreenMode = globalThis.__torqPortraitFullscreen === true ? orientationMode : "landscape";
      if (typeof screen.orientation !== "undefined" && "lock" in screen.orientation && typeof screen.orientation.lock === "function") {
        try {
          await screen.orientation.lock(fullscreenMode);
        } catch (err) {
          console.warn("Orientation lock failed:", err);
        }
      }
      await qortalRequest({
        action: "SCREEN_ORIENTATION",
        mode: fullscreenMode
      });`,
    1,
    'portrait fullscreen'
  );
  next = replaceExactly(
    next,
    `          await screen.orientation.lock("portrait");`,
    `          globalThis.__torqVideoOrientation = "portrait";
          await screen.orientation.lock("portrait");`,
    1,
    'exit fullscreen portrait'
  );
  next = replaceExactly(
    next,
    '    return filterOutDeletedResources([...temporaryResources, ...list || []]);',
    [
      '    const combined = [...temporaryResources, ...list || []];',
      '    const seenKeys = new Set();',
      '    const unique = [];',
      '    for (const item of combined) {',
      '      const key = `${item?.service}-${item?.name}-${item?.identifier}`;',
      '      if (seenKeys.has(key)) continue;',
      '      seenKeys.add(key);',
      '      unique.push(item);',
      '    }',
      '    return filterOutDeletedResources(unique);',
    ].join('\n'),
    2,
    'dedupe temporary feed posts'
  );
  next = replaceExactly(
    next,
    `  const addNewResources = useCallback6(
    (listName, resources) => {
      addTemporaryResource(
        listName,
        resources.map((item) => item.qortalMetadata)
      );`,
    [
      '  const addNewResources = useCallback6(',
      '    (listName, resources) => {',
      '      const metadata = resources.map((item) => item.qortalMetadata).filter(Boolean);',
      '      addTemporaryResource(listName, metadata);',
      '      if (listName === "LIST_POSTS_FEED" || listName === "LIST_POSTS_FEED_FOLLOWING_SUB") {',
      '        const current = useListStore.getState().lists[listName]?.items || [];',
      '        const seen = new Set(current.map((item) => `${item?.service}-${item?.name}-${item?.identifier}`));',
      '        const fresh = metadata.filter((item) => {',
      '          const key = `${item?.service}-${item?.name}-${item?.identifier}`;',
      '          if (!item?.identifier || seen.has(key)) return false;',
      '          seen.add(key);',
      '          return true;',
      '        });',
      '        if (fresh.length) {',
      '          fresh.sort((a, b) => (b?.created || 0) - (a?.created || 0));',
      '          useListStore.getState().addList(listName, fresh.concat(current));',
      '        }',
      '      }',
    ].join('\n'),
    1,
    'keep new posts on the feed list'
  );

  next = replaceExactly(
    next,
    `async function getVideoMimeTypeFromUrl(qortalVideoResource) {`,
    `function torqPlayableVideoType(mimeType, filename) {
  const mime = String(mimeType || "").split(";")[0].trim().toLowerCase();
  const name = String(filename || "").toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";
  if (mime === "video/webm") return "video/webm";
  if (mime === "video/mp4" || mime === "video/quicktime" || mime === "video/x-quicktime" || mime === "video/x-m4v" || mime === "video/m4v" || mime === "video/3gpp") {
    return "video/mp4";
  }
  if (ext === "webm") return "video/webm";
  if (ext === "mp4" || ext === "m4v" || ext === "mov" || ext === "qt" || ext === "3gp") return "video/mp4";
  if (mime.indexOf("video/") === 0) return mime;
  return "video/mp4";
}
async function getVideoMimeTypeFromUrl(qortalVideoResource) {`,
    1,
    'quicktime playback helper'
  );
  next = replaceExactly(
    next,
    `type: encryption.mimeType || "video/mp4"`,
    `type: torqPlayableVideoType(encryption.mimeType, filename)`,
    2,
    'encrypted quicktime playback type'
  );
  next = replaceExactly(
    next,
    `type: type || "video/mp4"`,
    `type: torqPlayableVideoType(type, filename)`,
    1,
    'public quicktime playback type'
  );

  next = replaceExactly(
    next,
    'async (params, listName, returnType = "JSON", cancelRequests, filterOutDuplicateIdentifiers, existingIdentifiers) => {',
    'async (params, listName, returnType = "JSON", cancelRequests, filterOutDuplicateIdentifiers, existingIdentifiers, skipBodies) => {',
    1,
    'search without bodies'
  );
  next = replaceExactly(
    next,
    'async (params, listOfResources, listName, returnType = "JSON", cancelRequests) => {',
    'async (params, listOfResources, listName, returnType = "JSON", cancelRequests, skipBodies) => {',
    1,
    'preloaded search without bodies'
  );
  next = replaceExactly(
    next,
    'fetchDataFromResults(searchCache, returnType);',
    'if (!skipBodies) fetchDataFromResults(searchCache, returnType, listName);',
    2,
    'cached search bodies'
  );
  next = replaceExactly(
    next,
    'fetchDataFromResults(filteredResults, returnType);',
    'if (!skipBodies) fetchDataFromResults(filteredResults, returnType, listName);',
    2,
    'search bodies'
  );
  // A list downloaded every body of a page at once, and a 4 MB picture post
  // at the bottom came with the first screen. For Torq's feeds,
  // `__torqFetchBodiesWhenNear` keeps the fetch and says no: each row's
  // placeholder, which now gets its item, asks for its body once near.
  next = replaceExactly(
    next,
    `  const fetchDataFromResults = useCallback6(
    (responseData, returnType) => {
      for (const item of responseData) {`,
    `  const fetchDataFromResults = useCallback6(
    (responseData, returnType, listName) => {
      const whenNear = globalThis.__torqFetchBodiesWhenNear;
      if (typeof whenNear === "function" && whenNear(listName, (item) => fetchIndividualPublishJson(item, returnType, false), responseData)) return;
      for (const item of responseData) {`,
    1,
    'bodies when near'
  );
  next = replaceExactly(
    next,
    'return renderListItemLoader(validResource === null ? "LOADING" : "ERROR");',
    'return renderListItemLoader(validResource === null ? "LOADING" : "ERROR", item);',
    2,
    'placeholder knows its item'
  );
  next = replaceExactly(
    next,
    `              filterDuplicateIdentifiers,
              existingIdentifiers
            );`,
    `              filterDuplicateIdentifiers,
              existingIdentifiers,
              true
            );`,
    1,
    'merged page sources'
  );
  next = replaceExactly(
    next,
    '      return allResults;',
    `      fetchDataFromResults(allResults, returnType, listName);
      return allResults;`,
    1,
    'merged page bodies'
  );

  // Every usePublish() caller subscribed to the whole publish store, and each
  // list to the whole cache store, so every post body that arrived re-rendered
  // every mounted post card. Subscribe to the one entry each of them reads.
  next = replaceExactly(
    next,
    '  const publish = usePublishStore().getPublish(metadata || null, true);',
    '  const publish = usePublishStore((state) => state.getPublish(metadata || null, true));',
    1,
    'publish store selector'
  );
  next = replaceExactly(
    next,
    '  const temporaryResources = useCacheStore().getTemporaryResources(listName);',
    `  const temporaryResources = useCacheStore(
    (s) => s.getTemporaryResources(listName),
    (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => item === b[index])
  );`,
    2,
    'temporary resources selector'
  );
  next = replaceExactly(
    next,
    '  const isListExpired = useCacheStore().isListExpired(listName);',
    '  const isListExpired = useCacheStore((s) => s.isListExpired(listName));',
    2,
    'list expiry selector'
  );

  next = replaceExactly(
    next,
    `      const responseData = await lists.fetchPreloadedResources(
        parsedParams,
        listOfResources,
        listName,
        returnType,
        true
      );`,
    `      const responseData = await lists.fetchPreloadedResources(
        parsedParams,
        listOfResources,
        listName,
        returnType,
        false
      );`,
    1,
    'preloaded list keeps other bodies'
  );

  // The new-post check searched the list's own identifier. Following's list
  // identifier is a placeholder, so that check could never find a post.
  next = replaceExactly(
    next,
    '        parsedParams.identifier = generatedIdentifier;',
    '        parsedParams.identifier = parsedParams.identifier || generatedIdentifier;',
    1,
    'new post check identifier'
  );

  // useListReturn(null) selected a new [] on every list-store update, so each
  // like, follow and follower-count hook waiting for its identifier re-rendered
  // its whole post card whenever any list anywhere changed.
  next = replaceExactly(
    next,
    `function useListReturn(listName) {
  const list = useListStore((state) => listName ? state.lists[listName]?.items : []) || [];`,
    `var TORQ_NO_LIST_ITEMS = Object.freeze([]);
function useListReturn(listName) {
  const list = useListStore((state) => listName ? state.lists[listName]?.items : TORQ_NO_LIST_ITEMS) || TORQ_NO_LIST_ITEMS;`,
    1,
    'stable empty list selection'
  );
  next = replaceExactly(
    next,
    `  const temporaryResources = listName ? getTemporaryResources(listName) : [];
  return useMemo14(() => {
    if (!listName) return [];`,
    `  const temporaryResources = listName ? getTemporaryResources(listName) : TORQ_NO_LIST_ITEMS;
  return useMemo14(() => {
    if (!listName) return TORQ_NO_LIST_ITEMS;`,
    1,
    'stable empty list result'
  );

  // Torq puts the last Home page into these stores before Home's list
  // mounts (homeSnapshot.ts); qapp-core doesn't export them.
  next = replaceExactly(
    next,
    `var ResourceListDisplay = React17.memo(`,
    `globalThis.__torqQappStores = { useCacheStore, useListStore };
var ResourceListDisplay = React17.memo(`,
    1,
    'stores for the Home snapshot'
  );

  return `${MARKER}\n${next}`;
}
