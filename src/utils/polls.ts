import { MAX_POLL_OPTION_LENGTH, MIN_POLL_OPTIONS } from '../constants/polls';
import { isAnonVoteKey } from './anonPoll';

export interface PollOption {
  id: string;
  text: string;
}

export interface PostPoll {
  options: PollOption[];
  anonymous?: boolean;
  voteKey?: string;
}

export interface PollDraftOption {
  id: string;
  text: string;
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
      text: option.text,
    }))
    .filter((option) => option.text.trim());
  while (options.length < MIN_POLL_OPTIONS) {
    options.push({ id: nextPollOptionId(options), text: '' });
  }
  return options;
}

export function normalizePoll(
  options: PollDraftOption[],
  settings?: { anonymous?: boolean; voteKey?: string | null }
): PostPoll | null {
  const cleaned = options
    .map((option, index) => ({
      id: option.id || createPollOptionId(index),
      text: option.text.trim().slice(0, MAX_POLL_OPTION_LENGTH),
    }))
    .filter((option) => option.text);

  if (cleaned.length < MIN_POLL_OPTIONS) {
    return null;
  }

  const seen = new Set<string>();
  const unique: PollOption[] = [];
  for (const option of cleaned) {
    const key = option.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(option);
  }

  if (unique.length < MIN_POLL_OPTIONS) return null;
  if (!settings?.anonymous) return { options: unique };
  const voteKey = settings.voteKey?.trim() || '';
  if (!isAnonVoteKey(voteKey)) return null;
  return { options: unique, anonymous: true, voteKey };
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
      option.text.trim()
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
