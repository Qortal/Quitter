import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAtom } from 'jotai';
import { showError, useGlobal } from 'qapp-core';
import {
  clearOptimisticVote,
  optimisticVotesAtom,
  setOptimisticVote,
} from '../state/global/polls';
import { ENTITY_VOTE } from '../constants/qdn';
import { POLL_VOTE_SEARCH_LIMIT } from '../constants/polls';
import {
  collectPublishedPollVotes,
  voteHashStrength,
  voteOnPoll,
} from '../utils/pollQdn';
import {
  cachedHashString,
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
} from '../utils/qdnResourceSearch';

export interface PollVote {
  userName: string;
  optionId: string;
  timestamp: number;
}

export function usePollVotes(
  postIdentifier: string,
  shouldFetch: boolean = true
) {
  const { identifierOperations, auth, lists } = useGlobal();
  const [hasFetched, setHasFetched] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [remoteVotes, setRemoteVotes] = useState<PollVote[]>([]);
  const [optimisticVotes, setOptimisticVotes] = useAtom(optimisticVotesAtom);
  const optimistic = optimisticVotes[postIdentifier];

  useEffect(() => {
    setHasFetched(false);
    setRemoteVotes([]);
  }, [postIdentifier]);

  useEffect(() => {
    if (!shouldFetch || hasFetched || !postIdentifier || !identifierOperations) {
      return;
    }

    let cancelled = false;

    const fetchVotes = async () => {
      try {
        const strength = voteHashStrength();
        const voteHash = await cachedHashString(
          identifierOperations,
          ENTITY_VOTE,
          strength
        );
        const postHash = await cachedHashString(
          identifierOperations,
          postIdentifier,
          strength
        );
        if (!voteHash || !postHash) {
          setHasFetched(true);
          return;
        }
        const identifier = voteHash + postHash;
        const res = await searchQdnResources(lists, {
          identifier,
          service: 'DOCUMENT',
          includemetadata: true,
          prefix: false,
          limit: POLL_VOTE_SEARCH_LIMIT,
        });
        lists.addList(identifier, res);
        const nextVotes = await collectPublishedPollVotes(res || [], {
          fetch: true,
        });
        if (!cancelled) {
          setRemoteVotes(nextVotes);
        }
      } catch (error) {
        console.error('Error fetching poll votes:', error);
      } finally {
        if (!cancelled) {
          setHasFetched(true);
        }
      }
    };

    void fetchVotes();
    return () => {
      cancelled = true;
    };
  }, [
    postIdentifier,
    identifierOperations,
    shouldFetch,
    hasFetched,
    lists,
  ]);

  const votes = useMemo(() => {
    const byName = new Map<string, PollVote>();
    for (const vote of remoteVotes) {
      byName.set(vote.userName, vote);
    }
    if (optimistic?.userName) {
      byName.set(optimistic.userName, {
        userName: optimistic.userName,
        optionId: optimistic.optionId,
        timestamp: Date.now(),
      });
    }
    return Array.from(byName.values());
  }, [optimistic, remoteVotes]);

  const counts = useMemo(() => {
    const next: Record<string, number> = {};
    for (const vote of votes) {
      next[vote.optionId] = (next[vote.optionId] || 0) + 1;
    }
    return next;
  }, [votes]);

  const votersByOption = useMemo(() => {
    const next: Record<string, PollVote[]> = {};
    for (const vote of votes) {
      (next[vote.optionId] ||= []).push(vote);
    }
    for (const list of Object.values(next)) {
      list.sort((left, right) => right.timestamp - left.timestamp);
    }
    return next;
  }, [votes]);

  const myOptionId =
    votes.find((vote) => vote.userName === auth?.name)?.optionId || null;

  const vote = useCallback(
    async (optionId: string) => {
      if (!auth?.name) {
        showError('You must be logged in to vote');
        return;
      }
      if (!postIdentifier || isVoting || myOptionId === optionId) {
        return;
      }
      setOptimisticVotes((current) =>
        setOptimisticVote(current, {
          postId: postIdentifier,
          optionId,
          previousOptionId: myOptionId,
          userName: auth.name,
        })
      );
      setRemoteVotes((current) => {
        const next = current.filter((entry) => entry.userName !== auth.name);
        next.push({
          userName: auth.name,
          optionId,
          timestamp: Date.now(),
        });
        return next;
      });
      setIsVoting(true);
      try {
        const voteIdentifier = await voteOnPoll(
          postIdentifier,
          optionId,
          identifierOperations,
          auth.name,
          lists.addNewResources
        );
        invalidateQdnSearchesForIdentifier(voteIdentifier);
      } catch (error) {
        setOptimisticVotes((current) =>
          clearOptimisticVote(current, postIdentifier)
        );
        setRemoteVotes((current) => {
          const withoutMe = current.filter((entry) => entry.userName !== auth.name);
          if (myOptionId) {
            withoutMe.push({
              userName: auth.name,
              optionId: myOptionId,
              timestamp: Date.now(),
            });
          }
          return withoutMe;
        });
        showError(
          error instanceof Error ? error.message : 'Could not publish your vote'
        );
      } finally {
        setIsVoting(false);
      }
    },
    [
      auth?.name,
      identifierOperations,
      isVoting,
      lists.addNewResources,
      myOptionId,
      postIdentifier,
      setOptimisticVotes,
    ]
  );

  return {
    votes,
    votersByOption,
    counts,
    total: votes.length,
    myOptionId,
    isLoading: Boolean(shouldFetch && postIdentifier && !hasFetched),
    isVoting,
    vote,
  };
}
