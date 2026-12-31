import {
  MAX_POLL_OPTION_LENGTH,
  MIN_POLL_OPTIONS,
  POLL_MAX_LEVEL,
} from '../constants/polls';
import { isAnonVoteKey } from './anonPoll';
import { postImageDisplayUrl } from './postImageUrl';

/** A choice's picture, stored like a post photo: base64 without a data: prefix. */
export interface PollImage {
  src: string;
}

export interface PollOption {
  id: string;
  text: string;
  image?: PollImage;
}

/** Who may vote. Votes from anyone else are left out of the results. */
export interface PollVoterRules {
  /** Only members of this group, public or private. */
  groupId?: number;
  /** The group's name when the poll was made, so readers needn't look it up. */
  groupName?: string;
  /** Only accounts at this minting level or above. */
  minLevel?: number;
}

/** 'minting' shares the results out by blocks minted, as Qortal's own polls do. */
export type PollWeighting = 'votes' | 'minting';

export interface PostPoll {
  options: PollOption[];
  anonymous?: boolean;
  voteKey?: string;
  /** When voting closes, in ms since 1970. Votes published later don't count. */
  endsAt?: number;
  voterRules?: PollVoterRules;
  /** Left out for one vote each, the default. */
  weighting?: 'minting';
}

export interface PollDraftOption {
  id: string;
  text: string;
  image?: PollImage;
}

/** A choice is its words, its photo, or both: a photo alone is enough. */
function hasChoice(option: { text?: unknown; image?: { src?: unknown } }) {
  const text = typeof option.text === 'string' ? option.text.trim() : '';
  const src =
    typeof option.image?.src === 'string' ? option.image.src.trim() : '';
  return Boolean(text || src);
}

/** Two choices are the same when they have the same words, or no words and the same photo. */
function choiceKey(option: { text: string; image?: PollImage }) {
  const text = option.text.trim().toLowerCase();
  return text ? `text:${text}` : `image:${option.image?.src.trim() || ''}`;
}

/**
 * What a reader sees for a choice: its words, or "Picture N" for a photo
 * with no words, so its button, result and "voted for" line aren't blank.
 */
export function pollOptionLabel(
  option: { id: string; text?: unknown },
  options: Array<{ id: string }>
): string {
  const text = typeof option.text === 'string' ? option.text.trim() : '';
  if (text) return text;
  const index = options.findIndex((item) => item.id === option.id);
  return `Picture ${index >= 0 ? index + 1 : 1}`;
}

/** The poll with every photo-only choice labelled for display. Not published. */
export function labelPollOptions<T extends PostPoll>(poll: T): T {
  if (poll.options.every((option) => option.text?.trim())) return poll;
  return {
    ...poll,
    options: poll.options.map((option) => ({
      ...option,
      text: pollOptionLabel(option, poll.options),
    })),
  };
}

function keptImage(image: PollImage | undefined): { image?: PollImage } {
  const src = typeof image?.src === 'string' ? image.src.trim() : '';
  return src ? { image: { src } } : {};
}

export function createPollOptionId(index: number) {
  return `opt_${index + 1}`;
}

export function nextPollOptionId(options: Array<{ id: string }>) {
  const used = new Set(options.map((option) => option.id));
  let index = options.length;
  let id = createPollOptionId(index);
  while (used.has(id)) {
    index += 1;
    id = createPollOptionId(index);
  }
  return id;
}

export function createEmptyPollDraft(): PollDraftOption[] {
  return [
    { id: createPollOptionId(0), text: '' },
    { id: createPollOptionId(1), text: '' },
  ];
}

export function draftFromPoll(poll: PostPoll): PollDraftOption[] {
  const options = poll.options
    .map((option, index) => ({
      id: option.id || createPollOptionId(index),
      text: typeof option.text === 'string' ? option.text : '',
      ...keptImage(option.image),
    }))
    .filter(hasChoice);
  while (options.length < MIN_POLL_OPTIONS) {
    options.push({ id: nextPollOptionId(options), text: '' });
  }
  return options;
}

export function normalizePoll(
  options: PollDraftOption[],
  settings?: {
    anonymous?: boolean;
    voteKey?: string | null;
    endsAt?: number | null;
    voterRules?: PollVoterRules | null;
    weighting?: PollWeighting;
  }
): PostPoll | null {
  const cleaned = options
    .map((option, index) => ({
      id: option.id || createPollOptionId(index),
      text: option.text.trim().slice(0, MAX_POLL_OPTION_LENGTH),
      ...keptImage(option.image),
    }))
    .filter(hasChoice);

  if (cleaned.length < MIN_POLL_OPTIONS) {
    return null;
  }

  const seen = new Set<string>();
  const unique: PollOption[] = [];
  for (const option of cleaned) {
    const key = choiceKey(option);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(option);
  }

  if (unique.length < MIN_POLL_OPTIONS) return null;
  const endsAt = readEndsAt(settings?.endsAt);
  const voterRules = readVoterRules(settings?.voterRules);
  const extras = {
    ...(endsAt ? { endsAt } : {}),
    ...(voterRules ? { voterRules } : {}),
    ...(settings?.weighting === 'minting'
      ? { weighting: 'minting' as const }
      : {}),
  };
  if (!settings?.anonymous) return { options: unique, ...extras };
  const voteKey = settings.voteKey?.trim() || '';
  if (!isAnonVoteKey(voteKey)) return null;
  return { options: unique, anonymous: true, voteKey, ...extras };
}

/**
 * Why an open poll can't go out as it stands, or '' when it can. The
 * composer used to publish the words alone when normalizePoll gave up,
 * so the writer saw their question go out with no poll under it.
 */
export function pollDraftProblem(
  options: PollDraftOption[],
  settings?: { anonymous?: boolean; voteKey?: string | null }
): string {
  const filled = options
    .map((option) => ({
      text: option.text.trim().slice(0, MAX_POLL_OPTION_LENGTH),
      ...keptImage(option.image),
    }))
    .filter(hasChoice);
  if (filled.length < MIN_POLL_OPTIONS) {
    return `Give the poll at least ${MIN_POLL_OPTIONS} choices (words, a photo, or both), or take the poll off.`;
  }
  const unique = new Set(filled.map(choiceKey));
  if (unique.size < MIN_POLL_OPTIONS) {
    return 'Two poll choices are the same. Change one or take it off.';
  }
  if (settings?.anonymous && !isAnonVoteKey(settings.voteKey?.trim() || '')) {
    return 'The Anon Poll key is missing. Turn Anon Poll off and on again.';
  }
  return '';
}

function readVoterRules(value: unknown): PollVoterRules | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as {
    groupId?: unknown;
    groupName?: unknown;
    minLevel?: unknown;
  };
  const rules: PollVoterRules = {};
  const groupId = Number(record.groupId);
  if (Number.isSafeInteger(groupId) && groupId > 0) {
    rules.groupId = groupId;
    const groupName = readText(record.groupName);
    if (groupName) rules.groupName = groupName;
  }
  const minLevel = Number(record.minLevel);
  if (
    Number.isInteger(minLevel) &&
    minLevel >= 1 &&
    minLevel <= POLL_MAX_LEVEL
  ) {
    rules.minLevel = minLevel;
  }
  return rules.groupId || rules.minLevel ? rules : null;
}

/** Who may vote on a poll, or null when anyone can. */
export function pollVoterRules(
  poll: { voterRules?: unknown } | null | undefined
): PollVoterRules | null {
  return readVoterRules(poll?.voterRules);
}

export function pollWeighting(
  poll: { weighting?: unknown } | null | undefined
): PollWeighting {
  return poll?.weighting === 'minting' ? 'minting' : 'votes';
}

function groupLabel(rules: PollVoterRules) {
  return rules.groupName || `group #${rules.groupId}`;
}

/** "Everyone", "Level 3+", "Qortal Devs", or "Level 3+ in Qortal Devs". */
export function pollVoterRulesSummary(rules: PollVoterRules | null): string {
  if (!rules) return 'Everyone';
  const level = rules.minLevel ? `Level ${rules.minLevel}+` : '';
  if (!rules.groupId) return level;
  return level ? `${level} in ${groupLabel(rules)}` : groupLabel(rules);
}

/** The line a poll shows readers about who may vote, or '' when anyone can. */
export function pollVoterRulesSentence(rules: PollVoterRules | null): string {
  if (!rules) return '';
  const level = rules.minLevel ? `Level ${rules.minLevel}+ ` : '';
  if (rules.groupId) {
    return `Only ${level}members of ${groupLabel(rules)} can vote`;
  }
  return `Only ${level}accounts can vote`;
}

function readEndsAt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

/** When voting closes, or null for a poll that stays open. */
export function pollEndsAt(poll: { endsAt?: unknown } | null | undefined) {
  return readEndsAt(poll?.endsAt);
}

export function isPollClosed(
  poll: { endsAt?: unknown } | null | undefined,
  now = Date.now()
): boolean {
  const endsAt = pollEndsAt(poll);
  return endsAt !== null && now >= endsAt;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function countOf(value: number, unit: string) {
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

/** "2 days left", "5 hours left", "Final results" once voting has closed. */
export function pollTimeLeftLabel(endsAt: number, now = Date.now()): string {
  const left = endsAt - now;
  if (left <= 0) return 'Final results';
  if (left >= DAY_MS)
    return `${countOf(Math.floor(left / DAY_MS), 'day')} left`;
  if (left >= HOUR_MS) {
    return `${countOf(Math.floor(left / HOUR_MS), 'hour')} left`;
  }
  if (left >= MINUTE_MS) {
    return `${countOf(Math.floor(left / MINUTE_MS), 'minute')} left`;
  }
  return 'Less than a minute left';
}

/** The picture a choice shows, ready for an img tag, or ''. */
export function pollOptionImageUrl(option: { image?: unknown }): string {
  return option.image ? postImageDisplayUrl(option.image) : '';
}

export function pollHasImages(poll: PostPoll | null | undefined): boolean {
  return Boolean(poll?.options.some((option) => pollOptionImageUrl(option)));
}

/** Characters the choice pictures add to the post, taken from the photo budget. */
export function pollImageChars(poll: PostPoll | null | undefined): number {
  if (!poll) return 0;
  return poll.options.reduce(
    (sum, option) =>
      sum +
      (typeof option.image?.src === 'string' ? option.image.src.length : 0),
    0
  );
}

export function isValidPoll(poll: unknown): poll is PostPoll {
  if (!poll || typeof poll !== 'object') return false;
  const options = (poll as PostPoll).options;
  if (!Array.isArray(options) || options.length < MIN_POLL_OPTIONS) {
    return false;
  }
  const optionsOk = options.every(
    (option) =>
      option &&
      typeof option.id === 'string' &&
      option.id.trim() &&
      typeof option.text === 'string' &&
      hasChoice(option)
  );
  if (!optionsOk) return false;
  const record = poll as PostPoll;
  if (record.anonymous === true) return isAnonVoteKey(record.voteKey);
  return record.anonymous == null || record.anonymous === false;
}

export function isAnonymousPoll(
  poll: PostPoll | null | undefined
): poll is PostPoll & { anonymous: true; voteKey: string } {
  return Boolean(poll?.anonymous && isAnonVoteKey(poll.voteKey));
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function isVoteOptionId(value: string) {
  return /^opt_[A-Za-z0-9]+$/.test(value);
}

export function decodeFetchedVotePayload(response: unknown): unknown {
  if (response == null) return null;
  if (typeof response === 'object') return response;
  if (typeof response !== 'string') return response;

  const raw = response.trim();
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch {
    // Core sometimes returns the published data64 string.
  }

  try {
    return JSON.parse(decodeURIComponent(escape(atob(raw))));
  } catch {
    return raw;
  }
}

function readOptionIdFromData(data: unknown): string | null {
  if (!data) return null;
  if (typeof data === 'string') {
    const decoded = decodeFetchedVotePayload(data);
    if (decoded !== data) {
      return readOptionIdFromData(decoded);
    }
    const trimmed = data.trim();
    return isVoteOptionId(trimmed) ? trimmed : null;
  }
  if (typeof data !== 'object') return null;
  const record = data as { optionId?: unknown; data?: unknown };
  const optionId = readText(record.optionId);
  if (isVoteOptionId(optionId)) return optionId;
  if (record.data && record.data !== data) {
    return readOptionIdFromData(record.data);
  }
  return null;
}

function readMetadataFields(value: unknown): {
  title: string;
  description: string;
} {
  if (!value) return { title: '', description: '' };
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return { title: '', description: '' };
    try {
      return readMetadataFields(JSON.parse(trimmed));
    } catch {
      return { title: '', description: '' };
    }
  }
  if (typeof value !== 'object') return { title: '', description: '' };
  const record = value as { title?: unknown; description?: unknown };
  return {
    title: readText(record.title),
    description: readText(record.description),
  };
}

export function readVoteOptionId(resource: {
  data?: unknown;
  title?: unknown;
  description?: unknown;
  metadata?: unknown;
  qortalMetadata?: {
    title?: unknown;
    description?: unknown;
    metadata?: unknown;
  };
}): string | null {
  const fromData = readOptionIdFromData(resource.data);
  if (fromData) return fromData;

  const metadata = readMetadataFields(resource.metadata);
  const nested = readMetadataFields(resource.qortalMetadata?.metadata);
  const title =
    metadata.title ||
    nested.title ||
    readText(resource.qortalMetadata?.title) ||
    readText(resource.title) ||
    metadata.description ||
    nested.description ||
    readText(resource.qortalMetadata?.description) ||
    readText(resource.description);
  return isVoteOptionId(title) ? title : null;
}

/** How a closed poll came out, for the results card on a repost or quote. */
export interface PollResultsSummary {
  /** The choices with the top share: more than one on a tie. */
  winners: PollOption[];
  winnerPercent: number;
  /** Votes the first winner got. */
  winnerVotes: number;
  /** The best of the rest, when there is a single winner. */
  runnerUp: { option: PollOption; percent: number } | null;
  /** Percentage points the winner is ahead by; 0 on a tie. */
  lead: number;
  voteCount: number;
  choices: number;
}

export function summarizePollResults(
  options: PollOption[],
  results: {
    shareOf: (optionId: string) => number;
    countOf: (optionId: string) => number;
    totalShare: number;
    voteCount: number;
  }
): PollResultsSummary | null {
  const { shareOf, countOf, totalShare, voteCount } = results;
  if (!options.length || totalShare <= 0) return null;
  const percentOf = (optionId: string) =>
    Math.round((shareOf(optionId) / totalShare) * 100);
  const topShare = Math.max(...options.map((option) => shareOf(option.id)));
  if (topShare <= 0) return null;
  const winners = options.filter((option) => shareOf(option.id) === topShare);
  const rest = options
    .filter((option) => shareOf(option.id) < topShare)
    .sort((a, b) => shareOf(b.id) - shareOf(a.id));
  const winnerPercent = percentOf(winners[0].id);
  const runnerUp =
    winners.length === 1 && rest[0]
      ? { option: rest[0], percent: percentOf(rest[0].id) }
      : null;
  return {
    winners,
    winnerPercent,
    winnerVotes: countOf(winners[0].id),
    runnerUp,
    lead:
      winners.length > 1 ? 0 : winnerPercent - (runnerUp ? runnerUp.percent : 0),
    voteCount,
    choices: options.length,
  };
}

/** "Ended 26 Nov", with the year when it isn't this one. */
export function pollEndedLabel(endsAt: number, now = Date.now()): string {
  const ended = new Date(endsAt);
  const sameYear = ended.getFullYear() === new Date(now).getFullYear();
  return `Ended ${ended.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })}`;
}

/** The least width a long choice keeps beside its votes, in px. */
const CHOICE_TEXT_WIDTH = 140;

/**
 * How much room a choice's words ask for beside its votes. Short ones ask only
 * for their own length and stay on one line with the votes; when a long one
 * can't have its share (a phone, a poll in a repost), the votes go under it.
 */
export function pollChoiceTextBasis(text: string, checked: boolean): string {
  const own = `${text.length}ch${checked ? ' + 24px' : ''}`;
  return `min(${CHOICE_TEXT_WIDTH}px, calc(${own}))`;
}
