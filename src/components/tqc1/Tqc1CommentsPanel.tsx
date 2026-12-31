import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import {
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  Drawer,
  IconButton,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import { useGlobal } from 'qapp-core';
import { QortalAvatar } from '../QortalAvatar';
import { LinkedText } from '../LinkedText';
import { useNavigateIfRouted } from '../chain/cardHelpers';
import { commentPieces } from '../../utils/commentPieces';
import { ConfirmDialog } from '../ConfirmDialog';
import { hubErrorText, isHubDecline } from '../../utils/hubDecline';
import {
  bodyGoesOnChain,
  buildBody,
  foreignParentKey,
  subjectPublisher,
  threadKey,
  tqc1Subjects,
  type Tqc1Body,
  type Tqc1Node,
} from '../../utils/tqc1';
import {
  deleteTqc1Comment,
  editTqc1CommentText,
  fetchMissingBodies,
  flattenTqc1,
  listsSubjectRecord,
  loadTqc1Thread,
  onTqc1ThreadChange,
  otherAppOf,
  owedTqc1SubjectRecord,
  publishOwedTqc1SubjectRecord,
  publishTqc1Comment,
  settleOwedTqc1SubjectRecord,
  type OwedTqc1SubjectRecord,
  type Tqc1Parent,
} from '../../utils/tqc1Qdn';
import {
  fetchOlderTexts,
  flattenOlder,
  flattenOlderThread,
  loadOlderComments,
  NO_OLDER_THREAD,
  superLikeTail,
  type OlderComment,
  type OlderCommentsSource,
} from '../../utils/olderComments';
import {
  formatQort,
  loadQTubeSuperLikeMessage,
  loadQTubeVideoStats,
  type QTubeSuperLike,
} from '../../utils/qtubeStats';
import { mapPool } from '../../utils/mapPool';
import {
  checkCommentTips,
  MISSING_PAYMENT_GIVE_UP_MS,
  type CommentTip,
} from '../../utils/tqc1Tips';
import { ownerAddress } from '../../utils/chainPayments';
import {
  getOwnSubwireTips,
  onlySubjectWaits,
  retrySubwireTips,
  sendSubwireTip,
  settleOwnSubwireTips,
  subscribeOwnSubwireTips,
  subwireTipErrorMessage,
  type OwnSubwireTip,
} from '../../utils/subwireTips';
import { useSubwireHash } from '../../hooks/useSubwireHash';
import type { Tqc1CommentsTarget } from './Tqc1CommentsButton';
import { StandardReplyEditor } from './StandardReplyEditor';
import { SubwireTipSheet } from './SubwireTipSheet';
import { TipBadge, type TipBadgeState } from './TipBadge';
import { WrittenInLabel } from '../WrittenInLabel';
import { openContentLink } from '../../utils/openContentLink';
import { writtenInLink } from '../../utils/writtenInLink';
import { formatTipQort, TIP_TINT_ALPHA } from './tipStyle';

/** Shown once per device, the first time a comment grows too long for the chain. */
export const CHAIN_TIP_KEY = 'torq_tqc1_chain_tip_seen';
const MAX_INDENT = 4;
const MAX_TAGS = 3;
/** How often tips still being checked are checked again. */
const TIP_RECHECK_MS = 60_000;
const NO_TIPS = new Map<string, CommentTip>();
const NO_OWN_TIPS: OwnSubwireTip[] = [];
/** The retry that sends only a thread's subject record. */
const FINISH = 'finish';
/** A comment to focus that doesn't show this long after is left alone. */
const FOCUS_WAIT_MS = 10_000;

function timeAgo(ms: number, now = Date.now()): string {
  const seconds = Math.max(0, (now - ms) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d`;
  return new Date(ms).toLocaleDateString();
}

/** Hashtags in a comment, for search: no '#', at most three. */
function hashtagsOf(text: string): string[] {
  const tags = [...text.matchAll(/#([\p{L}\p{N}_]{1,24})/gu)].map((m) =>
    m[1].toLowerCase()
  );
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

const stop = (event: SyntheticEvent) => event.stopPropagation();
const bodyKey = (node: { name: string; identifier: string }) =>
  `${node.name}|${node.identifier}`;

const isMine = (myName: string | null, name: string) =>
  !!myName && myName.toLowerCase() === name.toLowerCase();

/** A tipped comment by name and id, to find your own tips' comments. */
const ownTipKey = (name: string, C: string) => `${name.toLowerCase()}|${C}`;

/** Your own tips on one article, kept up to date as they are published. */
function useOwnSubwireTips(article: string | null): OwnSubwireTip[] {
  return useSyncExternalStore(subscribeOwnSubwireTips, () =>
    article ? getOwnSubwireTips(article) : NO_OWN_TIPS
  );
}

/**
 * What to say when a tip's retry fails, beyond what its row says: nothing
 * for a decline, or for a record or comment the row still offers.
 */
function tipFailureNotice(error: unknown): string | null {
  const code = error instanceof Error ? error.message : '';
  return code === 'tip-expired' ||
    code === 'payment-not-found' ||
    code === 'subject-unpublished'
    ? subwireTipErrorMessage(error)
    : null;
}

type ReplyTarget =
  | { kind: 'tqc1'; node: Tqc1Node }
  | { kind: 'older'; comment: OlderComment }
  | { kind: 'superlike'; like: QTubeSuperLike };

/** Q-Tube keeps a SuperLike's message in a BLOG_COMMENT: answers point at it. */
const SUPER_LIKE_SERVICE = 'BLOG_COMMENT';
const SUPER_LIKE_TEXT = { dark: '#E4B83F', light: '#9A6F00' };

interface ThreadState {
  S: string;
  comments: Tqc1Node[];
  foreignAnswers: Map<string, Tqc1Node[]>;
  count: number;
  pinned: string[];
  locked: boolean;
}

interface OlderState {
  /** Top level: comments, and answers to a SuperLike that isn't shown. */
  comments: OlderComment[];
  /** Each older comment's key for answers to it, by `name|identifier`. */
  keys: Map<string, string>;
  count: number;
  /** Older answers under each SuperLike shown, by its `name|identifier`. */
  toSuperLikes: Map<string, OlderComment[]>;
}

const NO_OLDER: OlderState = {
  comments: [],
  keys: new Map(),
  count: 0,
  toSuperLikes: new Map(),
};

interface SuperLikeState {
  /** The video's SuperLikes that passed Q-Tube's payment checks, newest first. */
  likes: QTubeSuperLike[];
  /** Each SuperLike's key for answers to it, by `name|identifier`. */
  keys: Map<string, string>;
}

const NO_SUPER_LIKES: SuperLikeState = { likes: [], keys: new Map() };

/** A video's SuperLikes, as Q-Tube shows them above its comments. */
async function loadSuperLikes(
  channel: string,
  metadataIdentifier: string,
  viewer: string
): Promise<QTubeSuperLike[]> {
  try {
    // The card's own read, when it is fresh: the payments are checked once.
    const stats = await loadQTubeVideoStats(
      channel,
      metadataIdentifier,
      viewer
    );
    return stats.superLikers.filter((like) => like.identifier);
  } catch {
    return [];
  }
}

/** Each SuperLike's message, '' for none; left out when it can't be read. */
async function fetchSuperLikeMessages(
  likes: QTubeSuperLike[]
): Promise<Map<string, string>> {
  const messages = await mapPool<QTubeSuperLike, string | null>(
    likes,
    4,
    (like) =>
      like.message !== undefined
        ? Promise.resolve(like.message)
        : loadQTubeSuperLikeMessage(like.name, like.identifier).catch(
            () => null
          )
  );
  const out = new Map<string, string>();
  likes.forEach((like, index) => {
    const message = messages[index];
    if (message !== null) out.set(bodyKey(like), message);
  });
  return out;
}

interface ItemContext {
  myName: string | null;
  owner: string | null;
  texts: Map<string, string>;
  /** Tips that check out or are being checked, by comment identifier. */
  commentTips: Map<string, CommentTip>;
  /** Who the thread's tips go to: the subject's publisher. */
  tipPublisher: string | null;
  /** The thread's subject: where a comment from another app opens there. */
  subject: string;
  /** The comments your own tips from here came with (ownTipKey). */
  ownTipKeys: Set<string>;
  olderTexts: Map<string, string>;
  olderTextsLoaded: boolean;
  olderKeys: Map<string, string>;
  foreignAnswers: Map<string, Tqc1Node[]>;
  superLikeTexts: Map<string, string>;
  superLikeKeys: Map<string, string>;
  olderToSuperLikes: Map<string, OlderComment[]>;
  /** New words of your Q-Tube comments and SuperLike messages edited here. */
  edited: Map<string, string>;
  onWordsEdited: (key: string, text: string) => void;
  onReply: (target: ReplyTarget) => void;
  onEdit: (node: Tqc1Node, text: string) => Promise<void>;
  onDelete: (node: Tqc1Node) => void;
  /** Opens a mentioned person's profile; null where there's nowhere to go. */
  onProfile: ((name: string) => void) | null;
}

/** Comments of both kinds in one list, oldest first. */
function renderComments(
  own: Tqc1Node[],
  older: OlderComment[],
  depth: number,
  ctx: ItemContext
): ReactNode[] {
  const entries = [
    ...own.map((node) => ({
      created: node.created,
      element: (
        <CommentItem key={bodyKey(node)} node={node} depth={depth} ctx={ctx} />
      ),
    })),
    ...older.map((comment) => ({
      created: comment.created,
      element: (
        <OlderItem
          key={bodyKey(comment)}
          comment={comment}
          depth={depth}
          ctx={ctx}
        />
      ),
    })),
  ];
  return entries
    .sort((a, b) => a.created - b.created)
    .map((entry) => entry.element);
}

const indentSx = (depth: number) =>
  depth > 0 && depth <= MAX_INDENT
    ? { ml: 1.5, pl: 1.5, borderLeft: 1, borderColor: 'divider' }
    : undefined;

function CommentHeader({
  name,
  created,
  note,
  app,
  ctx,
  badge,
}: {
  name: string;
  /** Null when unknown: no time is shown. */
  created: number | null;
  note?: string;
  /** The app a comment was written in, when it isn't Torq. */
  app?: string;
  /** Where its label opens it, in that app. */
  ctx?: Pick<ItemContext, 'subject' | 'tipPublisher'>;
  /** Shown after the time, such as a SuperLike's amount. */
  badge?: ReactNode;
}) {
  return (
    <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'baseline' }}>
      <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }} noWrap>
        {name}
      </Typography>
      <Typography sx={{ color: 'text.secondary', fontSize: '0.8rem' }}>
        {created === null ? null : timeAgo(created)}
        {note}
      </Typography>
      {app ? (
        <WrittenInLabel
          app={app}
          link={ctx ? writtenInLink(app, ctx.subject, ctx.tipPublisher) : null}
          onOpen={(_event, link) => void openContentLink(link)}
        />
      ) : null}
      {badge}
    </Box>
  );
}

function CommentText({ big, children }: { big: boolean; children: ReactNode }) {
  return (
    <Typography
      component="div"
      sx={{
        fontSize: big ? '1.15rem' : '0.95rem',
        lineHeight: 1.45,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </Typography>
  );
}

/**
 * A comment's text: links live, and each person it mentions as `@Name`,
 * which opens their profile. The text as published keeps `@{Name}`.
 */
function CommentBody({
  text,
  onProfile,
}: {
  text: string;
  onProfile: ((name: string) => void) | null;
}) {
  return (
    <>
      {commentPieces(text).map((piece, index) =>
        'mention' in piece ? (
          <Box
            key={index}
            component={onProfile ? 'button' : 'span'}
            type={onProfile ? 'button' : undefined}
            data-testid="tqc1-mention"
            onClick={
              onProfile
                ? (event: React.MouseEvent) => {
                    event.stopPropagation();
                    onProfile(piece.mention);
                  }
                : undefined
            }
            sx={{
              background: 'none',
              border: 0,
              color: 'primary.main',
              cursor: onProfile ? 'pointer' : 'text',
              display: 'inline',
              font: 'inherit',
              fontWeight: 650,
              p: 0,
              '&:hover': onProfile ? { textDecoration: 'underline' } : {},
              '&:focus-visible': {
                borderRadius: '3px',
                outline: '2px solid',
                outlineColor: 'primary.main',
              },
            }}
          >
            {`@${piece.mention}`}
          </Box>
        ) : (
          <LinkedText key={index} text={piece.text} />
        )
      )}
    </>
  );
}

function ActionLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        color: 'text.secondary',
        fontSize: '0.8rem',
        fontWeight: 600,
        '&:hover': { color: 'primary.main' },
      }}
    >
      {children}
    </ButtonBase>
  );
}

function CommentItem({
  node,
  depth,
  pinned,
  ctx,
}: {
  node: Tqc1Node;
  depth: number;
  pinned?: boolean;
  ctx: ItemContext;
}) {
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  if (node.deleted && !node.replies.length) return null;
  const fullText = ctx.texts.get(bodyKey(node));
  const text = fullText ?? node.text ?? '';
  const cut = fullText === undefined && node.needsBody;
  const mine = isMine(ctx.myName, node.name);
  const tip = node.deleted ? undefined : ctx.commentTips.get(node.identifier);
  // Your own tip from here shows at once, until its check says ok.
  const ownTip =
    !node.deleted &&
    node.tip &&
    tip?.state !== 'ok' &&
    ctx.ownTipKeys.has(ownTipKey(node.name, node.C))
      ? node.tip
      : null;
  const folded = node.hiddenByOwner && !showHidden;
  // A tip shows once the owner's fold is opened: their choice stands.
  const shownTip: { amount: number; state: TipBadgeState } | undefined = folded
    ? undefined
    : ownTip
      ? { amount: Number(ownTip.amountText), state: 'own' }
      : tip;
  const tinted = shownTip?.state === 'ok' || shownTip?.state === 'own';
  let content: ReactNode;
  if (node.deleted) {
    content = (
      <Typography sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
        Deleted
      </Typography>
    );
  } else if (folded) {
    content = (
      <Typography sx={{ color: 'text.secondary', fontSize: '0.9rem' }}>
        Hidden by {ctx.owner || 'the publisher'}
        {tip?.state === 'ok'
          ? ` · ${formatTipQort(tip.amount)} QORT tip`
          : ''}.{' '}
        <ButtonBase
          onClick={() => setShowHidden(true)}
          sx={{ color: 'primary.main', fontSize: 'inherit' }}
        >
          Show
        </ButtonBase>
      </Typography>
    );
  } else if (editing) {
    content = (
      <Box sx={{ display: 'grid', gap: 1 }}>
        <TextField
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          multiline
          minRows={2}
          maxRows={8}
          autoFocus
          size="small"
          inputProps={{ 'aria-label': 'Edit comment' }}
        />
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
          <Button size="small" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            disabled={!draft.trim() || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await ctx.onEdit(node, draft);
                setEditing(false);
              } catch {
                // The error shows under the comment box.
              } finally {
                setSaving(false);
              }
            }}
          >
            Save
          </Button>
        </Box>
      </Box>
    );
  } else {
    content = (
      <CommentText big={node.onChain && !node.hasMedia}>
        <CommentBody text={text} onProfile={ctx.onProfile} />
        {cut ? '…' : null}
      </CommentText>
    );
  }
  return (
    <Box
      data-testid="tqc1-comment"
      // Focus can move here once a comment that waited is published.
      data-comment-c={node.C}
      tabIndex={-1}
      sx={{ ...indentSx(depth), '&:focus': { outline: 'none' } }}
    >
      <Box
        data-tipped={tinted ? 'true' : undefined}
        sx={(theme) => ({
          display: 'flex',
          gap: 1.25,
          py: 1,
          ...(tinted
            ? {
                backgroundColor: alpha(
                  theme.palette.primary.main,
                  TIP_TINT_ALPHA
                ),
                borderRadius: 2,
                my: 0.5,
                px: 1.25,
              }
            : {}),
        })}
      >
        <QortalAvatar
          name={node.name}
          lazy
          sx={{ width: 32, height: 32, flexShrink: 0 }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <CommentHeader
            name={node.name}
            created={node.created}
            note={`${node.updated && !node.deleted ? ' · edited' : ''}${pinned ? ' · pinned' : ''}`}
            app={otherAppOf(node)}
            ctx={ctx}
            badge={
              shownTip ? (
                <TipBadge
                  amount={shownTip.amount}
                  state={shownTip.state}
                  publisher={ctx.tipPublisher}
                />
              ) : undefined
            }
          />
          {content}
          {node.deleted || editing ? null : (
            <Box sx={{ display: 'flex', gap: 1.5, mt: 0.25 }}>
              {ctx.myName ? (
                <ActionLink onClick={() => ctx.onReply({ kind: 'tqc1', node })}>
                  Reply
                </ActionLink>
              ) : null}
              {mine ? (
                <>
                  <ActionLink
                    onClick={() => {
                      setDraft(text);
                      setEditing(true);
                    }}
                  >
                    Edit
                  </ActionLink>
                  <ActionLink onClick={() => ctx.onDelete(node)}>
                    Delete
                  </ActionLink>
                </>
              ) : null}
            </Box>
          )}
        </Box>
      </Box>
      {pinned ? null : renderComments(node.replies, [], depth + 1, ctx)}
    </Box>
  );
}

/**
 * Your own tip whose record or comment didn't go out: a dashed row at the
 * top of the comments, to the payer only, with what is left to publish.
 * Its button stays while it runs, so focus isn't lost.
 */
function OwnTipRow({
  tip,
  busy,
  onRetry,
}: {
  tip: OwnSubwireTip;
  busy: boolean;
  onRetry: () => void;
}) {
  const words =
    tip.tipComment && !tip.tipComment.published ? tip.tipComment.text : null;
  // Others see a tip once its record or its comment is out.
  const unseen = !tip.recordPublished && !tip.tipComment?.published;
  return (
    <Box
      data-testid="subwire-own-tip"
      sx={(theme) => ({
        backgroundColor: alpha(theme.palette.primary.main, TIP_TINT_ALPHA),
        border: '1.5px dashed',
        borderColor: alpha(theme.palette.primary.main, 0.55),
        borderRadius: 2,
        display: 'flex',
        gap: 1.25,
        mb: 1,
        px: 1.25,
        py: 1,
      })}
    >
      <QortalAvatar
        name={tip.name}
        lazy
        sx={{ width: 32, height: 32, flexShrink: 0 }}
      />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <CommentHeader
          name={tip.name}
          created={tip.since}
          note={unseen ? ' · Not shown to others yet' : undefined}
          badge={<TipBadge amount={tip.amount} state="own" />}
        />
        {words ? (
          <CommentText big={false}>
            <CommentBody text={words} onProfile={null} />
          </CommentText>
        ) : null}
        <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.25 }}>
          {words
            ? "Your tip was sent. Your comment isn't published yet."
            : "Your tip was sent, but it isn't shown on the article yet."}
        </Typography>
        <Button
          size="small"
          variant="outlined"
          aria-disabled={busy || undefined}
          onClick={busy ? undefined : onRetry}
          startIcon={
            busy ? <CircularProgress size={14} color="inherit" /> : undefined
          }
          sx={{ mt: 0.75 }}
        >
          {words ? 'Publish' : 'Try again'}
        </Button>
      </Box>
    </Box>
  );
}

/** A comment its app wrote before the standard: read here, answered in tqc1. */
function OlderItem({
  comment,
  depth,
  ctx,
}: {
  comment: OlderComment;
  depth: number;
  ctx: ItemContext;
}) {
  const [editing, setEditing] = useState(false);
  const key = bodyKey(comment);
  const edited = ctx.edited.get(key);
  const text = edited ?? ctx.olderTexts.get(key);
  const answers = ctx.foreignAnswers.get(ctx.olderKeys.get(key) ?? '') ?? [];
  const mine = isMine(ctx.myName, comment.name);
  return (
    <Box data-testid="older-comment" sx={indentSx(depth)}>
      <Box sx={{ display: 'flex', gap: 1.25, py: 1 }}>
        <QortalAvatar
          name={comment.name}
          lazy
          sx={{ width: 32, height: 32, flexShrink: 0 }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <CommentHeader
            name={comment.name}
            created={comment.created}
            note={comment.updated || edited !== undefined ? ' · edited' : ''}
            app={comment.app}
            ctx={ctx}
          />
          {editing ? (
            // Q-Tube can't delete these, but it reads new words.
            <StandardReplyEditor
              name={comment.name}
              identifier={comment.identifier}
              onDone={(saved) => {
                setEditing(false);
                if (saved) ctx.onWordsEdited(key, saved.text);
              }}
            />
          ) : text !== undefined ? (
            <CommentText big={false}>
              <CommentBody text={text} onProfile={ctx.onProfile} />
            </CommentText>
          ) : (
            <Typography sx={{ color: 'text.secondary', fontSize: '0.9rem' }}>
              {ctx.olderTextsLoaded
                ? "This comment couldn't be loaded."
                : 'Loading…'}
            </Typography>
          )}
          {ctx.myName && !editing ? (
            <Box sx={{ display: 'flex', gap: 1.5, mt: 0.25 }}>
              <ActionLink
                onClick={() => ctx.onReply({ kind: 'older', comment })}
              >
                Reply
              </ActionLink>
              {mine && text !== undefined ? (
                <ActionLink onClick={() => setEditing(true)}>Edit</ActionLink>
              ) : null}
            </Box>
          ) : null}
        </Box>
      </Box>
      {renderComments(answers, comment.replies, depth + 1, ctx)}
    </Box>
  );
}

/**
 * A SuperLike on a Q-Tube video, above the comments as in Q-Tube: who sent
 * it, how much, their message, and the answers to it from both formats.
 */
function SuperLikeItem({
  like,
  ctx,
}: {
  like: QTubeSuperLike;
  ctx: ItemContext;
}) {
  const [editing, setEditing] = useState(false);
  const key = bodyKey(like);
  const message = ctx.edited.get(key) ?? ctx.superLikeTexts.get(key);
  const mine = isMine(ctx.myName, like.name);
  const answers =
    ctx.foreignAnswers.get(ctx.superLikeKeys.get(key) ?? '') ?? [];
  const olderAnswers = ctx.olderToSuperLikes.get(key) ?? [];
  const amount = `${formatQort(like.amount)} QORT`;
  return (
    <Box
      data-testid="qtube-superlike-comment"
      sx={(theme) => ({
        backgroundColor: alpha(
          SUPER_LIKE_TEXT.dark,
          theme.palette.mode === 'dark' ? 0.1 : 0.14
        ),
        borderRadius: 2,
        mb: 1,
        px: 1.25,
      })}
    >
      <Box sx={{ display: 'flex', gap: 1.25, py: 1 }}>
        <QortalAvatar
          name={like.name}
          lazy
          sx={{ width: 32, height: 32, flexShrink: 0 }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <CommentHeader
            name={like.name}
            created={like.created ?? null}
            badge={
              <Typography
                component="span"
                aria-label={`SuperLike of ${amount}`}
                sx={(theme) => ({
                  alignItems: 'center',
                  alignSelf: 'center',
                  color: SUPER_LIKE_TEXT[theme.palette.mode],
                  display: 'inline-flex',
                  flexShrink: 0,
                  fontSize: 12,
                  fontWeight: 800,
                  gap: 0.4,
                  whiteSpace: 'nowrap',
                })}
              >
                <AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />
                {amount}
              </Typography>
            }
          />
          {editing ? (
            // Only the message changes: the payment it names stays.
            <StandardReplyEditor
              name={like.name}
              identifier={like.identifier}
              superLike
              onDone={(saved) => {
                setEditing(false);
                if (saved) ctx.onWordsEdited(key, saved.text);
              }}
            />
          ) : message ? (
            <CommentText big={false}>
              <CommentBody text={message} onProfile={ctx.onProfile} />
            </CommentText>
          ) : message === undefined ? (
            <Typography sx={{ color: 'text.secondary', fontSize: '0.9rem' }}>
              {ctx.olderTextsLoaded
                ? "This message couldn't be loaded."
                : 'Loading…'}
            </Typography>
          ) : null}
          {ctx.myName && !editing ? (
            <Box sx={{ display: 'flex', gap: 1.5, mt: 0.25 }}>
              <ActionLink
                onClick={() => ctx.onReply({ kind: 'superlike', like })}
              >
                Reply
              </ActionLink>
              {mine && message !== undefined ? (
                <ActionLink onClick={() => setEditing(true)}>Edit</ActionLink>
              ) : null}
            </Box>
          ) : null}
        </Box>
      </Box>
      {renderComments(answers, olderAnswers, 1, ctx)}
    </Box>
  );
}

/** The thread of one item, with a box to comment. A sheet on phones, a dialog elsewhere. */
export default function Tqc1CommentsPanel({
  target,
  onClose,
  inModal = false,
}: {
  target: Tqc1CommentsTarget;
  onClose: () => void;
  /** Opened from a dialog: a phone's sheet goes above it, not under. */
  inModal?: boolean;
}) {
  const { auth } = useGlobal();
  const myName = auth?.name || null;
  const navigate = useNavigateIfRouted();
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [thread, setThread] = useState<ThreadState | null>(null);
  const [older, setOlder] = useState<OlderState>(NO_OLDER);
  const [superLikes, setSuperLikes] = useState<SuperLikeState>(NO_SUPER_LIKES);
  const [superLikeTexts, setSuperLikeTexts] = useState<Map<string, string>>(
    new Map()
  );
  const [texts, setTexts] = useState<Map<string, string>>(new Map());
  // Bodies as read (null: read, not a tqc1 body), for the tips they carry.
  const bodiesRef = useRef<Map<string, Tqc1Body | null>>(new Map());
  const [commentTips, setCommentTips] =
    useState<Map<string, CommentTip>>(NO_TIPS);
  const [olderTexts, setOlderTexts] = useState<Map<string, string>>(new Map());
  const [olderTextsLoaded, setOlderTextsLoaded] = useState(false);
  // Kept over reloads: the node may still serve the words from before.
  const [edited, setEdited] = useState<Map<string, string>>(new Map());
  const [loadError, setLoadError] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Tqc1Node | null>(null);
  const [tip, setTip] = useState(false);
  const wasOnChain = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const owner = target.subjectPublisher ?? null;
  const tipPublisher = owner ?? subjectPublisher(target.subject);
  const hash = useSubwireHash();
  const hashRef = useRef(hash);
  hashRef.current = hash;
  /** The last thread loaded, for the tip checks that follow it. */
  const tipThread = useRef<{ S: string; nodes: Tqc1Node[] } | null>(null);
  const tipRun = useRef(0);
  const olderApp = target.older?.app;
  const olderId = target.older?.metadataIdentifier;
  const olderChannel = target.older?.channel;
  const myAddress = auth?.address || null;
  // A SubWire article whose author can be tipped, with words, from here.
  // Its thread must be this one, or the tip's words would land elsewhere.
  const tipTarget =
    target.tip &&
    tqc1Subjects.qdn('DOCUMENT', target.tip.author, target.tip.article) ===
      target.subject
      ? target.tip
      : null;
  const tipArticle = tipTarget?.article ?? null;
  const tipAuthor = tipTarget?.author ?? null;
  const ownTips = useOwnSubwireTips(tipArticle);
  const [authorAddress, setAuthorAddress] = useState<{
    author: string;
    address: string | null;
  } | null>(null);
  const tipAddress =
    authorAddress && authorAddress.author === tipAuthor
      ? authorAddress.address
      : null;
  const [tipSheetOpen, setTipSheetOpen] = useState(false);
  const [tipSending, setTipSending] = useState(false);
  const [tipSheetError, setTipSheetError] = useState<string | null>(null);
  /** What the last retry or Finish came to, under the composer. */
  const [tipNotice, setTipNotice] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  /** The tip whose retry runs (its key), or FINISH. */
  const [retrying, setRetrying] = useState<string | null>(null);
  const [focusC, setFocusC] = useState<string | null>(null);
  const [owed, setOwed] = useState<OwedTqc1SubjectRecord | null>(null);
  /** Whether the thread has its subject record, as of its last search. */
  const [hasSubjectRecord, setHasSubjectRecord] = useState<boolean | null>(
    null
  );
  const contentRef = useRef<HTMLDivElement | null>(null);

  /** Checks the tips a thread's comments carry, against the chain. */
  const checkTips = useCallback(async () => {
    const loaded = tipThread.current;
    const run = (tipRun.current += 1);
    if (!loaded || !loaded.nodes.some((node) => node.tip && !node.deleted)) {
      setCommentTips(NO_TIPS);
      return;
    }
    try {
      const tips = await checkCommentTips({
        S: loaded.S,
        publisher: tipPublisher,
        nodes: loaded.nodes,
        bodyOf: (node) => bodiesRef.current.get(bodyKey(node)),
        hash: hashRef.current,
      });
      if (run === tipRun.current) setCommentTips(tips);
    } catch {
      // The comments show without their tips.
    }
  }, [tipPublisher]);

  const load = useCallback(
    async (fresh: boolean) => {
      try {
        let olderState = NO_OLDER;
        let likeState = NO_SUPER_LIKES;
        if (olderApp && olderId) {
          const source: OlderCommentsSource = {
            app: olderApp,
            metadataIdentifier: olderId,
          };
          const [olderThread, likes] = await Promise.all([
            // Missing older comments leave the rest to show.
            loadOlderComments(source, { fresh }).catch(() => NO_OLDER_THREAD),
            olderChannel
              ? loadSuperLikes(olderChannel, olderId, myName || '')
              : Promise.resolve([]),
          ]);
          const keyOf = async (item: {
            service: string;
            name: string;
            identifier: string;
          }) =>
            [
              bodyKey(item),
              await foreignParentKey(item.service, item.name, item.identifier),
            ] as const;
          const flat = flattenOlderThread(olderThread);
          const [keys, likeKeys] = await Promise.all([
            Promise.all(flat.map(keyOf)).then((pairs) => new Map(pairs)),
            Promise.all(
              likes.map((like) =>
                keyOf({ ...like, service: SUPER_LIKE_SERVICE })
              )
            ).then((pairs) => new Map(pairs)),
          ]);
          // Older answers go under their SuperLike; with none shown, at the top.
          const likeByTail = new Map<string, string>();
          for (const like of likes) {
            const tail = superLikeTail(like.identifier);
            if (!likeByTail.has(tail)) likeByTail.set(tail, bodyKey(like));
          }
          const toSuperLikes = new Map<string, OlderComment[]>();
          const loose: OlderComment[] = [];
          for (const [tail, answers] of olderThread.toSuperLikes) {
            const likeKey = likeByTail.get(tail);
            if (likeKey) toSuperLikes.set(likeKey, answers);
            else loose.push(...answers);
          }
          olderState = {
            comments: [...olderThread.comments, ...loose],
            keys,
            count: flat.length,
            toSuperLikes,
          };
          likeState = { likes, keys: likeKeys };
        }
        const foreignParents = new Set([
          ...olderState.keys.values(),
          ...likeState.keys.values(),
        ]);
        const { S, rows, tree } = await loadTqc1Thread(target.subject, {
          owner,
          fresh,
          foreignParents: foreignParents.size ? foreignParents : null,
        });
        // What this device still owes the thread, settled from the rows
        // just read: no request of its own.
        void listsSubjectRecord(S, rows)
          .then(setHasSubjectRecord)
          .catch(() => setHasSubjectRecord(null));
        void settleOwedTqc1SubjectRecord(S, rows)
          .then(() => setOwed(owedTqc1SubjectRecord(S)))
          .catch(() => undefined);
        if (tipArticle && tipAuthor) {
          void settleOwnSubwireTips(tipArticle, tipAuthor, rows).catch(
            () => undefined
          );
        }
        setOlder(olderState);
        setSuperLikes(likeState);
        setThread({
          S,
          comments: tree.comments,
          foreignAnswers: tree.foreignAnswers,
          count: tree.count,
          pinned: tree.pinned,
          locked: tree.locked,
        });
        setLoadError(false);
        const answers = [...tree.foreignAnswers.values()].flat();
        const [bodies, before, messages] = await Promise.all([
          fetchMissingBodies(
            flattenTqc1({ comments: [...tree.comments, ...answers] })
          ),
          fetchOlderTexts([
            ...flattenOlder(olderState.comments),
            ...flattenOlder([...olderState.toSuperLikes.values()].flat()),
          ]),
          fetchSuperLikeMessages(likeState.likes),
        ]);
        if (bodies.size) {
          const known = new Map(bodiesRef.current);
          for (const [key, body] of bodies) known.set(key, body);
          bodiesRef.current = known;
          setTexts((previous) => {
            const next = new Map(previous);
            for (const [key, body] of bodies) {
              if (body) next.set(key, body.text);
            }
            return next;
          });
        }
        tipThread.current = {
          S,
          nodes: flattenTqc1({ comments: [...tree.comments, ...answers] }),
        };
        void checkTips();
        setOlderTexts(before);
        setSuperLikeTexts(messages);
        setOlderTextsLoaded(true);
      } catch {
        setLoadError(true);
      }
    },
    [
      target.subject,
      owner,
      olderApp,
      olderId,
      olderChannel,
      myName,
      checkTips,
      tipArticle,
      tipAuthor,
    ]
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  // A tip still being checked (its payment not in a block, or its body or
  // payment not found yet) is checked again a minute later, for as long as
  // its 30 minutes last. Closing the panel stops it.
  useEffect(() => {
    const now = Date.now();
    const waiting = [...commentTips.values()].some(
      (tip) =>
        tip.state === 'checking' &&
        now - tip.created < MISSING_PAYMENT_GIVE_UP_MS
    );
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => {
      const loaded = tipThread.current;
      if (!loaded) return;
      const missing = loaded.nodes.filter(
        (node) =>
          node.tip &&
          !node.deleted &&
          bodiesRef.current.get(bodyKey(node)) === undefined
      );
      void fetchMissingBodies(missing)
        .then((bodies) => {
          if (!bodies.size) return;
          const known = new Map(bodiesRef.current);
          for (const [key, body] of bodies) known.set(key, body);
          bodiesRef.current = known;
          setTexts((previous) => {
            const next = new Map(previous);
            for (const [key, body] of bodies) {
              if (body) next.set(key, body.text);
            }
            return next;
          });
        })
        .catch(() => undefined)
        .then(() => checkTips());
    }, TIP_RECHECK_MS);
    return () => window.clearTimeout(timer);
  }, [commentTips, checkTips]);

  // The author's address: without one there is no one to tip.
  useEffect(() => {
    if (!tipAuthor) return undefined;
    let alive = true;
    void ownerAddress(tipAuthor).then((address) => {
      if (alive) setAuthorAddress({ author: tipAuthor, address });
    });
    return () => {
      alive = false;
    };
  }, [tipAuthor]);

  // Focus moves to a comment that waited, once it shows.
  useEffect(() => {
    if (!focusC) return undefined;
    const element = contentRef.current?.querySelector<HTMLElement>(
      `[data-comment-c="${focusC}"]`
    );
    if (element) {
      element.focus();
      setFocusC(null);
      return undefined;
    }
    const timer = window.setTimeout(() => setFocusC(null), FOCUS_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [focusC, thread]);

  useEffect(() => {
    let S: string | null = null;
    void threadKey(target.subject).then((key) => {
      S = key;
    });
    return onTqc1ThreadChange((changed) => {
      if (changed === S) void load(false);
    });
  }, [target.subject, load]);

  // An answer to an older comment or a SuperLike names it in the body
  // (section 14), so it fits less text.
  const foreignParent: Tqc1Body['parent'] =
    replyTo?.kind === 'older'
      ? {
          service: replyTo.comment.service,
          name: replyTo.comment.name,
          identifier: replyTo.comment.identifier,
        }
      : replyTo?.kind === 'superlike'
        ? {
            service: SUPER_LIKE_SERVICE,
            name: replyTo.like.name,
            identifier: replyTo.like.identifier,
          }
        : undefined;
  const onChain =
    text.trim() === '' ||
    bodyGoesOnChain(buildBody({ text, parent: foreignParent }));
  useEffect(() => {
    if (wasOnChain.current && !onChain) {
      try {
        if (!localStorage.getItem(CHAIN_TIP_KEY)) {
          localStorage.setItem(CHAIN_TIP_KEY, '1');
          setTip(true);
        }
      } catch {
        // No storage: no tip.
      }
    }
    wasOnChain.current = onChain;
  }, [onChain]);

  const submit = async () => {
    if (!myName || !text.trim() || busy) return;
    setBusy(true);
    setSendError(null);
    let parent: Tqc1Parent | null = null;
    if (replyTo?.kind === 'tqc1') {
      parent = { kind: 'comment', C: replyTo.node.C, name: replyTo.node.name };
    } else if (foreignParent) {
      parent = { kind: 'foreign', ...foreignParent };
    }
    try {
      const published = await publishTqc1Comment({
        subject: target.subject,
        myName,
        text,
        parent,
        subjectPublisher: owner,
        tags: hashtagsOf(text),
      });
      setText('');
      setReplyTo(null);
      setTip(false);
      // Out without its thread's subject record: Finish offers it.
      setOwed(owedTqc1SubjectRecord(published.S));
    } catch (error) {
      if (!isHubDecline(error)) {
        setSendError(
          hubErrorText(error) || 'The comment could not be posted. Try again.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  // The payer's own tips: rows for what didn't go out, and Finish for a
  // subject record left over.
  const payerTips = myAddress
    ? ownTips.filter((own) => own.sender === myAddress)
    : NO_OWN_TIPS;
  const rowTips = payerTips.filter(
    (own) =>
      (own.status === 'unrecorded' || retrying === own.key) &&
      !onlySubjectWaits(own) &&
      (!own.recordPublished || own.tipComment?.published === false)
  );
  const subjectTips = payerTips.filter(
    (own) => own.status === 'unrecorded' && onlySubjectWaits(own)
  );
  const owesHere =
    !!owed && !!myName && owed.name.toLowerCase() === myName.toLowerCase();
  const showFinish = subjectTips.length > 0 || owesHere || retrying === FINISH;
  const ownTipKeys = useMemo(
    () =>
      new Set(
        ownTips.flatMap((own) =>
          own.tipComment ? [ownTipKey(own.name, own.tipComment.C)] : []
        )
      ),
    [ownTips]
  );
  const canTip =
    !!tipTarget &&
    !!myName &&
    !!myAddress &&
    !!hash &&
    !!thread &&
    !thread.locked &&
    !replyTo &&
    !!tipAddress &&
    tipAddress !== myAddress &&
    tipTarget.author.toLowerCase() !== myName.toLowerCase();

  /** Pays the author, then publishes the tip's record and its words. */
  const sendTip = async (amount: number, words: string) => {
    if (!tipTarget || !myName || !myAddress || !hash || tipSending) return;
    setTipSending(true);
    setTipSheetError(null);
    setTipNotice(null);
    let paid = false;
    try {
      await sendSubwireTip({
        name: myName,
        sender: myAddress,
        article: tipTarget.article,
        author: tipTarget.author,
        amount,
        text: words,
        hash,
        onPaid: () => {
          paid = true;
          // The words are the tip's now: the composer starts again.
          setText('');
          setTip(false);
          setTipSheetOpen(false);
          setTipSending(false);
        },
      });
    } catch (error) {
      if (!paid) {
        if (!isHubDecline(error)) {
          setTipSheetError(hubErrorText(error) || 'The tip was not sent.');
        }
      } else {
        const notice = tipFailureNotice(error);
        if (notice) setTipNotice({ text: notice, error: true });
      }
    } finally {
      if (!paid) setTipSending(false);
    }
  };

  /** Publishes what one of your tips still lacks. Never pays again. */
  const retryTip = async (own: OwnSubwireTip) => {
    if (retrying || !hash) return;
    setRetrying(own.key);
    setTipNotice(null);
    try {
      await retrySubwireTips([own], 'publish', hash);
    } catch (error) {
      const notice = tipFailureNotice(error);
      if (notice) setTipNotice({ text: notice, error: true });
    } finally {
      setRetrying(null);
      // The comment went out, whatever failed with it: focus goes there.
      const latest = getOwnSubwireTips(own.article).find(
        (item) => item.key === own.key
      );
      if (own.tipComment && !own.tipComment.published) {
        if (latest?.tipComment?.published) setFocusC(own.tipComment.C);
      }
    }
  };

  /** Sends the thread's subject record your comment went without. */
  const finish = async () => {
    if (retrying || !thread || !myName) return;
    setRetrying(FINISH);
    setTipNotice(null);
    const C = subjectTips[0]?.tipComment?.C ?? (owesHere ? owed?.C : null);
    let tipsDone = false;
    try {
      if (subjectTips.length && hash) {
        await retrySubwireTips(subjectTips, 'subject', hash);
      }
      tipsDone = true;
      if (owesHere) await publishOwedTqc1SubjectRecord(thread.S, myName);
      setTipNotice({ text: 'Your comment is fully published.', error: false });
      if (C) setFocusC(C);
    } catch (error) {
      if (!tipsDone) {
        setTipNotice({ text: subwireTipErrorMessage(error), error: true });
      } else if (!isHubDecline(error)) {
        setTipNotice({
          text:
            hubErrorText(error) ||
            "Your comment is published, but other apps can't tell yet what it is on. Try again later.",
          error: true,
        });
      }
    } finally {
      setRetrying(null);
      setOwed(owedTqc1SubjectRecord(thread.S));
    }
  };

  const ctx: ItemContext = useMemo(
    () => ({
      myName,
      owner,
      texts,
      commentTips,
      tipPublisher,
      subject: target.subject,
      ownTipKeys,
      olderTexts,
      olderTextsLoaded,
      olderKeys: older.keys,
      foreignAnswers: thread?.foreignAnswers ?? new Map(),
      superLikeTexts,
      superLikeKeys: superLikes.keys,
      olderToSuperLikes: older.toSuperLikes,
      edited,
      onWordsEdited: (key, newText) =>
        setEdited((previous) => new Map(previous).set(key, newText)),
      onReply: (reply) => {
        setReplyTo(reply);
        inputRef.current?.focus();
      },
      onEdit: async (node, newText) => {
        if (!myName) return;
        try {
          // Only the words change: its app label, pictures and who it
          // answers stay as written.
          await editTqc1CommentText({
            myName,
            identifier: node.identifier,
            text: newText,
            tags: hashtagsOf(newText),
          });
          bodiesRef.current.delete(bodyKey(node));
          setTexts((previous) => {
            const next = new Map(previous);
            next.delete(bodyKey(node));
            return next;
          });
        } catch (error) {
          if (!isHubDecline(error)) {
            setSendError(hubErrorText(error) || 'The edit was not saved.');
          }
          throw error;
        }
      },
      onDelete: (node) => setConfirmDelete(node),
      onProfile: navigate
        ? (name) => {
            onClose();
            navigate(`/user/${encodeURIComponent(name)}`);
          }
        : null,
    }),
    [
      navigate,
      onClose,
      myName,
      owner,
      texts,
      commentTips,
      tipPublisher,
      target.subject,
      ownTipKeys,
      olderTexts,
      olderTextsLoaded,
      older.keys,
      older.toSuperLikes,
      superLikeTexts,
      superLikes.keys,
      thread?.foreignAnswers,
      edited,
    ]
  );

  const total = (thread?.count ?? 0) + older.count;
  const deletingTip = confirmDelete
    ? commentTips.get(confirmDelete.identifier)
    : undefined;
  const deleteMessage = `It is removed from the thread in every app. Answers to it stay.${
    deletingTip
      ? deletingTip.hasRecord
        ? " Your tip stays on the article. The comment can't be brought back."
        : ' Your tip will no longer show with this comment.'
      : ''
  }`;
  const pinnedIds = new Set(thread?.pinned || []);
  const pinnedNodes = thread
    ? flattenTqc1(thread).filter(
        (node) => pinnedIds.has(node.C) && !node.deleted
      )
    : [];
  const replyName =
    replyTo?.kind === 'tqc1'
      ? replyTo.node.name
      : replyTo?.kind === 'older'
        ? replyTo.comment.name
        : replyTo?.kind === 'superlike'
          ? `${replyTo.like.name}’s SuperLike`
          : null;

  const header = (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 1.25,
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography sx={{ fontWeight: 750, fontSize: '1.05rem' }}>
          Comments{thread ? ` · ${total}` : ''}
        </Typography>
        {target.title ? (
          <Typography noWrap sx={{ color: 'text.secondary', fontSize: 13 }}>
            {target.title}
          </Typography>
        ) : null}
      </Box>
      <IconButton
        aria-label="Close comments"
        onClick={onClose}
        data-close-x="plain"
      >
        <CloseIcon />
      </IconButton>
    </Box>
  );

  let list: ReactNode;
  if (loadError && !thread) {
    list = (
      <Box sx={{ p: 3, textAlign: 'center' }}>
        <Typography sx={{ mb: 1 }}>Comments could not be loaded.</Typography>
        <Button onClick={() => void load(true)}>Try again</Button>
      </Box>
    );
  } else if (!thread) {
    list = (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress size={28} />
      </Box>
    );
  } else if (
    !thread.comments.length &&
    !older.comments.length &&
    !superLikes.likes.length
  ) {
    list = (
      <Typography sx={{ p: 3, color: 'text.secondary', textAlign: 'center' }}>
        No comments yet.
        {myName && !thread.locked ? ' Be the first.' : ''}
      </Typography>
    );
  } else {
    list = (
      <Box sx={{ px: 2, py: 1 }}>
        {superLikes.likes.map((like) => (
          <SuperLikeItem key={bodyKey(like)} like={like} ctx={ctx} />
        ))}
        {pinnedNodes.map((node) => (
          <CommentItem
            key={`pinned-${bodyKey(node)}`}
            node={node}
            depth={0}
            pinned
            ctx={ctx}
          />
        ))}
        {renderComments(thread.comments, older.comments, 0, ctx)}
      </Box>
    );
  }

  const composer = thread?.locked ? (
    <Typography sx={{ p: 2, color: 'text.secondary', textAlign: 'center' }}>
      Comments are closed.
    </Typography>
  ) : !myName ? (
    <Typography sx={{ p: 2, color: 'text.secondary', textAlign: 'center' }}>
      Sign in to Qortal to comment.
    </Typography>
  ) : (
    <Box sx={{ p: 1.5, borderTop: 1, borderColor: 'divider' }}>
      {replyName ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75 }}>
          <Typography sx={{ fontSize: 13, color: 'text.secondary' }} noWrap>
            Replying to {replyName}
          </Typography>
          <ActionLink onClick={() => setReplyTo(null)}>Cancel</ActionLink>
        </Box>
      ) : null}
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
        <TextField
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            if (sendError) setSendError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder={replyName ? `Reply to ${replyName}` : 'Add a comment'}
          multiline
          minRows={1}
          maxRows={8}
          fullWidth
          inputRef={inputRef}
          inputProps={{
            'aria-label': 'Comment',
            'data-on-chain': onChain ? 'true' : 'false',
          }}
          sx={{
            '& .MuiInputBase-input': {
              fontSize: onChain ? '1.2rem' : '1rem',
              lineHeight: 1.4,
              transition: 'font-size 150ms ease',
            },
          }}
        />
        {canTip ? (
          <Button
            variant="outlined"
            startIcon={<VolunteerActivismIcon />}
            onClick={() => {
              setTipSheetError(null);
              setTipSheetOpen(true);
            }}
            sx={{ flexShrink: 0 }}
          >
            Tip
          </Button>
        ) : null}
        <Button
          variant="contained"
          disabled={!text.trim() || busy}
          onClick={() => void submit()}
          sx={{ flexShrink: 0 }}
        >
          {busy ? <CircularProgress size={18} color="inherit" /> : 'Post'}
        </Button>
      </Box>
      {tip ? (
        <Typography
          data-testid="tqc1-chain-tip"
          sx={(theme) => ({
            mt: 0.75,
            px: 1,
            py: 0.5,
            borderRadius: 1,
            fontSize: 12.5,
            color: 'text.secondary',
            backgroundColor: alpha(theme.palette.primary.main, 0.08),
          })}
        >
          Longer comments are saved to QDN instead of the chain.
        </Typography>
      ) : null}
      {sendError ? (
        <Typography sx={{ mt: 0.75, fontSize: 13, color: 'error.main' }}>
          {sendError}
        </Typography>
      ) : null}
    </Box>
  );

  const finishing = retrying === FINISH;
  const footer =
    showFinish || tipNotice ? (
      <Box sx={{ px: 2, pb: 1.25 }}>
        {showFinish ? (
          <ButtonBase
            data-testid="tqc1-finish-publishing"
            aria-disabled={finishing || undefined}
            onClick={finishing ? undefined : () => void finish()}
            sx={{
              color: 'text.secondary',
              fontSize: 13,
              fontWeight: 600,
              gap: 0.75,
              textDecoration: 'underline',
              '&:hover': { color: 'primary.main' },
            }}
          >
            Finish publishing my comment
            {finishing ? <CircularProgress size={12} color="inherit" /> : null}
          </ButtonBase>
        ) : null}
        {tipNotice ? (
          <Typography
            role="status"
            sx={{
              color: tipNotice.error ? 'error.main' : 'text.secondary',
              fontSize: 13,
              mt: showFinish ? 0.5 : 0,
            }}
          >
            {tipNotice.text}
          </Typography>
        ) : null}
      </Box>
    ) : null;

  const ownRows = rowTips.length ? (
    <Box sx={{ px: 2, pt: 1 }}>
      {rowTips.map((own) => (
        <OwnTipRow
          key={own.key}
          tip={own}
          busy={retrying === own.key}
          onRetry={() => void retryTip(own)}
        />
      ))}
    </Box>
  ) : null;

  const content = (
    <Box
      ref={contentRef}
      data-testid="tqc1-comments-panel"
      onClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        width: '100%',
      }}
    >
      {header}
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {ownRows}
        {list}
      </Box>
      {composer}
      {footer}
      {tipSheetOpen && tipTarget && myAddress ? (
        <SubwireTipSheet
          author={tipTarget.author}
          address={myAddress}
          words={text}
          hasSubjectRecord={hasSubjectRecord}
          sending={tipSending}
          error={tipSheetError}
          onCancel={() => setTipSheetOpen(false)}
          onSend={(amount, words) => void sendTip(amount, words)}
        />
      ) : null}
      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete this comment?"
        message={deleteMessage}
        confirmText="Delete"
        initialFocus="cancel"
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const node = confirmDelete;
          setConfirmDelete(null);
          if (!node || !myName) return;
          deleteTqc1Comment({
            subject: target.subject,
            myName,
            identifier: node.identifier,
            created: node.created,
          })
            .then(() => {
              // A deleted comment owes its thread no subject record.
              if (thread) setOwed(owedTqc1SubjectRecord(thread.S));
            })
            .catch((error) => {
              if (!isHubDecline(error)) {
                setSendError(hubErrorText(error) || 'It was not deleted.');
              }
            });
        }}
      />
    </Box>
  );

  if (canHover) {
    return (
      <Dialog
        open
        onClose={onClose}
        fullWidth
        maxWidth="sm"
        slotProps={{
          paper: {
            sx: { height: 'min(80vh, 760px)', display: 'flex' },
          },
        }}
      >
        {content}
      </Dialog>
    );
  }
  return (
    <Drawer
      anchor="bottom"
      open
      onClose={onClose}
      sx={inModal ? { zIndex: (theme) => theme.zIndex.modal + 1 } : undefined}
      slotProps={{
        paper: {
          sx: {
            height: '85vh',
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
          },
        },
      }}
    >
      {content}
    </Drawer>
  );
}
