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
    `globalThis.__torqFeedTrustIncoming = listName;
    useCacheStore.getState().deleteSearchCache(listName);
    getResourceList();`,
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
        await new Promise((res) => {
          setTimeout(() => {
            res(null);
          }, 500);
        });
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
        !alreadyShowing,
        // cancelRequests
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
    `  useEffect25(() => {
    if (!inView) {
      hasTriggeredRef.current = false;
      return;
    }
    if (hasTriggeredRef.current) return;
    if (Date.now() - (hasTriggeredRef.firedAt || 0) < 12e3) return;
    hasTriggeredRef.current = true;
    hasTriggeredRef.firedAt = Date.now();
    setIsLoading(true);
    onLoadMore().finally(() => {
      setIsLoading(false);
    });
  }, [inView]);`,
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
    `  const disabledVirutalizationStyles = useMemo22(() => {`,
    `  useEffect26(() => {
    if (ref?.current) ref.current.loadMoreRequest = () => getResourceMoreList();
  }, [getResourceMoreList]);
  const disabledVirutalizationStyles = useMemo22(() => {`,
    1,
    'feed load more request'
  );
  next = replaceExactly(
    next,
    `  const disabledVirutalizationStyles = useMemo23(() => {`,
    `  useEffect27(() => {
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

  return `${MARKER}\n${next}`;
}
