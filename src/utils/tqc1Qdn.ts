/**
 * Reading and writing Torq Standard comments (tqc1) on QDN: one search per
 * thread, bodies only when a description says the text goes on, and one
 * publish per comment (with the thread's subject record the first time).
 */
import {
  bodyTipField,
  applyOwner,
  buildBody,
  buildDescription,
  buildSubjectRecord,
  buildTree,
  commentIdentifier,
  DELETED_DATA64,
  deletedDescription,
  foreignParentKey,
  nameKey,
  newCommentId,
  parseBody,
  parseCommentIdentifier,
  parseDescription,
  readBodyTip,
  parseOwnerBody,
  subjectIdentifier,
  threadKey,
  threadSearch,
  tipAmountText,
  TQC1_PREFIX,
  TQC1_SERVICE,
  type BodyTip,
  type DescriptionTip,
  type OwnerSettings,
  type Tqc1Body,
  type Tqc1Media,
  type Tqc1Node,
  type Tqc1Row,
  type Tqc1Tree,
} from './tqc1';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

const THREAD_TTL_MS = 30_000;
/** How long a comment published here shows before Core's search lists it. */
const PENDING_TTL_MS = 10 * 60_000;
const BODY_CONCURRENCY = 4;

const threadCache = new Map<string, { rows: Tqc1Row[]; expires: number }>();
/**
 * Bodies by name, identifier and version (updated, else created): those
 * published here, so they show before the node has them, and those read
 * once. A version's body never changes.
 */
const bodyStore = new Map<string, Tqc1Body>();
const bodyInflight = new Map<string, Promise<Tqc1Body | null | undefined>>();
const threadInflight = new Map<string, Promise<Tqc1Row[]>>();
/** Rows published from this Torq that search may not list yet, by thread key. */
const pendingRows = new Map<string, { row: Tqc1Row; expires: number }[]>();
const listeners = new Set<(S: string) => void>();

/** Called with a thread key whenever that thread changes here. */
export function onTqc1ThreadChange(listener: (S: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(S: string) {
  for (const listener of listeners) {
    try {
      listener(S);
    } catch {
      // A listener's failure is its own.
    }
  }
}

export function invalidateTqc1Thread(S: string) {
  threadCache.delete(S);
  threadInflight.delete(S);
}

const encoder = new TextEncoder();

export function utf8ToBase64(text: string): string {
  let binary = '';
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Core's listed size of a file of n bytes (AES adds a block and an IV). */
const listedSize = (n: number) => Math.floor((n + 16) / 16) * 16 + 16;

/** How far this device's clock may be from Core's. */
const CLOCK_SKEW_MS = 5_000;

/** Whether search lists the pending version of a row (or a newer one). */
function listsPending(row: Tqc1Row, pending: Tqc1Row) {
  // A change to a row already on QDN: the earlier version doesn't count,
  // even when it is less than a minute older than the change.
  if (pending.updated != null) {
    return (
      row.updated != null && row.updated >= pending.updated - CLOCK_SKEW_MS
    );
  }
  // A new row: its identifier is new, so any listing of it is this one.
  return (row.updated ?? row.created ?? 0) >= (pending.created ?? 0) - 60_000;
}

function withPending(S: string, rows: Tqc1Row[]): Tqc1Row[] {
  const now = Date.now();
  const pending = (pendingRows.get(S) || []).filter((p) => p.expires > now);
  if (!pending.length) {
    pendingRows.delete(S);
    return rows;
  }
  const listed = new Map(
    rows.map((row) => [`${row.name.toLowerCase()}|${row.identifier}`, row])
  );
  const keep: typeof pending = [];
  const merged = [...rows];
  for (const entry of pending) {
    const key = `${entry.row.name.toLowerCase()}|${entry.row.identifier}`;
    const row = listed.get(key);
    // Search lists it with the change: the pending copy has done its job.
    if (row && listsPending(row, entry.row)) continue;
    keep.push(entry);
    if (row) merged[merged.indexOf(row)] = { ...row, ...entry.row };
    else merged.push(entry.row);
  }
  if (keep.length) pendingRows.set(S, keep);
  else pendingRows.delete(S);
  return merged;
}

function rememberPending(S: string, row: Tqc1Row) {
  const list = (pendingRows.get(S) || []).filter(
    (p) =>
      !(
        p.row.identifier === row.identifier &&
        p.row.name.toLowerCase() === row.name.toLowerCase()
      )
  );
  list.push({ row, expires: Date.now() + PENDING_TTL_MS });
  pendingRows.set(S, list);
  invalidateTqc1Thread(S);
  notify(S);
}

/** Every row of one thread: comments at any level and both records. */
export async function fetchThreadRows(
  S: string,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<Tqc1Row[]> {
  const hit = threadCache.get(S);
  if (!fresh && hit && hit.expires > Date.now())
    return withPending(S, hit.rows);
  const inflight = threadInflight.get(S);
  if (!fresh && inflight) return withPending(S, await inflight);
  const request = (async () => {
    const result = await qortalRequest(threadSearch(S));
    const prefix = `${TQC1_PREFIX}${S}-`;
    return (Array.isArray(result) ? result : []).filter(
      (row): row is Tqc1Row =>
        !!row &&
        typeof (row as Tqc1Row).name === 'string' &&
        typeof (row as Tqc1Row).identifier === 'string' &&
        (row as Tqc1Row).identifier.startsWith(prefix)
    );
  })();
  threadInflight.set(S, request);
  try {
    const rows = await request;
    // A search that started before a post, an edit or a newer search keeps
    // its rows to itself: the cache holds only the current one's.
    if (threadInflight.get(S) === request) {
      threadCache.set(S, { rows, expires: Date.now() + THREAD_TTL_MS });
    }
    return withPending(S, rows);
  } finally {
    if (threadInflight.get(S) === request) threadInflight.delete(S);
  }
}

/** A thread's rows when they are already here, without a search. */
export function peekThreadRows(S: string): Tqc1Row[] | undefined {
  const hit = threadCache.get(S);
  return hit && hit.expires > Date.now() ? withPending(S, hit.rows) : undefined;
}

/**
 * Store a thread's rows from a search known to hold all of them, such as
 * every comment made since the thread's subject was posted (the feed's batch).
 */
export function primeThreadRows(S: string, rows: Tqc1Row[], expires: number) {
  if (threadInflight.has(S)) return;
  const prefix = `${TQC1_PREFIX}${S}-`;
  threadCache.set(S, {
    rows: rows.filter((row) => row.identifier.startsWith(prefix)),
    expires,
  });
}

export interface LoadedThread {
  subject: string;
  S: string;
  rows: Tqc1Row[];
  tree: ReturnType<typeof buildTree>;
}

/**
 * One search for the whole thread of a subject, as a tree. When the
 * publisher's lists are only in their record's body, that body is read too.
 */
export async function loadTqc1Thread(
  subject: string,
  options: {
    owner?: string | null;
    foreignParents?: Set<string> | null;
    fresh?: boolean;
  } = {}
): Promise<LoadedThread> {
  const S = await threadKey(subject);
  const rows = await fetchThreadRows(S, { fresh: options.fresh });
  const tree = await withOwnerBody(
    buildTree(rows, S, {
      owner: options.owner ?? null,
      foreignParents: options.foreignParents ?? null,
    })
  );
  return { subject, S, rows, tree };
}

/** Owner record bodies read, by name, identifier and version. */
const ownerBodies = new Map<string, Promise<OwnerSettings | null>>();
const MAX_OWNER_BODIES = 200;
/** How long a thread waits for its publisher's record body. */
const OWNER_BODY_WAIT_MS = 8_000;

/**
 * The publisher's record from its body, when its lists don't fit its
 * description: fetched once for each version of the record. Null when it
 * can't be read; it is asked for again next time.
 */
export function fetchOwnerBody(row: Tqc1Row): Promise<OwnerSettings | null> {
  const key = `${row.name.toLowerCase()}|${row.identifier}|${row.updated ?? row.created ?? 0}`;
  const known = ownerBodies.get(key);
  if (known) return known;
  const request = (async () => {
    try {
      const raw = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        service: TQC1_SERVICE,
        name: row.name,
        identifier: row.identifier,
      });
      return decodeWith(raw, parseOwnerBody);
    } catch {
      return null;
    }
  })();
  ownerBodies.set(key, request);
  if (ownerBodies.size > MAX_OWNER_BODIES) {
    const oldest = ownerBodies.keys().next();
    if (!oldest.done) ownerBodies.delete(oldest.value);
  }
  void request.then((settings) => {
    if (!settings && ownerBodies.get(key) === request) ownerBodies.delete(key);
  });
  return request;
}

/**
 * A tree with its publisher's record read from the body when it has to be.
 * No request when the record's description holds its lists. A body that
 * can't be read, or doesn't come within a few seconds, leaves the
 * description's lists; a late one applies at the next load.
 */
export async function withOwnerBody<T extends Tqc1Tree>(tree: T): Promise<T> {
  if (!tree.ownerRowNeedingBody) return tree;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settings = await Promise.race([
    fetchOwnerBody(tree.ownerRowNeedingBody),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), OWNER_BODY_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  return settings ? applyOwner(tree, settings) : tree;
}

/** Comments in a thread that aren't deleted. */
export async function countTqc1Comments(subject: string): Promise<number> {
  const { tree } = await loadTqc1Thread(subject);
  return tree.count;
}

/** A fetched resource read as JSON, or as base64 of it. */
function decodeWith<T>(
  raw: unknown,
  parse: (value: unknown) => T | null
): T | null {
  const direct = parse(raw);
  if (direct || typeof raw !== 'string') return direct;
  try {
    const binary = atob(raw.trim());
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

const decodeBody = (raw: unknown) => decodeWith(raw, parseBody);

type BodyVersion = {
  name: string;
  identifier: string;
  updated?: number | null;
  created?: number;
};

const versionOf = (row: Pick<BodyVersion, 'updated' | 'created'>) =>
  row.updated ?? row.created ?? null;

const bodyKey = (name: string, identifier: string, version: number) =>
  `${name.toLowerCase()}|${identifier}|${version}`;

/** Keep a body published here, so it shows before search and the node have it. */
export function rememberTqc1Body(row: BodyVersion, body: string | Tqc1Body) {
  const version = versionOf(row);
  if (version == null) return;
  const parsed = parseBody(body);
  if (parsed) bodyStore.set(bodyKey(row.name, row.identifier, version), parsed);
}

/** Hub can answer a request with `{ error }` instead of failing it. */
const isHubError = (value: unknown) =>
  !!value && typeof value === 'object' && 'error' in value;

/**
 * A comment's body, telling apart one that was read and isn't a tqc1 body
 * (null) from one that isn't here, at least not yet (undefined: the request
 * failed, or Hub answered with an error or nothing). With the row's version
 * (updated, else created), a body published or read here is used first, and
 * fetches of the same version share one request.
 */
export async function fetchTqc1BodyIfThere(
  name: string,
  identifier: string,
  version?: number | null
): Promise<Tqc1Body | null | undefined> {
  const key = version == null ? null : bodyKey(name, identifier, version);
  if (key) {
    const stored = bodyStore.get(key);
    if (stored) return stored;
    const running = bodyInflight.get(key);
    if (running) return running;
  }
  const request = (async () => {
    try {
      const raw = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        service: TQC1_SERVICE,
        name,
        identifier,
      });
      if (raw == null || raw === '' || isHubError(raw)) return undefined;
      const body = decodeBody(raw);
      if (body && key) bodyStore.set(key, body);
      return body;
    } catch {
      return undefined;
    }
  })();
  if (!key) return request;
  bodyInflight.set(key, request);
  try {
    return await request;
  } finally {
    if (bodyInflight.get(key) === request) bodyInflight.delete(key);
  }
}

/** A comment's body; null when it can't be read (yet). */
export async function fetchTqc1Body(
  name: string,
  identifier: string
): Promise<Tqc1Body | null> {
  try {
    const raw = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      service: TQC1_SERVICE,
      name,
      identifier,
    });
    return decodeBody(raw);
  } catch {
    return null;
  }
}

/**
 * Bodies of the nodes whose description says the text goes on, a few at a
 * time, by `name|identifier`. null: read, but not a tqc1 body (it never will
 * be). Left out: not here yet.
 */
export async function fetchMissingBodies(
  nodes: Tqc1Node[]
): Promise<Map<string, Tqc1Body | null>> {
  const wanted = nodes.filter((node) => node.needsBody && !node.deleted);
  const bodies = new Map<string, Tqc1Body | null>();
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const node = wanted[next];
      next += 1;
      const body = await fetchTqc1BodyIfThere(
        node.name,
        node.identifier,
        versionOf(node)
      );
      if (body !== undefined)
        bodies.set(`${node.name}|${node.identifier}`, body);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(BODY_CONCURRENCY, wanted.length) }, worker)
  );
  return bodies;
}

/** Every node of a tree, depth first. */
export function flattenTqc1(tree: Pick<Tqc1Tree, 'comments'>): Tqc1Node[] {
  const out: Tqc1Node[] = [];
  const walk = (list: Tqc1Node[]) => {
    for (const node of list) {
      out.push(node);
      walk(node.replies);
    }
  };
  walk(tree.comments);
  return out;
}

/** What a new comment answers. */
export type Tqc1Parent =
  | { kind: 'comment'; C: string; name: string }
  | { kind: 'foreign'; service: string; name: string; identifier: string };

/** The app Torq names itself as in the comments it writes (`~a:Torq~`). */
export const TORQ_APP = 'Torq';

/** The app a comment was written in, when it isn't Torq: shown as a label. */
export const otherAppOf = (node: { app?: string | null }) =>
  node.app && node.app.trim().toLowerCase() !== TORQ_APP.toLowerCase()
    ? node.app.trim()
    : undefined;

export interface PublishTqc1Input {
  subject: string;
  myName: string;
  text: string;
  /** The app it is written in; Torq unless said. */
  app?: string | null;
  parent?: Tqc1Parent | null;
  /** The subject's publisher: answered when the comment is on the subject itself. */
  subjectPublisher?: string | null;
  mentions?: string[];
  tags?: string[];
  media?: Tqc1Media[];
  /** Media resources to publish in the same request (already base64). */
  mediaResources?: Record<string, unknown>[];
  extras?: Record<string, unknown>;
  /** The payment the comment carries as a tip (the standard's section 18). */
  tip?: BodyTip | null;
  /** Called with the request, so tests and callers can publish their own way. */
  publish?: (request: Record<string, unknown>) => Promise<unknown>;
}

export interface PublishedTqc1 {
  S: string;
  C: string;
  identifier: string;
  row: Tqc1Row;
}

/** A body tip as its description token carries it. */
const descriptionTip = (
  tip: BodyTip | null | undefined
): DescriptionTip | null =>
  tip
    ? { amountText: tipAmountText(tip.amount), signature: tip.signature }
    : null;

/** A body's extras with the tip field after them, when there is a tip. */
const extrasWithTip = (
  extras: Record<string, unknown> | undefined,
  tip: BodyTip | null | undefined
) => (tip ? { ...extras, ...bodyTipField(tip) } : extras);

async function answeredKey(
  parent: Tqc1Parent | null | undefined,
  subjectPublisher: string | null | undefined
) {
  if (parent) return nameKey(parent.name);
  return subjectPublisher ? nameKey(subjectPublisher) : null;
}

async function sendPublish(
  resources: Record<string, unknown>[],
  publish?: (request: Record<string, unknown>) => Promise<unknown>
) {
  const request =
    resources.length === 1
      ? { action: 'PUBLISH_QDN_RESOURCE', ...resources[0] }
      : { action: 'PUBLISH_MULTIPLE_QDN_RESOURCES', resources };
  await (publish ? publish(request) : qortalRequest(request));
}

/** Publishes a new comment (and the thread's subject record when it has none). */
export async function publishTqc1Comment(
  input: PublishTqc1Input
): Promise<PublishedTqc1> {
  const S = await threadKey(input.subject);
  const rows = await fetchThreadRows(S).catch(() => [] as Tqc1Row[]);
  const hasRecord = rows.some((row) => row.identifier === subjectIdentifier(S));
  const C = newCommentId();
  const parent = input.parent ?? null;
  const P =
    parent?.kind === 'comment'
      ? parent.C
      : parent?.kind === 'foreign'
        ? await foreignParentKey(parent.service, parent.name, parent.identifier)
        : '0';
  const identifier = commentIdentifier(S, P, C);
  const mentionKeys = await Promise.all(
    (input.mentions || []).map((name) => nameKey(name))
  );
  const description = buildDescription({
    app: input.app === undefined ? TORQ_APP : input.app,
    answersKey: await answeredKey(parent, input.subjectPublisher),
    mentionKeys,
    tags: input.tags,
    hasMedia: Boolean(input.media?.length),
    tip: descriptionTip(input.tip),
    text: input.text,
  });
  const body = buildBody({
    text: input.text,
    parent:
      parent?.kind === 'foreign'
        ? {
            service: parent.service,
            name: parent.name,
            identifier: parent.identifier,
          }
        : undefined,
    media: input.media,
    extras: extrasWithTip(input.extras, input.tip),
  });
  const resources: Record<string, unknown>[] = [
    {
      service: TQC1_SERVICE,
      name: input.myName,
      identifier,
      data64: utf8ToBase64(body),
      description,
    },
    ...(input.mediaResources || []),
  ];
  const record = hasRecord ? null : buildSubjectRecord(input.subject, S);
  if (record) {
    resources.push({
      service: TQC1_SERVICE,
      name: input.myName,
      identifier: record.identifier,
      data64: utf8ToBase64(record.body),
      description: record.description,
    });
  }
  await sendPublish(resources, input.publish);
  const now = Date.now();
  const row: Tqc1Row = {
    name: input.myName,
    identifier,
    service: TQC1_SERVICE,
    size: listedSize(encoder.encode(body).length),
    created: now,
    updated: null,
    metadata: { description },
  };
  if (record) {
    rememberPending(S, {
      name: input.myName,
      identifier: record.identifier,
      service: TQC1_SERVICE,
      size: listedSize(encoder.encode(record.body).length),
      created: now,
      metadata: { description: record.description },
    });
  }
  rememberTqc1Body(row, body);
  rememberPending(S, row);
  return { S, C, identifier, row };
}

/** Publishes the same identifier again with new text. */
export async function editTqc1Comment(input: {
  subject: string;
  myName: string;
  identifier: string;
  created: number;
  text: string;
  app?: string | null;
  parent?: Tqc1Parent | null;
  subjectPublisher?: string | null;
  mentions?: string[];
  tags?: string[];
  media?: Tqc1Media[];
  extras?: Record<string, unknown>;
  /** The tip it carries: an edit republishes it as it was. */
  tip?: BodyTip | null;
  publish?: (request: Record<string, unknown>) => Promise<unknown>;
}): Promise<Tqc1Row> {
  const S = await threadKey(input.subject);
  if (!parseCommentIdentifier(input.identifier)) {
    throw new Error('Not a tqc1 comment');
  }
  const edited = Date.now();
  const description = buildDescription({
    app: input.app === undefined ? TORQ_APP : input.app,
    answersKey: await answeredKey(input.parent, input.subjectPublisher),
    mentionKeys: await Promise.all(
      (input.mentions || []).map((name) => nameKey(name))
    ),
    tags: input.tags,
    hasMedia: Boolean(input.media?.length),
    tip: descriptionTip(input.tip),
    text: input.text,
  });
  const body = buildBody({
    text: input.text,
    parent:
      input.parent?.kind === 'foreign'
        ? {
            service: input.parent.service,
            name: input.parent.name,
            identifier: input.parent.identifier,
          }
        : undefined,
    media: input.media,
    edited,
    extras: extrasWithTip(input.extras, input.tip),
  });
  await sendPublish(
    [
      {
        service: TQC1_SERVICE,
        name: input.myName,
        identifier: input.identifier,
        data64: utf8ToBase64(body),
        description,
      },
    ],
    input.publish
  );
  const row: Tqc1Row = {
    name: input.myName,
    identifier: input.identifier,
    service: TQC1_SERVICE,
    size: listedSize(encoder.encode(body).length),
    created: input.created,
    updated: edited,
    metadata: { description },
  };
  rememberTqc1Body(row, body);
  rememberPending(S, row);
  return row;
}

/**
 * New words for a comment already on QDN, all else kept as its writer left
 * it: the app it was written in, who it answers and who it names, where it
 * goes, its pictures and anything else in its body. So a comment written in
 * Q-Tube keeps its Q-Tube label when it is edited in Torq.
 */
export async function editTqc1CommentText(input: {
  myName: string;
  identifier: string;
  text: string;
  /** Names the new words mention; added to those it named already. */
  mentions?: string[];
  /** Hashtags of the new words; none keeps the old ones. */
  tags?: string[];
  publish?: (request: Record<string, unknown>) => Promise<unknown>;
}): Promise<Tqc1Row> {
  const id = parseCommentIdentifier(input.identifier);
  if (!id) throw new Error('Not a tqc1 comment');
  const rows = await fetchThreadRows(id.S, { fresh: true });
  const row = rows.find(
    (candidate) =>
      candidate.identifier === input.identifier &&
      candidate.name.toLowerCase() === input.myName.toLowerCase()
  );
  const old = parseDescription(row?.metadata?.description);
  if (!row || !old || old.deleted) {
    throw new Error('That comment could not be found.');
  }
  // Its body says where it goes and holds its pictures: never guess them.
  const body = await fetchTqc1BodyIfThere(
    row.name,
    row.identifier,
    versionOf(row)
  );
  if (!body) throw new Error('That comment could not be read. Try again.');
  const {
    tqc: _tqc,
    text: _text,
    parent,
    media,
    edited: _edited,
    ...extras
  } = body;
  const newKeys = await Promise.all(
    (input.mentions || []).map((name) => nameKey(name))
  );
  const mentionKeys = [...new Set([...old.mentions, ...newKeys])];
  // A tip stays as it was: its token readers find it by, and (in extras) its
  // body field. A token another writer lost comes back from the body.
  const bodyTip = readBodyTip(body);
  const tip: DescriptionTip | null = old.tip
    ? { amountText: old.tip.amountText, signature: old.tip.sigStart }
    : descriptionTip(bodyTip);
  const edited = Date.now();
  const description = buildDescription({
    app: old.app,
    answersKey: old.answers,
    mentionKeys,
    tags: input.tags?.length ? input.tags : old.tags,
    hasMedia: Boolean(media?.length),
    tip,
    text: input.text,
  });
  const newBody = buildBody({
    text: input.text,
    parent,
    media,
    edited,
    extras,
  });
  await sendPublish(
    [
      {
        service: TQC1_SERVICE,
        name: row.name,
        identifier: row.identifier,
        data64: utf8ToBase64(newBody),
        description,
      },
    ],
    input.publish
  );
  const updated: Tqc1Row = {
    ...row,
    size: listedSize(encoder.encode(newBody).length),
    updated: edited,
    metadata: { ...row.metadata, description },
  };
  rememberTqc1Body(updated, newBody);
  rememberPending(id.S, updated);
  return updated;
}

/** Publishes one byte over the comment, the way Qortal apps delete. */
export async function deleteTqc1Comment(input: {
  /** Its thread's subject; the identifier names the thread when left out. */
  subject?: string;
  myName: string;
  identifier: string;
  created: number;
  publish?: (request: Record<string, unknown>) => Promise<unknown>;
}): Promise<void> {
  const S =
    input.subject !== undefined
      ? await threadKey(input.subject)
      : parseCommentIdentifier(input.identifier)?.S;
  if (!S) throw new Error('Not a tqc1 comment');
  // Taken before sending, as for an edit: Core dates the delete when Hub
  // makes it, and signing it can take longer than the clocks may differ.
  const deleted = Date.now();
  await sendPublish(
    [
      {
        service: TQC1_SERVICE,
        name: input.myName,
        identifier: input.identifier,
        data64: DELETED_DATA64,
        description: deletedDescription(),
      },
    ],
    input.publish
  );
  rememberPending(S, {
    name: input.myName,
    identifier: input.identifier,
    service: TQC1_SERVICE,
    size: 32,
    created: input.created,
    updated: deleted,
    metadata: { description: deletedDescription() },
  });
}

/** For tests: forget every cached thread, pending comment and owner body. */
export function resetTqc1Cache() {
  threadCache.clear();
  threadInflight.clear();
  pendingRows.clear();
  bodyStore.clear();
  bodyInflight.clear();
  ownerBodies.clear();
}
