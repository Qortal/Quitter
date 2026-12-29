import { useMemo, useRef } from 'react';
import { Avatar, Box, Skeleton, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { EmbedDescription, MediaEmbedCard } from '../MediaEmbedCard';
import { QortalAvatar } from '../QortalAvatar';
import { usePostImageUrls } from '../../hooks/usePostImageUrls';
import type { QTubeShareLink } from '../../utils/qtubeShareLinks';
import {
  loadPersonByName,
  loadPersonDoc,
  type PersonInfo,
} from '../../utils/qtubeShareData';
import { QTUBE_RED } from './QTubeReactions';
import {
  FooterRow,
  MissingNote,
  OpenAppButton,
  appBrand,
  useLoaded,
  useNearScreen,
} from './QTubeCardParts';

type PersonLink = Extract<QTubeShareLink, { kind: 'person' }>;

/** "Matt Damon" → "MD". */
export function personInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1
      ? `${words[0][0]}${words[words.length - 1][0]}`
      : (words[0] || '?').slice(0, 2);
  return letters.toUpperCase();
}

function PersonPhoto({
  person,
  fallbackName,
}: {
  person: PersonInfo | null;
  fallbackName: string;
}) {
  const theme = useTheme();
  const sources = useMemo(
    () => (person?.photo ? [person.photo] : []),
    [person?.photo]
  );
  const photo = usePostImageUrls(sources)[0];
  const sx = {
    bgcolor: alpha(QTUBE_RED, theme.palette.mode === 'dark' ? 0.3 : 0.16),
    boxShadow: `0 0 0 3px ${theme.palette.background.paper}, 0 0 0 5px ${alpha(QTUBE_RED, 0.7)}`,
    color: theme.palette.text.primary,
    flexShrink: 0,
    fontSize: 26,
    fontWeight: 800,
    height: 76,
    ml: 0.5,
    width: 76,
    '@container (max-width: 420px)': { fontSize: 22, height: 64, width: 64 },
  };
  const initials = personInitials(person?.displayName || fallbackName);
  if (!person) {
    return <Skeleton variant="circular" sx={{ ...sx, boxShadow: 'none' }} />;
  }
  if (photo) {
    return <Avatar src={photo} alt={person.displayName} sx={sx} />;
  }
  if (person.avatarName) {
    return (
      <QortalAvatar
        name={person.avatarName}
        alt={person.displayName}
        preferOriginal
        revRing={false}
        sx={sx}
      >
        {initials}
      </QortalAvatar>
    );
  }
  return (
    <Avatar alt={person.displayName} sx={sx}>
      {initials}
    </Avatar>
  );
}

/**
 * Someone in films and series on Q-Tube: their photo, name and bio, and a
 * button to see what they're in. No comments.
 */
export function QTubePersonCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: PersonLink;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const fallbackName = link.person || '';
  const loaded = useLoaded<PersonInfo>(link.url, near, () =>
    link.doc
      ? loadPersonDoc(link.doc.name, link.doc.identifier)
      : loadPersonByName(link.person || '')
  );
  const person = loaded?.status === 'ok' ? loaded.data : null;
  const brand = appBrand(link.app);
  const gone = loaded !== null && loaded.status !== 'ok';
  const name = person?.displayName || fallbackName;

  return (
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-person-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker="Person"
        onDismiss={onDismiss}
        footer={
          <FooterRow>
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="See films and series on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        {gone ? (
          <>
            {name ? (
              <Typography sx={{ fontSize: 17, fontWeight: 750 }}>
                {name}
              </Typography>
            ) : null}
            <MissingNote>
              This person’s page was removed, or it isn’t on QDN.
            </MissingNote>
          </>
        ) : (
          <>
            <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.75 }}>
              <PersonPhoto
                person={loaded ? person : null}
                fallbackName={fallbackName}
              />
              <Box sx={{ minWidth: 0 }}>
                {name ? (
                  <Typography
                    sx={{
                      fontSize: 19,
                      fontWeight: 800,
                      lineHeight: 1.25,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {name}
                  </Typography>
                ) : (
                  <Skeleton height={26} width={150} />
                )}
                <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>
                  In films and series on {link.app}
                </Typography>
              </Box>
            </Box>
            {!loaded ? (
              <>
                <Skeleton height={18} width="94%" />
                <Skeleton height={18} width="70%" />
              </>
            ) : person?.bio ? (
              <EmbedDescription
                description={person.bio}
                linkDescription={false}
                expandable
              />
            ) : null}
          </>
        )}
      </MediaEmbedCard>
    </Box>
  );
}
