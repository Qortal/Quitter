import { useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Skeleton,
  Typography,
  useTheme,
} from '@mui/material';
import AppsRoundedIcon from '@mui/icons-material/AppsRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import { useGlobal } from 'qapp-core';
import { EmbedDescription, MediaEmbedCard } from './MediaEmbedCard';
import { HubAppRatingRow } from './HubAppRatingRow';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { ScreenshotSlider } from './ScreenshotSlider';
import { OpenButton, openQortalLink, useLoaded } from './qappCardParts';
import { contentLinkTitle } from '../utils/contentLinks';
import { loadAppPage, type AppPageDetails } from '../utils/hubAppPage';
import { openContentLink } from '../utils/openContentLink';
import type { QortalAppPageLink } from '../utils/qortalAppLinks';
import {
  fetchQortalAppMetadata,
  openQortalAppOrWebsite,
} from '../utils/qortalAppMetadata';

const SITE_ACCENT = '#12b886';
const LINK_LABELS = {
  website: 'Website',
  source: 'Source code',
  support: 'Support',
} as const;

/** The page itself, or the app in a client that can't open pages by link. */
async function openPage(link: QortalAppPageLink) {
  try {
    await openQortalAppOrWebsite(link.url);
  } catch (error) {
    console.warn('The app page could not be opened:', error);
    openQortalLink(link.openUrl);
  }
}

function WhatsNew({ page }: { page: AppPageDetails }) {
  const [open, setOpen] = useState(false);
  return (
    <Box sx={{ mt: 0.75 }}>
      <ButtonBase
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        sx={{
          borderRadius: 1,
          fontSize: 13,
          fontWeight: 650,
          gap: 0.25,
          py: 0.25,
          textAlign: 'left',
        }}
      >
        {page.version ? `What’s new in ${page.version}` : 'What’s new'}
        <ExpandMoreRoundedIcon
          sx={{
            fontSize: 20,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 160ms ease',
          }}
        />
      </ButtonBase>
      {open ? (
        <Typography
          sx={{
            color: 'text.secondary',
            fontSize: 13.5,
            lineHeight: 1.5,
            mt: 0.25,
            overflowWrap: 'anywhere',
            whiteSpace: 'pre-line',
          }}
        >
          {page.whatsNew}
        </Typography>
      ) : null}
    </Box>
  );
}

/**
 * A link to an app's or website's page in Hub's library: its screenshots to
 * slide through, what it is, what's new, its links and its rating.
 */
export function AppPageCard({
  link,
  onDismiss,
}: {
  link: QortalAppPageLink;
  onDismiss?: () => void;
}) {
  const theme = useTheme();
  const { auth } = useGlobal();
  const address = (auth as { address?: string } | null)?.address;
  const isSite = link.service === 'WEBSITE';
  const key = `${link.service}:${link.name}`;
  const metadata = useLoaded(
    () => fetchQortalAppMetadata(link.service, link.name),
    key
  );
  const { value: page } = useLoaded(
    () => loadAppPage(link.service, link.name),
    key
  );
  const title = metadata.value?.title || link.name;
  const summary = metadata.value?.description || '';
  const about = page?.about || '';
  // Many publishers start About with the same words as the description.
  const description = about.startsWith(summary)
    ? about
    : [summary, about].filter(Boolean).join('\n\n');
  const accent = isSite ? SITE_ACCENT : theme.palette.primary.main;
  const Icon = isSite ? LanguageRoundedIcon : AppsRoundedIcon;
  return (
    <MediaEmbedCard
      testId="app-page-card"
      brand={isSite ? 'Website' : 'Q-App'}
      brandIcon={<Icon sx={{ color: accent, fontSize: 20 }} />}
      accent={accent}
      kicker={metadata.value?.category || undefined}
      onDismiss={onDismiss}
      footer={
        <>
          <Button
            onClick={() => void openPage(link)}
            sx={{
              fontSize: 13,
              fontWeight: 650,
              ml: -1,
              px: 1,
              textTransform: 'none',
            }}
          >
            See its page
          </Button>
          <OpenButton
            url={link.openUrl}
            label={isSite ? 'Open website' : 'Open Q-App'}
          />
        </>
      }
    >
      <Box
        sx={{ alignItems: 'center', display: 'flex', gap: 1.5, minWidth: 0 }}
      >
        <QortalAvatar
          name={link.name}
          alt=""
          variant="rounded"
          revRing={false}
          sx={{
            borderRadius: '16px',
            flexShrink: 0,
            fontSize: 26,
            fontWeight: 800,
            height: 68,
            width: 68,
          }}
        >
          {link.name[0]?.toUpperCase()}
        </QortalAvatar>
        <Box sx={{ minWidth: 0 }}>
          {metadata.loading ? (
            <Skeleton height={28} width={160} />
          ) : (
            <Typography
              component="h3"
              sx={{
                fontSize: 19,
                fontWeight: 800,
                lineHeight: 1.25,
                overflowWrap: 'anywhere',
              }}
            >
              {title}
            </Typography>
          )}
          {title !== link.name ? (
            <Typography noWrap sx={{ color: 'text.secondary', fontSize: 13 }}>
              <QortalDisplayName name={link.name} />
            </Typography>
          ) : null}
          <HubAppRatingRow service={link.service} name={link.name} />
        </Box>
      </Box>
      {page?.shots.length ? (
        // Edge to edge, so the next screenshot shows at the card's side.
        <Box sx={{ mx: -1.75 }}>
          <ScreenshotSlider shots={page.shots} title={title} />
        </Box>
      ) : null}
      {description ? (
        <EmbedDescription
          description={description}
          linkDescription
          expandable
        />
      ) : null}
      {page?.whatsNew ? <WhatsNew page={page} /> : null}
      {page?.links.length ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 0.5 }}>
          {page.links.map(({ kind, url }) => (
            <ButtonBase
              key={kind}
              title={`${contentLinkTitle(url)}: ${url}`}
              onClick={() => void openContentLink(url, address)}
              sx={{
                borderRadius: 1,
                color: 'primary.main',
                fontSize: 13,
                fontWeight: 650,
                '&:hover': { textDecoration: 'underline' },
              }}
            >
              {LINK_LABELS[kind]}
            </ButtonBase>
          ))}
        </Box>
      ) : null}
    </MediaEmbedCard>
  );
}
