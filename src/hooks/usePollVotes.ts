import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { useAtomEntry } from './useAtomEntry';
import { showError, useGlobal } from 'qapp-core';
import {
  clearOptimisticVote,
  optimisticVotesAtom,
  setOptimisticVote,
} from '../state/global/polls';
import { ENTITY_VOTE } from '../constants/qdn';
import {
  collectPublishedPollVotes,
  voteHashStrength,
  voteOnPoll,
} from '../utils/pollQdn';
import { readVoteOptionId } from '../utils/polls';
import {
  cachedHashString,
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
} from '../utils/qdnResourceSearch';
import {
  invalidatePollVotes,
  peekPollVotes,
  writePollVotes,
} from '../utils/qdnMemoryCache';
import {
  clearStoredPollVote,
  readStoredPollVote,
  writeStoredPollVote,
} from '../utils/pollVoteMemory';
import { showFailure } from '../utils/showFailure';

export interface PollVote {
  userName: string;
  optionId: string;
  timestamp: number;
}

function votePublisherName(entry: unknown): string {
  if (!entry || typeof entry !== 'object') return '';
  const record = entry as {
    name?: string;
    qortalMetadata?: { name?: string };
  };
  return (record.name || record.qortalMetadata?.name || '').trim();
}

export function usePollVotes(
  postIdentifier: string,
  shouldFetch: boolean = true,
  voteKey?: string,
  groupId?: number,
  /** When voting closed. Votes published after it are not counted. */
  endsAt?: number | null
) {
  const { identifierOperations, auth, lists } = useGlobal();
  const cachedVotes = peekPollVotes(postIdentifier);
  const [isLoading, setIsLoading] = useState(
    () => shouldFetch && !(cachedVotes && cachedVotes.length > 0)
  );
  const [isVoting, setIsVoting] = useState(false);
  const [remoteVotes, setRemoteVotes] = useState<PollVote[]>(cachedVotes ?? []);
  const optimistic = useAtomEntry(optimisticVotesAtom, postIdentifier);
  const setOptimisticVotes = useSetAtom(optimisticVotesAtom);
  const listsRef = useRef(lists);
  const operationsRef = useRef(identifierOperations);
  listsRef.current = lists;
  operationsRef.current = identifierOperations;
  const hasOperations = Boolean(identifierOperations);

  useEffect(() => {
    const identifierOperations = operationsRef.current;
    const lists = listsRef.current;
    const cached = peekPollVotes(postIdentifier);
    setRemoteVotes(cached ?? []);
    if (!shouldFetch || !postIdentifier || !identifierOperations) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(!(cached && cached.length > 0));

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
        if (!voteHash || !postHash) return;
        const identifier = voteHash + postHash;
        const res = await searchQdnResources(lists, {
          identifier,
          service: 'DOCUMENT',
          limit: 0,
          mode: 'LATEST',
          includeMetadata: true,
          includemetadata: true,
        });
        if (cancelled) return;
        lists.addList(identifier, res);
        const resources = res || [];
        const byName = new Map<string, PollVote>();
        const remember = (vote: PollVote) => {
          const existing = byName.get(vote.userName);
          if (existing && existing.timestamp > vote.timestamp) return;
          byName.set(vote.userName, vote);
          if (!cancelled) setRemoteVotes(Array.from(byName.values()));
        };
        // Titles on the search hit are the choice. That is the same one-request
        // path likes use, so the tally does not wait on a download per voter.
        const fromSearch = await collectPublishedPollVotes(resources, {
          fetch: false,
          voteKey,
          groupId,
          onVote: remember,
        });
        if (cancelled) return;
        const named = resources.filter((entry) => votePublisherName(entry));
        const choicesAreOnTheSearch =
          !voteKey &&
          !groupId &&
          named.every((entry) => readVoteOptionId(entry as never));
        if (fromSearch.length > 0) writePollVotes(postIdentifier, fromSearch);
        if (choicesAreOnTheSearch || named.length === 0) {
          if (fromSearch.length === 0) invalidatePollVotes(postIdentifier);
          setRemoteVotes(fromSearch);
          return;
        }
        const nextVotes = await collectPublishedPollVotes(resources, {
          fetch: true,
          voteKey,
          groupId,
          onVote: remember,
        });
        if (cancelled) return;
        if (nextVotes.length > 0) writePollVotes(postIdentifier, nextVotes);
        else invalidatePollVotes(postIdentifier);
        setRemoteVotes(nextVotes);
      } catch (error) {
        console.error('Error fetching poll votes:', error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void fetchVotes();
    return () => {
      cancelled = true;
    };
  }, [groupId, postIdentifier, shouldFetch, voteKey, hasOperations]);

  const storedOption =
    auth?.name && postIdentifier
      ? readStoredPollVote(auth.name, postIdentifier)
      : null;

  const closed = endsAt != null && Date.now() >= endsAt;
  const votes = useMemo(() => {
    const byName = new Map<string, PollVote>();
    for (const vote of remoteVotes) {
      if (endsAt != null && vote.timestamp > endsAt) continue;
      byName.set(vote.userName, vote);
    }
    // After the close only published votes count, not a choice kept locally.
    if (closed) return Array.from(byName.values());
    if (auth?.name && storedOption) {
      const existing = byName.get(auth.name);
      byName.set(auth.name, {
        userName: auth.name,
        optionId: storedOption,
        timestamp: existing?.timestamp ?? Date.now(),
      });
    }
    if (optimistic?.userName) {
      byName.set(optimistic.userName, {
        userName: optimistic.userName,
        optionId: optimistic.optionId,
        timestamp: Date.now(),
      });
    }
    return Array.from(byName.values());
  }, [auth?.name, closed, endsAt, optimistic, remoteVotes, storedOption]);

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
      const userName = auth?.name;
      if (!userName) {
        showError('Sign in with a Qortal name to vote.');
        return;
      }
      if (!postIdentifier || isVoting || myOptionId === optionId) {
        return;
      }
      if (endsAt != null && Date.now() >= endsAt) {
        showError('This poll has closed');
        return;
      }
      setOptimisticVotes((current) =>
        setOptimisticVote(current, {
          postId: postIdentifier,
          optionId,
          previousOptionId: myOptionId,
          userName,
        })
      );
      writeStoredPollVote(userName, postIdentifier, optionId);
      setRemoteVotes((current) => {
        const next = current.filter((entry) => entry.userName !== userName);
        next.push({
          userName,
          optionId,
          timestamp: Date.now(),
        });
        writePollVotes(postIdentifier, next);
        return next;
      });
      setIsVoting(true);
      try {
        const voteIdentifier =
          voteKey || groupId
            ? await voteOnPoll(
                postIdentifier,
                optionId,
                identifierOperations,
                userName,
                lists.addNewResources,
                voteKey,
                groupId
              )
            : await voteOnPoll(
                postIdentifier,
                optionId,
                identifierOperations,
                userName,
                lists.addNewResources
              );
        invalidateQdnSearchesForIdentifier(voteIdentifier);
        setRemoteVotes((current) => {
          if (current.length > 0) writePollVotes(postIdentifier, current);
          return current;
        });
      } catch (error) {
        setOptimisticVotes((current) =>
          clearOptimisticVote(current, postIdentifier)
        );
        if (myOptionId) writeStoredPollVote(userName, postIdentifier, myOptionId);
        else clearStoredPollVote(userName, postIdentifier);
        setRemoteVotes((current) => {
          const withoutMe = current.filter((entry) => entry.userName !== userName);
          if (myOptionId) {
            withoutMe.push({
              userName,
              optionId: myOptionId,
              timestamp: Date.now(),
            });
          }
          if (withoutMe.length > 0) writePollVotes(postIdentifier, withoutMe);
          else invalidatePollVotes(postIdentifier);
          return withoutMe;
        });
        showFailure(error, "Couldn't save your vote. Try again.", 'Poll vote');
      } finally {
        setIsVoting(false);
      }
    },
    [
      auth?.name,
      endsAt,
      identifierOperations,
      isVoting,
      lists.addNewResources,
      myOptionId,
      groupId,
      postIdentifier,
      setOptimisticVotes,
      voteKey,
    ]
  );

  return {
    votes,
    votersByOption,
    counts,
    total: votes.length,
    myOptionId,
    isLoading: Boolean(shouldFetch && isLoading),
    isVoting,
    closed,
    vote,
  };
}
