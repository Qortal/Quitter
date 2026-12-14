import { useEffect, useRef, useState } from 'react';
import {
  parseCommentIdentifier,
  TIP_SIG_START,
  tipAmountText,
  type Tqc1Body,
  type Tqc1Node,
} from '../utils/tqc1';
import {
  checkCommentTips,
  MISSING_PAYMENT_GIVE_UP_MS,
  type CommentTip,
} from '../utils/tqc1Tips';
import { useSubwireHash } from './useSubwireHash';

const RECHECK_MS = 60_000;

/** The tip a tqc1 reply's post data carries (tqc1Replies' replyPost). */
export interface ReplyTip {
  signature: string;
  amount: number;
  /** Who it was paid to: the thread's subject's publisher. */
  publisher: string;
}

export function readReplyTip(data: unknown): ReplyTip | null {
  const tip = (data as { tip?: unknown } | null)?.tip as
    | Partial<ReplyTip>
    | null
    | undefined;
  if (!tip || typeof tip !== 'object') return null;
  const { signature, amount, publisher } = tip;
  if (typeof signature !== 'string' || typeof publisher !== 'string') {
    return null;
  }
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  return { signature, amount, publisher };
}

/**
 * A tqc1 comment shown as a post: the tip it carries, checked on chain the
 * way the comments panel checks it, only while the post is on screen. A tip
 * still being checked is checked again each minute, for its 30 minutes.
 */
export function useCommentTip(
  meta: { name: string; identifier: string; created?: number },
  data: unknown,
  active: boolean
): CommentTip | null {
  const id = parseCommentIdentifier(meta.identifier);
  const replyTip = id ? readReplyTip(data) : null;
  const hash = useSubwireHash();
  const hashRef = useRef(hash);
  hashRef.current = hash;
  const [tip, setTip] = useState<CommentTip | null>(null);
  const { name, identifier } = meta;
  const created = meta.created ?? 0;
  const signature = replyTip?.signature;
  const amount = replyTip?.amount;
  const publisher = replyTip?.publisher;

  useEffect(() => {
    const parsed = parseCommentIdentifier(identifier);
    if (!active || !parsed || !signature || !amount || !publisher) {
      return undefined;
    }
    let cancelled = false;
    let timer: number | undefined;
    const node: Tqc1Node = {
      ...parsed,
      name,
      identifier,
      created,
      updated: null,
      deleted: false,
      onChain: false,
      text: null,
      needsBody: true,
      hasMedia: false,
      hiddenByOwner: false,
      app: null,
      tip: {
        amountText: tipAmountText(amount),
        sigStart: signature.slice(0, TIP_SIG_START),
      },
      replies: [],
    };
    const body: Tqc1Body = { tqc: 1, text: '', tip: { signature, amount } };
    const run = async () => {
      const tips = await checkCommentTips({
        S: parsed.S,
        publisher,
        nodes: [node],
        bodyOf: () => body,
        hash: hashRef.current,
      }).catch(() => null);
      if (cancelled || !tips) return;
      const found = tips.get(identifier) ?? null;
      setTip(found);
      if (
        found?.state === 'checking' &&
        Date.now() - created < MISSING_PAYMENT_GIVE_UP_MS
      ) {
        timer = window.setTimeout(() => void run(), RECHECK_MS);
      }
    };
    void run();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, name, identifier, created, signature, amount, publisher]);

  return replyTip ? tip : null;
}
