import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Typography } from '@mui/material';
import { styled } from '@mui/system';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import { RevGrid } from '../revs/RevGrid';
import { revOriginOf, revViewerAtom } from '../../state/global/revs';
import { hiddenUsersAtom } from '../../state/global/settings';
import { isHiddenUser } from '../../utils/contentFilters';
import { sortRevRows } from '../../utils/revOrder';
import { searchRevRowsByHashtag, type RevRow } from '../../utils/revQdn';

type Lists = Parameters<typeof searchRevRowsByHashtag>[0];

/** Two rows of tiles until "Show all". */
const FIRST_TILES = 6;

const Section = styled('section')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1),
}));

const Heading = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: theme.spacing(1),
  padding: theme.spacing(0, 2),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0, 1.5),
  },
}));

/**
 * Revs whose captions carry the searched #tag, above the posts that do.
 * Shows nothing until there is at least one.
 */
export function HashtagRevs({ tag }: { tag: string }) {
  const { auth, lists, identifierOperations } = useGlobal();
  // Read through refs, so a new lists object does not search again.
  const listsRef = useRef(lists);
  listsRef.current = lists;
  const operationsRef = useRef(identifierOperations);
  operationsRef.current = identifierOperations;
  const ready = Boolean(lists && identifierOperations?.buildSearchPrefix);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  const setViewer = useSetAtom(revViewerAtom);
  const [found, setFound] = useState<{ tag: string; rows: RevRow[] } | null>(
    null
  );
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
    const operations = operationsRef.current;
    if (!tag || !ready || !operations) return;
    let cancelled = false;
    searchRevRowsByHashtag(
      listsRef.current as unknown as Lists,
      operations,
      tag
    )
      .then((rows) => {
        if (!cancelled) setFound({ tag, rows });
      })
      .catch(() => {
        // Posts still show; Revs are a bonus here.
        if (!cancelled) setFound({ tag, rows: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [tag, ready]);

  const rows = useMemo(
    () =>
      found?.tag === tag
        ? found.rows.filter((row) => !isHiddenUser(row.name, hiddenUsers))
        : [],
    [found, tag, hiddenUsers]
  );

  // Plays everyone's tagged Revs, each person's oldest first, starting with
  // whoever was tapped.
  const play = useCallback(
    (row: RevRow, from: HTMLElement, sheet?: 'replies' | 'likes') => {
      const byName = new Map<string, RevRow[]>();
      for (const each of rows) {
        const revs = byName.get(each.name) ?? [];
        revs.push(each);
        byName.set(each.name, revs);
      }
      setViewer({
        people: [...byName].map(([name, revs]) => ({
          name,
          revs: sortRevRows(revs, 'oldest'),
        })),
        startName: row.name,
        startIdentifier: row.identifier,
        origin: revOriginOf(from),
        // Ready to reply to someone else's.
        ...(sheet && {
          openSheet: {
            tab: sheet,
            focus: sheet === 'replies' && row.name !== auth?.name,
          },
        }),
      });
    },
    [rows, setViewer, auth?.name]
  );
  const open = useCallback(
    (row: RevRow, from: HTMLElement) => play(row, from),
    [play]
  );

  if (!rows.length) return null;
  const shown = expanded ? rows : rows.slice(0, FIRST_TILES);

  return (
    <Section data-testid="hashtag-revs" aria-label={`Revs tagged #${tag}`}>
      <Heading>
        <Typography variant="subtitle1" component="h2" fontWeight={800}>
          Revs
        </Typography>
        {rows.length > FIRST_TILES ? (
          <Button
            size="small"
            onClick={() => setExpanded((value) => !value)}
            sx={{ borderRadius: 999, fontWeight: 700 }}
          >
            {expanded ? 'Show fewer' : `Show all ${rows.length}`}
          </Button>
        ) : null}
      </Heading>
      <RevGrid rows={shown} onOpen={open} onOpenSheet={play} showAuthor warm />
    </Section>
  );
}
