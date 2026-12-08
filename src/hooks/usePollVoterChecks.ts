import { useEffect, useMemo, useRef, useState } from 'react';
import { useGlobal } from 'qapp-core';
import {
  checkVoter,
  fetchAccountByAddress,
  fetchGroupMemberAddresses,
  fetchVoterAccount,
  peekGroupMemberAddresses,
  peekVoterAccounts,
  type VoterAccount,
} from '../utils/pollEligibility';
import { mapWithLimit } from '../utils/pollQdn';
import type { PollVoterRules, PollWeighting } from '../utils/polls';

const LOOKUP_CONCURRENCY = 4;
/** A lookup that failed is tried again after this long… */
const FIRST_RETRY_MS = 2_000;
/** …doubling each time it fails again, up to this. */
const RETRY_MS = 30_000;
/** Answers that land close together are drawn in one go. */
const FLUSH_MS = 80;

/**
 * Whether the reader may vote: 'anyone' for a poll without rules,
 * 'checking' while their account is looked up.
 */
export type MyVoteCheck =
  | 'anyone'
  | 'signed-out'
  | 'checking'
  | 'eligible'
  | 'ineligible';

/**
 * Look up the accounts a poll's rules or weighting need: each voter's level
 * and blocks minted, the group's members, and the reader's own account.
 * A poll that votes one each with no rules looks nothing up.
 */
export function usePollVoterChecks({
  rules,
  weighting,
  names,
  shouldFetch = true,
}: {
  rules: PollVoterRules | null;
  weighting: PollWeighting;
  names: string[];
  shouldFetch?: boolean;
}) {
  const { auth } = useGlobal();
  const address = auth?.address || '';
  const active = Boolean(rules) || weighting === 'minting';
  const groupId = rules?.groupId ?? 0;
  const namesKey = useMemo(
    () =>
      Array.from(new Set(names.filter(Boolean)))
        .sort()
        .join('\n'),
    [names]
  );
  const [accounts, setAccounts] = useState<Record<string, VoterAccount | null>>(
    () => (namesKey ? peekVoterAccounts(namesKey.split('\n')) : {})
  );
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const [members, setMembers] = useState<Set<string> | null>(() =>
    groupId ? peekGroupMemberAddresses(groupId) : null
  );
  const [me, setMe] = useState<VoterAccount | undefined>(undefined);
  const [retry, setRetry] = useState(0);
  const [voterRetry, setVoterRetry] = useState(0);
  const voterFailures = useRef(0);

  useEffect(() => {
    if (!shouldFetch || !groupId) return;
    let cancelled = false;
    let timer = 0;
    fetchGroupMemberAddresses(groupId)
      .then((next) => {
        if (!cancelled) setMembers(next);
      })
      .catch(() => {
        if (!cancelled) {
          timer = window.setTimeout(() => setRetry((n) => n + 1), RETRY_MS);
        }
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [groupId, retry, shouldFetch]);

  useEffect(() => {
    if (!active || !shouldFetch || !namesKey) return;
    const missing = namesKey
      .split('\n')
      .filter((name) => !(name in accountsRef.current));
    if (missing.length === 0) return;
    let cancelled = false;
    let failed = false;
    let retryTimer = 0;
    let flushTimer = 0;
    let found: Record<string, VoterAccount | null> = {};
    const flush = () => {
      window.clearTimeout(flushTimer);
      flushTimer = 0;
      if (cancelled || Object.keys(found).length === 0) return;
      const next = found;
      found = {};
      setAccounts((current) => ({ ...current, ...next }));
    };
    void mapWithLimit(missing, LOOKUP_CONCURRENCY, async (name) => {
      // A newer run (more voters came in) does the rest.
      if (cancelled) return;
      try {
        // Read `found` only once the answer is in: a flush meanwhile swaps
        // it for a new object, and writing into the old one loses the voter.
        const account = await fetchVoterAccount(name);
        found[name] = account;
        if (!flushTimer) flushTimer = window.setTimeout(flush, FLUSH_MS);
      } catch {
        failed = true;
      }
    }).then(() => {
      if (cancelled) return;
      flush();
      if (!failed) {
        voterFailures.current = 0;
        return;
      }
      const wait = Math.min(
        RETRY_MS,
        FIRST_RETRY_MS * 2 ** voterFailures.current
      );
      voterFailures.current += 1;
      retryTimer = window.setTimeout(() => setVoterRetry((n) => n + 1), wait);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(flushTimer);
      window.clearTimeout(retryTimer);
    };
  }, [active, namesKey, retry, voterRetry, shouldFetch]);

  const hasRules = Boolean(rules);
  useEffect(() => {
    if (!hasRules || !address || !shouldFetch) return;
    let cancelled = false;
    let timer = 0;
    fetchAccountByAddress(address)
      .then((account) => {
        if (!cancelled) setMe(account);
      })
      .catch(() => {
        // Stays 'checking' until a later look works.
        if (!cancelled) {
          timer = window.setTimeout(() => setRetry((n) => n + 1), RETRY_MS);
        }
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [address, hasRules, retry, shouldFetch]);

  // An account looked up for someone who has since switched names is not theirs.
  const mine = me && me.address === address ? me : undefined;
  let myCheck: MyVoteCheck = 'anyone';
  if (rules) {
    if (!address) myCheck = 'signed-out';
    else {
      const check = checkVoter(mine, rules, members);
      myCheck = check === 'pending' ? 'checking' : check;
    }
  }

  return { accounts, members, me: mine, myCheck };
}
