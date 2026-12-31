import { type ReactNode } from 'react';
import { Box, ButtonBase, Chip, Skeleton, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { MediaEmbedCard } from '../MediaEmbedCard';
import { withQuietBoundary } from '../RenderBoundary';
import { PollScores, Scores } from './Scores';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import { ChainEmbeds } from '../chain/ChainEmbed';
import {
  AppIcon,
  LoadingBody,
  OpenButton,
  Unavailable,
  formatDate,
  openQortalLink,
} from '../qappCardParts';
import { useChainLookup } from '../../hooks/useChainLookup';
import { buildBlockLink, buildTransactionLink } from '../../utils/chainLinks';
import { loadPrimaryName, shortAddress } from '../../utils/chainTx';
import {
  PROPOSE_KINDS,
  decisionLink,
  nominationLink,
  type ExplorerTab,
  type QMintershipLink,
  type QMintershipSection,
} from '../../utils/qmintershipLinks';
import {
  isOpenNomination,
  loadAccountSummary,
  loadAddressOf,
  loadAdminPoll,
  loadBoard,
  loadComment,
  loadDecision,
  loadLegacyCard,
  loadNomination,
  type DecisionInfo,
  type DecisionKind,
  type NominationInfo,
  type NominationState,
  timeLeft,
} from '../../utils/qmintership';

const BRAND = 'Q-Mintership';
const ACCENT = '#1F9E8F';
/** Live cards look again while on screen. */
const LIVE_MS = 60_000;
const BOARD_ROWS = 5;

type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const STATE_WORDS: Record<NominationState, { label: string; tone: Tone }> = {
  waiting: { label: 'Waiting for approval', tone: 'info' },
  signing: { label: 'Collecting approvals', tone: 'warning' },
  approved: { label: 'Approved: needs to join', tone: 'success' },
  joined: { label: 'Joined MINTER', tone: 'success' },
  expired: { label: 'Expired', tone: 'neutral' },
  rejected: { label: 'Not approved', tone: 'error' },
  lapsed: { label: 'Lapsed', tone: 'neutral' },
  blocked: { label: 'Banned from MINTER', tone: 'error' },
};

const DECISION_STATUS: Record<
  DecisionInfo['status'],
  { label: string; tone: Tone }
> = {
  pending: { label: 'Waiting', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
  expired: { label: 'Expired', tone: 'neutral' },
  other: { label: 'Decided', tone: 'neutral' },
};

const TAB_KICKERS: Record<ExplorerTab, string> = {
  overview: 'Explorer',
  connections: 'Connections',
  transactions: 'Transactions',
  trades: 'Trades',
  assets: 'Q-Assets',
  mintership: 'Minter Profile',
  names: 'Names',
};

const SECTIONS: Record<QMintershipSection, { title: string; text: string }> = {
  history: {
    title: 'MINTER history',
    text: 'Every membership and Minter Admin change in MINTER since the group began.',
  },
  activity: {
    title: 'Minter Admin activity',
    text: "Each Minter Admin's participation, computed live from the chain.",
  },
  explorer: {
    title: 'Explorer',
    text: 'Look up any account, name or transaction on Qortal.',
  },
  transactions: {
    title: 'Transactions on Qortal',
    text: 'The whole chain, by type and by block.',
  },
  settings: {
    title: 'Settings',
    text: "Q-Mintership's themes, page width and Hub alerts.",
  },
};

function again<T>(value: T): number | null {
  return value === undefined ? null : LIVE_MS;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function listNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Parts

function StateChip({ label, tone }: { label: string; tone: Tone }) {
  return (
    <Chip
      data-qmp-state={label}
      label={label}
      size="small"
      sx={(theme) => {
        const color =
          tone === 'neutral'
            ? theme.palette.text.secondary
            : theme.palette[tone].main;
        return {
          bgcolor: alpha(color, theme.palette.mode === 'dark' ? 0.18 : 0.12),
          border: `1px solid ${alpha(color, 0.35)}`,
          color: tone === 'neutral' ? 'text.secondary' : color,
          flexShrink: 0,
          fontSize: 11.5,
          fontWeight: 750,
          height: 22,
        };
      }}
    />
  );
}

/** An account by its primary name, or its short address. */
function Who({
  address,
  size = 20,
  strong = true,
}: {
  address: string;
  size?: number;
  strong?: boolean;
}) {
  const lookup = useChainLookup(address, loadPrimaryName);
  if (lookup.status === 'loading') {
    return <Skeleton height={size + 2} width={110} />;
  }
  const name = lookup.status === 'ready' ? lookup.value : '';
  return (
    <Named
      name={name}
      fallback={shortAddress(address)}
      size={size}
      strong={strong}
    />
  );
}

function Named({
  name,
  fallback = '',
  size = 20,
  strong = true,
}: {
  name: string;
  fallback?: string;
  size?: number;
  strong?: boolean;
}) {
  return (
    <Box
      component="span"
      sx={{
        alignItems: 'center',
        display: 'inline-flex',
        gap: 0.75,
        minWidth: 0,
      }}
    >
      {name ? (
        <QortalAvatar
          name={name}
          // Room for the ring some avatars wear.
          sx={{
            flexShrink: 0,
            fontSize: size / 2,
            height: size,
            ml: '3px',
            width: size,
          }}
        />
      ) : null}
      <Box
        component="span"
        sx={{
          fontFamily: name ? undefined : 'monospace',
          fontWeight: strong ? 700 : 500,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {name ? <QortalDisplayName name={name} /> : fallback}
      </Box>
    </Box>
  );
}

function Facts({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        alignItems: 'center',
        color: 'text.secondary',
        display: 'flex',
        flexWrap: 'wrap',
        fontSize: 12.5,
        gap: 1.5,
        mt: 1,
        '& > span': { alignItems: 'center', display: 'inline-flex', gap: 0.5 },
        '& svg': { fontSize: 16 },
      }}
    >
      {children}
    </Box>
  );
}

function Paragraph({ text, lines = 4 }: { text: string; lines?: number }) {
  return (
    <Typography
      sx={{
        color: 'text.secondary',
        fontSize: 13.5,
        lineHeight: 1.5,
        mt: 0.75,
        overflow: 'hidden',
        overflowWrap: 'anywhere',
        whiteSpace: 'pre-line',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: lines,
        display: '-webkit-box',
      }}
    >
      {text}
    </Typography>
  );
}

function Title({ children }: { children: ReactNode }) {
  return (
    <Typography
      sx={{
        fontSize: 16.5,
        fontWeight: 750,
        lineHeight: 1.3,
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </Typography>
  );
}

function Frame({
  link,
  kicker,
  onDismiss,
  openLabel = 'Open in Q-Mintership',
  children,
}: {
  link: QMintershipLink;
  kicker: string;
  onDismiss?: () => void;
  openLabel?: string;
  children: ReactNode;
}) {
  return (
    <MediaEmbedCard
      testId="qmintership-card"
      brand={BRAND}
      brandIcon={<AppIcon name={BRAND} />}
      accent={ACCENT}
      kicker={kicker}
      onDismiss={onDismiss}
      footer={<OpenButton url={link.openUrl} label={openLabel} />}
    >
      <Box data-qmp-page={link.page}>{children}</Box>
    </MediaEmbedCard>
  );
}

// ---------------------------------------------------------------------------
// Nominations

function NominationFacts({ info }: { info: NominationInfo }) {
  const left = isOpenNomination(info.state) ? timeLeft(info.endsAt) : '';
  return (
    <Facts>
      {left ? (
        <span>
          <ScheduleRoundedIcon />
          {left}
        </span>
      ) : null}
      {info.comments ? (
        <span>
          <ChatBubbleOutlineRoundedIcon />
          {plural(info.comments, 'comment', 'comments')}
        </span>
      ) : null}
    </Facts>
  );
}

function NominatedBy({ info }: { info: NominationInfo }) {
  if (!info.nominator && !info.supporters.length) return null;
  const shown = info.supporters.slice(0, 3);
  const more = info.supporters.length - shown.length;
  return (
    <Typography
      component="div"
      sx={{
        alignItems: 'center',
        color: 'text.secondary',
        display: 'flex',
        flexWrap: 'wrap',
        fontSize: 13,
        gap: 0.5,
        mt: 1,
      }}
    >
      {info.nominator ? (
        <>
          Nominated by <Named name={info.nominator} size={18} />
        </>
      ) : (
        'Proposed on chain'
      )}
      {shown.length ? (
        <span>
          , also supported by {listNames(shown)}
          {more > 0 ? ` and ${plural(more, 'other', 'others')}` : ''}
        </span>
      ) : null}
    </Typography>
  );
}

function NominationBody({ info }: { info: NominationInfo }) {
  const words = STATE_WORDS[info.state];
  const account = useChainLookup(info.address, loadAccountSummary);
  const level =
    account.status === 'ready' && account.value ? account.value.level : null;
  return (
    <>
      <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.25 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="div" sx={{ fontSize: 17 }}>
            <Who address={info.address} size={36} />
          </Typography>
          {level !== null ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 12.5, ml: 5.5 }}
            >
              Level {level}
            </Typography>
          ) : null}
        </Box>
        <StateChip label={words.label} tone={words.tone} />
      </Box>
      <NominatedBy info={info} />
      {info.reason ? <Paragraph text={info.reason} /> : null}
      <NominationScores info={info} />
      <NominationFacts info={info} />
    </>
  );
}

/** What a nomination's score box says when no admin has answered. */
const UNSIGNED_NOTE: Partial<Record<NominationState, string>> = {
  waiting: 'No Minter Admin has signed the invite yet.',
  lapsed: 'No Minter Admin signed the invite in time.',
  blocked: 'The nominee is banned from MINTER.',
};

function NominationScores({ info }: { info: NominationInfo }) {
  const final = !isOpenNomination(info.state);
  const hasVotes = info.votes.yes + info.votes.no > 0;
  const decision =
    info.invite &&
    (info.state === 'signing' || info.invite.status !== 'pending')
      ? info.invite
      : null;
  // An open nomination nobody has scored yet needs no box.
  if (!decision && !hasVotes && !final) return null;
  return (
    <Scores
      decision={decision}
      votes={info.votes}
      final={final}
      note={decision ? undefined : UNSIGNED_NOTE[info.state]}
    />
  );
}

/** "9 approved · 1 rejected", for a row on the board. */
function scoreLine(
  decision: DecisionInfo | null,
  votes: NominationInfo['votes']
) {
  const parts: string[] = [];
  if (decision && decision.approvers.length + decision.rejecters.length) {
    parts.push(
      `${decision.approvers.length} approved · ${decision.rejecters.length} rejected`
    );
  }
  if (votes.yes + votes.no) {
    parts.push(`community ${votes.yes} yes, ${votes.no} no`);
  }
  return parts.join(' · ');
}

function NominationCard({
  link,
  onDismiss,
}: {
  link: Extract<QMintershipLink, { page: 'nomination' }>;
  onDismiss?: () => void;
}) {
  const lookup = useChainLookup(link.who, loadNomination, again);
  return (
    <Frame link={link} kicker="Nomination" onDismiss={onDismiss}>
      {lookup.status === 'loading' ? (
        <LoadingBody />
      ) : lookup.status === 'error' ? (
        <Unavailable text="This nomination couldn't be loaded right now." />
      ) : lookup.value ? (
        <NominationBody info={lookup.value} />
      ) : (
        <NoNomination who={link.who} />
      )}
    </Frame>
  );
}

function NoNomination({ who }: { who: string }) {
  const address = useChainLookup(who, loadAddressOf);
  return (
    <>
      {address.status === 'ready' && address.value ? (
        <Typography component="div" sx={{ fontSize: 16 }}>
          <Who address={address.value} size={32} />
        </Typography>
      ) : null}
      <Unavailable text="No nomination for this account yet." />
    </>
  );
}

/** One row of the board, opening that nomination in Q-Mintership. */
function NominationRow({ info }: { info: NominationInfo }) {
  const words = STATE_WORDS[info.state];
  const detail =
    info.state === 'signing' && info.invite
      ? `${info.invite.approvers.length} of ${info.invite.needed} approvals`
      : isOpenNomination(info.state)
        ? timeLeft(info.endsAt)
        : scoreLine(info.invite, info.votes) ||
          (info.invite?.endsAt ? formatDate(info.invite.endsAt) : '');
  return (
    <ButtonBase
      data-qmp-nominee={info.address}
      onClick={(event) => {
        event.stopPropagation();
        openQortalLink(nominationLink(info.address));
      }}
      sx={{
        alignItems: 'center',
        borderRadius: '10px',
        display: 'flex',
        gap: 1,
        justifyContent: 'flex-start',
        px: 1,
        py: 0.75,
        textAlign: 'left',
        width: '100%',
        '&:hover': { bgcolor: 'action.hover' },
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="div" sx={{ fontSize: 14 }}>
          <Who address={info.address} size={26} />
        </Typography>
        <Typography
          noWrap
          sx={{ color: 'text.secondary', fontSize: 12, ml: 4.25 }}
        >
          {[
            info.nominator ? `by ${info.nominator}` : '',
            info.supporters.length
              ? `+${plural(info.supporters.length, 'supporter', 'supporters')}`
              : '',
            detail,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
      </Box>
      <StateChip label={words.label} tone={words.tone} />
      <ChevronRightRoundedIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
    </ButtonBase>
  );
}

const DECISION_WORDS: Record<DecisionKind, [string, string]> = {
  invite: ['Invite', 'to MINTER'],
  kick: ['Remove', 'from MINTER'],
  ban: ['Ban', 'from MINTER'],
  'lift-ban': ['Lift the ban on', ''],
  'add-admin': ['Make', 'a Minter Admin'],
  'remove-admin': ['Remove', 'as a Minter Admin'],
  'cancel-invite': ['Cancel an approved invite', ''],
  other: ['A MINTER change', ''],
};

function DecisionHeadline({ decision }: { decision: DecisionInfo }) {
  const self = decision.subject && decision.subject === decision.creator;
  if (self && decision.kind === 'add-admin') {
    return (
      <>
        <Who address={decision.subject} size={22} /> proposed becoming a Minter
        Admin
      </>
    );
  }
  if (self && decision.kind === 'remove-admin') {
    return (
      <>
        <Who address={decision.subject} size={22} /> is stepping down as Minter
        Admin
      </>
    );
  }
  const [before, after] = DECISION_WORDS[decision.kind];
  return (
    <>
      {before}{' '}
      {decision.subject ? <Who address={decision.subject} size={22} /> : null}{' '}
      {after}
    </>
  );
}

function DecisionRow({ decision }: { decision: DecisionInfo }) {
  return (
    <ButtonBase
      onClick={(event) => {
        event.stopPropagation();
        openQortalLink(decisionLink(decision.signature));
      }}
      sx={{
        alignItems: 'center',
        borderRadius: '10px',
        display: 'flex',
        gap: 1,
        justifyContent: 'flex-start',
        px: 1,
        py: 0.75,
        textAlign: 'left',
        width: '100%',
        '&:hover': { bgcolor: 'action.hover' },
      }}
    >
      <Typography
        component="div"
        sx={{
          alignItems: 'center',
          display: 'flex',
          flex: 1,
          flexWrap: 'wrap',
          fontSize: 13.5,
          gap: 0.5,
          minWidth: 0,
        }}
      >
        <DecisionHeadline decision={decision} />
      </Typography>
      <Typography sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 12 }}>
        {decision.approvers.length} of {decision.needed}
      </Typography>
      <ChevronRightRoundedIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
    </ButtonBase>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Typography
      sx={{
        color: 'text.secondary',
        fontSize: 11.5,
        fontWeight: 750,
        letterSpacing: '0.06em',
        mb: 0.25,
        mt: 1.25,
        textTransform: 'uppercase',
        '&:first-of-type': { mt: 0 },
      }}
    >
      {children}
    </Typography>
  );
}

function BoardCard({
  link,
  onDismiss,
}: {
  link: Extract<QMintershipLink, { page: 'board' }>;
  onDismiss?: () => void;
}) {
  const lookup = useChainLookup('board', loadBoard, again);
  const board = lookup.status === 'ready' ? lookup.value : null;
  const kicker =
    link.view === 'decisions'
      ? 'Decisions'
      : link.view === 'nominations'
        ? 'Nominations'
        : 'Who mints QORT';
  const shown = board?.open.slice(0, BOARD_ROWS) ?? [];
  const more = (board?.open.length ?? 0) - shown.length;
  return (
    <Frame link={link} kicker={kicker} onDismiss={onDismiss}>
      {lookup.status === 'loading' ? (
        <LoadingBody />
      ) : !board ? (
        <Unavailable text="Q-Mintership's nominations couldn't be loaded right now." />
      ) : (
        <Box sx={{ mx: -1 }} data-testid="qmp-board">
          <Box sx={{ px: 1 }}>
            <Title>
              {board.open.length
                ? plural(
                    board.open.length,
                    'open nomination',
                    'open nominations'
                  )
                : 'No nominations are open right now'}
            </Title>
            {board.decisions.length ? (
              <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>
                {plural(
                  board.decisions.length,
                  'other decision waits',
                  'other decisions wait'
                )}{' '}
                for the Minter Admins
              </Typography>
            ) : null}
          </Box>
          {shown.length ? (
            <Box sx={{ mt: 1 }}>
              {shown.map((info) => (
                <NominationRow key={info.address} info={info} />
              ))}
              {more > 0 ? (
                <Typography
                  sx={{ color: 'text.secondary', fontSize: 12.5, px: 1 }}
                >
                  and {plural(more, 'more', 'more')}
                </Typography>
              ) : null}
            </Box>
          ) : null}
          {board.decisions.length ? (
            <Box sx={{ mt: 1, px: 1 }}>
              <SectionLabel>Waiting for Minter Admins</SectionLabel>
              <Box sx={{ mx: -1 }}>
                {board.decisions.slice(0, 3).map((decision) => (
                  <DecisionRow key={decision.signature} decision={decision} />
                ))}
              </Box>
            </Box>
          ) : null}
          {board.recent.length ? (
            <Box sx={{ mt: 1, px: 1 }}>
              <SectionLabel>Latest nominations</SectionLabel>
              <Box sx={{ mx: -1 }}>
                {board.recent.map((info) => (
                  <NominationRow key={info.address} info={info} />
                ))}
              </Box>
            </Box>
          ) : null}
        </Box>
      )}
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// Decisions, accounts, comments, polls

function DecisionCard({
  link,
  onDismiss,
}: {
  link: Extract<QMintershipLink, { page: 'decision' }>;
  onDismiss?: () => void;
}) {
  const lookup = useChainLookup(link.signature, loadDecision, (value) =>
    value?.status === 'pending' ? LIVE_MS : null
  );
  const decision = lookup.status === 'ready' ? lookup.value : null;
  return (
    <Frame link={link} kicker="Decision" onDismiss={onDismiss}>
      {lookup.status === 'loading' ? (
        <LoadingBody />
      ) : !decision ? (
        <Unavailable text="This isn't a MINTER decision on your node." />
      ) : (
        <>
          <Box sx={{ alignItems: 'flex-start', display: 'flex', gap: 1 }}>
            <Typography
              component="div"
              sx={{
                alignItems: 'center',
                display: 'flex',
                flex: 1,
                flexWrap: 'wrap',
                fontSize: 16,
                fontWeight: 700,
                gap: 0.5,
                minWidth: 0,
              }}
            >
              <DecisionHeadline decision={decision} />
            </Typography>
            <StateChip {...DECISION_STATUS[decision.status]} />
          </Box>
          {decision.kind === 'ban' ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.5 }}>
              {decision.banSeconds
                ? `For ${plural(Math.round(decision.banSeconds / 86_400), 'day', 'days')}`
                : 'Permanently'}
            </Typography>
          ) : null}
          {decision.creator && decision.creator !== decision.subject ? (
            <Typography
              component="div"
              sx={{
                alignItems: 'center',
                color: 'text.secondary',
                display: 'flex',
                fontSize: 13,
                gap: 0.5,
                mt: 1,
              }}
            >
              Proposed by <Who address={decision.creator} size={18} />
            </Typography>
          ) : null}
          {decision.reason ? (
            <Paragraph text={decision.reason} lines={3} />
          ) : null}
          <Scores
            decision={decision}
            votes={decision.votes}
            final={decision.status !== 'pending'}
          />
          <Facts>
            <span>
              <ScheduleRoundedIcon />
              {decision.status === 'pending'
                ? timeLeft(decision.endsAt) || 'Waiting for a block'
                : `${DECISION_STATUS[decision.status].label}${
                    decision.endsAt ? ` ${formatDate(decision.endsAt)}` : ''
                  }`}
            </span>
          </Facts>
        </>
      )}
    </Frame>
  );
}

function AccountCard({
  link,
  who,
  kicker,
  intro,
  onDismiss,
}: {
  link: QMintershipLink;
  who: string;
  kicker: string;
  intro?: string;
  onDismiss?: () => void;
}) {
  const lookup = useChainLookup(who, loadAccountSummary);
  const account = lookup.status === 'ready' ? lookup.value : null;
  const role = account?.isAt
    ? 'An automated transaction (AT)'
    : account?.membership.isAdmin
      ? 'Minter Admin'
      : account?.membership.isMember
        ? 'MINTER member'
        : 'Not in MINTER';
  return (
    <Frame link={link} kicker={kicker} onDismiss={onDismiss}>
      {intro ? (
        <Typography sx={{ color: 'text.secondary', fontSize: 13, mb: 1 }}>
          {intro}
        </Typography>
      ) : null}
      {lookup.status === 'loading' ? (
        <LoadingBody />
      ) : !account ? (
        <Unavailable text="This account isn't on your node." />
      ) : (
        <>
          <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
            <Typography
              component="div"
              sx={{ flex: 1, fontSize: 17, minWidth: 0 }}
            >
              <Who address={account.address} size={36} />
            </Typography>
            <StateChip
              label={role}
              tone={
                account.membership.isAdmin || account.membership.isMember
                  ? 'success'
                  : 'neutral'
              }
            />
          </Box>
          <Facts>
            {!account.isAt ? (
              <span>
                Level {account.level} ·{' '}
                {plural(account.blocksMinted, 'block minted', 'blocks minted')}
              </span>
            ) : null}
            {account.balance !== null ? (
              <span>
                {account.balance.toLocaleString(undefined, {
                  maximumFractionDigits: 2,
                })}{' '}
                QORT
              </span>
            ) : null}
          </Facts>
        </>
      )}
    </Frame>
  );
}

function CommentCard({
  link,
  onDismiss,
}: {
  link: Extract<QMintershipLink, { page: 'comment' }>;
  onDismiss?: () => void;
}) {
  const key = `${link.name}\n${link.identifier}`;
  const lookup = useChainLookup(key, () =>
    loadComment(link.name, link.identifier)
  );
  const comment = lookup.status === 'ready' ? lookup.value : null;
  return (
    <Frame
      link={link}
      kicker={comment?.isReply ? 'Reply' : 'Comment'}
      onDismiss={onDismiss}
    >
      {lookup.status === 'loading' ? (
        <LoadingBody />
      ) : !comment ? (
        <Unavailable text="This comment isn't on your node yet." />
      ) : (
        <>
          <Typography
            component="div"
            sx={{
              alignItems: 'center',
              color: 'text.secondary',
              display: 'flex',
              fontSize: 13,
              gap: 0.75,
            }}
          >
            <Named name={comment.name} size={26} />
            {comment.created ? (
              <span>· {formatDate(comment.created)}</span>
            ) : null}
            {comment.edited && !comment.deleted ? <span>· edited</span> : null}
          </Typography>
          {comment.deleted ? (
            <Unavailable text="Deleted" />
          ) : (
            <Paragraph text={comment.text} lines={6} />
          )}
          <Typography
            component="div"
            sx={{
              alignItems: 'center',
              color: 'text.secondary',
              display: 'flex',
              flexWrap: 'wrap',
              fontSize: 12.5,
              gap: 0.5,
              mt: 1,
            }}
          >
            {comment.nominee ? (
              <>
                On the nomination of <Who address={comment.nominee} size={18} />
              </>
            ) : (
              'On a MINTER decision'
            )}
          </Typography>
        </>
      )}
    </Frame>
  );
}

function AdminPollCard({
  link,
  onDismiss,
}: {
  link: Extract<QMintershipLink, { page: 'admin-poll' }>;
  onDismiss?: () => void;
}) {
  const lookup = useChainLookup(link.id, loadAdminPoll);
  const poll = lookup.status === 'ready' ? lookup.value : null;
  return (
    <Frame link={link} kicker="Minter Admin poll" onDismiss={onDismiss}>
      <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
        <LockOutlinedIcon sx={{ color: ACCENT }} />
        <Title>Only Minter Admins can read this poll</Title>
      </Box>
      {lookup.status === 'loading' ? (
        <Skeleton height={20} width="60%" />
      ) : poll ? (
        <Typography
          component="div"
          sx={{
            alignItems: 'center',
            color: 'text.secondary',
            display: 'flex',
            flexWrap: 'wrap',
            fontSize: 13,
            gap: 0.5,
            mt: 1,
          }}
        >
          Asked by <Named name={poll.publisher} size={18} /> on{' '}
          {formatDate(poll.created)} ·{' '}
          {plural(poll.voters, 'Minter Admin voted', 'Minter Admins voted')}
        </Typography>
      ) : (
        <Unavailable text="This poll isn't on your node yet." />
      )}
    </Frame>
  );
}

function LegacyCardView({
  link,
  onDismiss,
}: {
  link: Extract<QMintershipLink, { page: 'legacy-card' }>;
  onDismiss?: () => void;
}) {
  const lookup = useChainLookup(link.identifier, loadLegacyCard);
  const card = lookup.status === 'ready' ? lookup.value : null;
  const poll = card?.poll;
  const total = poll ? poll.counts.reduce((sum, count) => sum + count, 0) : 0;
  return (
    <Frame
      link={link}
      kicker={
        card?.board === 'ar' ? 'Q-Mintership 3 proposal' : 'Q-Mintership 3 card'
      }
      onDismiss={onDismiss}
    >
      {lookup.status === 'loading' ? (
        <LoadingBody />
      ) : !card ? (
        <Unavailable text="This card isn't on your node yet." />
      ) : (
        <>
          <Title>{card.title}</Title>
          <Typography
            component="div"
            sx={{
              alignItems: 'center',
              color: 'text.secondary',
              display: 'flex',
              flexWrap: 'wrap',
              fontSize: 13,
              gap: 0.5,
              mt: 0.75,
            }}
          >
            {card.nominee ? (
              <>
                <Named name={card.nominee} size={18} />
                <span>· by</span>
              </>
            ) : (
              'By'
            )}
            <Named name={card.publisher} size={18} strong={false} />
            <span>· {formatDate(card.created)}</span>
          </Typography>
          {card.paragraphs.length ? (
            <Paragraph text={card.paragraphs.join('\n')} />
          ) : null}
          {poll && total ? (
            <PollScores options={poll.options} counts={poll.counts} />
          ) : null}
        </>
      )}
    </Frame>
  );
}

function PeopleCard({
  link,
  kicker,
  title,
  addresses,
  onDismiss,
}: {
  link: QMintershipLink;
  kicker: string;
  title: string;
  addresses: string[];
  onDismiss?: () => void;
}) {
  return (
    <Frame link={link} kicker={kicker} onDismiss={onDismiss}>
      <Title>{title}</Title>
      <Box sx={{ display: 'grid', gap: 0.75, mt: 1 }}>
        {addresses.map((address) => (
          <Typography component="div" key={address} sx={{ fontSize: 14 }}>
            <Who address={address} size={24} />
          </Typography>
        ))}
      </Box>
    </Frame>
  );
}

function TextCard({
  link,
  kicker,
  title,
  text,
  onDismiss,
}: {
  link: QMintershipLink;
  kicker: string;
  title: string;
  text: string;
  onDismiss?: () => void;
}) {
  return (
    <Frame link={link} kicker={kicker} onDismiss={onDismiss}>
      <Title>{title}</Title>
      <Paragraph text={text} lines={3} />
    </Frame>
  );
}

/** The card for a Q-Mintership link, whichever page it opens. */
function QMintershipCardContent({
  link,
  onDismiss,
}: {
  link: QMintershipLink;
  onDismiss?: () => void;
}) {
  switch (link.page) {
    case 'board':
      return <BoardCard link={link} onDismiss={onDismiss} />;
    case 'nomination':
      return <NominationCard link={link} onDismiss={onDismiss} />;
    case 'decision':
      return <DecisionCard link={link} onDismiss={onDismiss} />;
    case 'admin-poll':
      return <AdminPollCard link={link} onDismiss={onDismiss} />;
    case 'comment':
      return <CommentCard link={link} onDismiss={onDismiss} />;
    case 'legacy-card':
      return <LegacyCardView link={link} onDismiss={onDismiss} />;
    case 'account':
      return (
        <AccountCard
          link={link}
          who={link.who}
          kicker={TAB_KICKERS[link.tab]}
          onDismiss={onDismiss}
        />
      );
    // A transaction or a block in the Explorer is the chain's own card,
    // with its Explorer button.
    case 'tx':
      return (
        <ChainEmbeds
          source={buildTransactionLink(link.signature)}
          onDismiss={onDismiss ? () => onDismiss() : undefined}
        />
      );
    case 'block':
      return (
        <ChainEmbeds
          source={buildBlockLink(link.height)}
          onDismiss={onDismiss ? () => onDismiss() : undefined}
        />
      );
    case 'nominate':
      return link.who ? (
        <AccountCard
          link={link}
          who={link.who}
          kicker="Propose nomination"
          intro="A nomination to join MINTER, the group that mints QORT."
          onDismiss={onDismiss}
        />
      ) : (
        <TextCard
          link={link}
          kicker="Propose nomination"
          title="Nominate someone to mint QORT"
          text="MINTER members at level 5+ and Minter Admins nominate the people who'd make good minters. Minter Admins approve, reject, or let it expire."
          onDismiss={onDismiss}
        />
      );
    case 'propose':
      return link.who ? (
        <AccountCard
          link={link}
          who={link.who}
          kicker="+ Propose"
          intro={PROPOSE_KINDS[link.kind]}
          onDismiss={onDismiss}
        />
      ) : (
        <TextCard
          link={link}
          kicker="+ Propose"
          title={PROPOSE_KINDS[link.kind]}
          text="A change to MINTER, decided by the Minter Admins."
          onDismiss={onDismiss}
        />
      );
    case 'compare':
      return (
        <PeopleCard
          link={link}
          kicker="Compare"
          title={`${link.addresses.length} accounts side by side`}
          addresses={link.addresses}
          onDismiss={onDismiss}
        />
      );
    case 'sponsees':
    case 'funded':
      return (
        <AccountCard
          link={link}
          who={link.address}
          kicker={link.page === 'sponsees' ? 'Sponsees' : 'Funded'}
          intro={
            link.page === 'sponsees'
              ? 'The accounts this one sponsored to mint.'
              : 'The accounts whose first QORT came from this one.'
          }
          onDismiss={onDismiss}
        />
      );
    case 'section': {
      const section = SECTIONS[link.section];
      return (
        <TextCard
          link={link}
          kicker={section.title}
          title={section.title}
          text={section.text}
          onDismiss={onDismiss}
        />
      );
    }
    default:
      return null;
  }
}

// One that breaks hides itself, not the post around it.
export const QMintershipCard = withQuietBoundary(
  QMintershipCardContent,
  'QMintershipCard'
);
