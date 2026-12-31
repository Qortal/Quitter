/**
 * qapp-core's own types for what useGlobal() hands out, so a helper that
 * takes `lists` or `identifierOperations` asks for what qapp-core gives
 * rather than a hand-written copy that drifts from it. Type imports only:
 * nothing of qapp-core loads at run time.
 */
import type { useGlobal } from 'qapp-core';

type QappGlobal = ReturnType<typeof useGlobal>;

/** useGlobal().lists */
export type QappLists = QappGlobal['lists'];

/** useGlobal().identifierOperations */
export type QappIdentifierOperations = QappGlobal['identifierOperations'];

/** identifierOperations.hashString */
export type HashString = QappIdentifierOperations['hashString'];

/**
 * The one call on `lists` that Torq's search helpers make. It takes
 * qapp-core's search; the rows are read as Core sent them, so a stand-in
 * that returns fewer fields still fits.
 */
export type QdnSearchLists = {
  fetchResourcesResultsOnly: (
    params: Parameters<QappLists['fetchResourcesResultsOnly']>[0]
  ) => Promise<unknown[]>;
};
