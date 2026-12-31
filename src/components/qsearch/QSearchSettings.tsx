import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  TextField,
  Typography,
} from '@mui/material';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPOST,
  ENTITY_REV,
  ENTITY_ROOT,
} from '../../constants/qdn';
import {
  fetchHashtagResourcesPaged,
  type HashtagTrendSource,
} from '../../utils/hashtagTrends';
import {
  QSEARCH_ENTRIES_PER_BATCH,
  TORQ_APP_ENTRY_DEFAULTS,
  TORQ_APP_LINK,
  buildQSearchEntry,
  hashtagEntryInput,
  isSuggestedHashtag,
  qsearchResources,
  rankHashtagCandidates,
  torqHashtagLink,
  torqIndexPrefix,
  type HashtagCandidate,
  type QSearchEntryInput,
} from '../../utils/qsearchIndex';
import { TORQ_APP_NAME } from '../../utils/quitterCompat';

/** Enough pages to cover every tagged post Torq has had so far. */
const CANDIDATE_PAGES = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

type Operations = ReturnType<typeof useGlobal>['identifierOperations'];

/** Where Torq's hashtags are: as in Trending, posts, replies, reposts and Revs. */
async function hashtagSources(
  identifierOperations: Operations
): Promise<HashtagTrendSource[]> {
  const [posts, replies, reposts, revs] = await Promise.all([
    identifierOperations.buildSearchPrefix(ENTITY_POST, ENTITY_ROOT),
    identifierOperations.buildSearchPrefix(ENTITY_REPLY, ''),
    identifierOperations.buildSearchPrefix(ENTITY_REPOST, ''),
    identifierOperations.buildSearchPrefix(ENTITY_REV, ENTITY_ROOT),
  ]);
  const sources: HashtagTrendSource[] = [posts, replies, reposts].filter(
    (prefix): prefix is string => !!prefix
  );
  // Revs carry their #tags after `rv1;…`, so they're found anywhere.
  if (revs) sources.push({ identifier: revs, tagsAnywhere: true });
  return sources;
}

/** Links the Torq name has in this node's index (it reads it every ten minutes). */
async function fetchPublishedLinks(): Promise<Set<string>> {
  const prefix = await torqIndexPrefix();
  const response = await fetch(
    `/arbitrary/indices/${encodeURIComponent(TORQ_APP_NAME)}/${encodeURIComponent(prefix)}`
  );
  if (!response.ok) return new Set();
  const details: unknown = await response.json();
  return new Set(
    (Array.isArray(details) ? details : [])
      .map((detail) => (detail as { link?: unknown } | null)?.link)
      .filter((link): link is string => typeof link === 'string')
  );
}

function lastUsedLabel(lastUsed: number): string {
  if (!lastUsed) return '';
  const days = Math.max(0, Math.floor((Date.now() - lastUsed) / DAY_MS));
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days.toLocaleString()} days ago`;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function candidateDetail(candidate: HashtagCandidate): string {
  return [
    plural(candidate.posts, 'post', 'posts'),
    plural(candidate.people, 'person', 'people'),
    lastUsedLabel(candidate.lastUsed),
  ]
    .filter(Boolean)
    .join(' · ');
}

function StatusChip({ sent, inIndex }: { sent: boolean; inIndex: boolean }) {
  if (sent) return <Chip size="small" color="success" label="Sent" />;
  if (inIndex)
    return <Chip size="small" variant="outlined" label="In Q-Search" />;
  return null;
}

/**
 * Publishes entries that let Q-Search find Torq and its hashtag pages.
 * Settings shows it only to the account that owns the Torq name, which
 * publishes them.
 */
export default function QSearchSettings() {
  const { identifierOperations } = useGlobal();
  const [terms, setTerms] = useState(TORQ_APP_ENTRY_DEFAULTS.terms.join(', '));
  const [title, setTitle] = useState(TORQ_APP_ENTRY_DEFAULTS.title);
  const [description, setDescription] = useState(
    TORQ_APP_ENTRY_DEFAULTS.description
  );
  const [candidates, setCandidates] = useState<HashtagCandidate[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [published, setPublished] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [inIndex, ranked] = await Promise.all([
        fetchPublishedLinks().catch(() => new Set<string>()),
        hashtagSources(identifierOperations)
          .then((sources) =>
            fetchHashtagResourcesPaged(
              sources,
              undefined,
              fetch,
              CANDIDATE_PAGES
            )
          )
          .then(rankHashtagCandidates)
          .catch(() => null),
      ]);
      if (!live) return;
      setPublished(inIndex);
      setCandidates(ranked ?? []);
      // Ticked to start with: what isn't in Q-Search yet and is worth it.
      setSelected(
        new Set(
          [
            TORQ_APP_LINK,
            ...(ranked ?? [])
              .filter(isSuggestedHashtag)
              .map((candidate) => torqHashtagLink(candidate.tag)),
          ].filter((link) => !inIndex.has(link))
        )
      );
      setStatus(ranked ? 'ready' : 'error');
    })();
    return () => {
      live = false;
    };
  }, [identifierOperations]);

  const appInput: QSearchEntryInput = useMemo(
    () => ({
      link: TORQ_APP_LINK,
      terms: terms.split(','),
      title,
      description,
    }),
    [terms, title, description]
  );

  // Display order is publishing order: Torq first, then the busiest tags.
  const inputs = useMemo(
    () => [
      appInput,
      ...candidates.map((candidate) => hashtagEntryInput(candidate.tag)),
    ],
    [appInput, candidates]
  );
  const waiting = inputs.filter(
    (input) => selected.has(input.link) && !sent.has(input.link)
  );
  const batch = waiting.slice(0, QSEARCH_ENTRIES_PER_BATCH);
  // Q-Search shows a title only when there's a description too.
  const appIncomplete =
    batch.some((input) => input.link === TORQ_APP_LINK) &&
    !(
      appInput.terms.some((term) => term.trim()) &&
      title.trim() &&
      description.trim()
    );

  const toggle = (link: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(link)) next.delete(link);
      else next.add(link);
      return next;
    });

  const publish = async () => {
    if (!batch.length || busy) return;
    setBusy(true);
    try {
      const entries = await Promise.all(
        batch.map((input) => buildQSearchEntry(input))
      );
      await qortalRequest({
        action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
        resources: entries.flatMap((entry) => qsearchResources(entry)),
      });
      const links = batch.map((input) => input.link);
      setSent((current) => new Set([...current, ...links]));
      setSelected((current) => {
        const next = new Set(current);
        for (const link of links) next.delete(link);
        return next;
      });
      showSuccess(
        `Sent ${plural(links.length, 'entry', 'entries')}. Q-Search shows them within about ten minutes.`
      );
    } catch (error) {
      showError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not publish to Q-Search'
      );
    } finally {
      setBusy(false);
    }
  };

  const appSelected = selected.has(TORQ_APP_LINK);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Typography variant="body2" color="text.secondary">
        Only you see this: this account owns the Torq name. What you publish
        here lets Q-Search find Torq and its hashtag pages. Each entry is two
        publishes from the Torq name, 0.02 QORT.
      </Typography>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Checkbox
            checked={appSelected}
            onChange={() => toggle(TORQ_APP_LINK)}
            inputProps={{ 'aria-label': 'Publish the entry for Torq itself' }}
            sx={{ ml: -1 }}
          />
          <Typography fontWeight={700} sx={{ flex: 1 }}>
            Torq itself
          </Typography>
          <StatusChip
            sent={sent.has(TORQ_APP_LINK)}
            inIndex={published.has(TORQ_APP_LINK)}
          />
        </Box>
        <TextField
          size="small"
          label="Search words"
          value={terms}
          onChange={(event) => setTerms(event.target.value)}
          helperText="Separate with commas. The first counts most."
        />
        <TextField
          size="small"
          label="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          slotProps={{ htmlInput: { maxLength: 50 } }}
        />
        <TextField
          size="small"
          label="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          multiline
          slotProps={{ htmlInput: { maxLength: 120 } }}
          helperText={`${description.length}/120`}
        />
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Typography fontWeight={700}>Hashtag pages</Typography>
        <Typography variant="body2" color="text.secondary">
          Tags at least two people use. Ticked: three or more people, in three
          or more posts. A result opens the tag&apos;s page in Torq, newest
          posts first.
        </Typography>
        {status === 'loading' ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1 }}>
            <CircularProgress size={18} />
            <Typography variant="body2" color="text.secondary">
              Counting hashtags…
            </Typography>
          </Box>
        ) : null}
        {status === 'error' ? (
          <Typography variant="body2" color="error">
            Couldn&apos;t load hashtags from the node.
          </Typography>
        ) : null}
        {status === 'ready' && !candidates.length ? (
          <Typography variant="body2" color="text.secondary">
            No hashtag has two people yet.
          </Typography>
        ) : null}
        {candidates.length ? (
          <Box
            role="list"
            aria-label="Hashtag pages"
            sx={{ maxHeight: 360, overflowY: 'auto', mx: -1 }}
          >
            {candidates.map((candidate) => {
              const link = torqHashtagLink(candidate.tag);
              return (
                <Box
                  key={candidate.tag}
                  role="listitem"
                  component="label"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    px: 1,
                    cursor: 'pointer',
                  }}
                >
                  <Checkbox
                    checked={selected.has(link)}
                    onChange={() => toggle(link)}
                    size="small"
                  />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap>#{candidate.tag}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {candidateDetail(candidate)}
                    </Typography>
                  </Box>
                  <StatusChip
                    sent={sent.has(link)}
                    inIndex={published.has(link)}
                  />
                </Box>
              );
            })}
          </Box>
        ) : null}
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Button
          variant="contained"
          onClick={() => void publish()}
          disabled={
            status === 'loading' || !batch.length || busy || appIncomplete
          }
          sx={{ alignSelf: 'flex-start' }}
        >
          {status === 'loading'
            ? 'Publish'
            : busy
              ? 'Publishing…'
              : batch.length
                ? `Publish ${plural(batch.length, 'entry', 'entries')}`
                : 'Nothing to publish'}
        </Button>
        {status === 'loading' ? null : (
          <Typography variant="body2" color="text.secondary">
            {waiting.length > batch.length
              ? `${waiting.length.toLocaleString()} ticked. Up to ${QSEARCH_ENTRIES_PER_BATCH} go at a time, because Core holds 25 unconfirmed publishes per account: send the next ones after a block or two.`
              : batch.length
                ? `About ${(batch.length * 0.02).toFixed(2)} QORT. Publishing an entry again replaces it.`
                : 'Tick an entry to publish it.'}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
