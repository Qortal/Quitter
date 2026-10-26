import { useCallback, useEffect, useMemo, useState } from 'react';
import { styled } from '@mui/system';
import { showError } from 'qapp-core';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { QortalAvatar } from './QortalAvatar';
import { fetchQortalAppMetadata } from '../utils/qortalAppMetadata';
import {
  openableQortalLink,
  type QortalPublishedService,
} from '../utils/qortalAppLinks';
import { copyToClipboard } from '../utils/clipboard';
import {
  claimCopiedWebLink,
  releaseCopiedWebLink,
  showCopiedWebLink,
} from '../utils/copiedLinkNotice';
import { bioAppLink, parseBioLinks } from '../utils/bioLinks';

declare const qortalRequest: (params: {
  action: string;
  qortalLink?: string;
}) => Promise<unknown>;

const BioContent = styled('span')({
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
});

const BioLink = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 600,
  cursor: 'pointer',
  textDecoration: 'underline',
  textUnderlineOffset: '2px',
  wordBreak: 'normal',
  overflowWrap: 'break-word',
  '&:hover': {
    color: theme.palette.primary.dark,
  },
}));

const AppChip = styled('span')(({ theme }) => ({
  alignItems: 'center',
  backgroundColor: theme.palette.action.hover,
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 12,
  color: theme.palette.text.primary,
  cursor: 'pointer',
  display: 'inline-flex',
  gap: 8,
  lineHeight: 1.3,
  maxWidth: '100%',
  padding: '3px 10px 3px 3px',
  transition: 'border-color 0.15s ease',
  verticalAlign: 'middle',
  whiteSpace: 'nowrap',
  '&:hover, &:focus-visible': {
    borderColor: theme.palette.primary.main,
    outline: 'none',
  },
  '& [data-bio-app-title]': {
    fontWeight: 650,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  '& [data-bio-app-kind]': {
    color: theme.palette.text.secondary,
    flexShrink: 0,
    fontSize: '0.85em',
  },
}));

/** "Website" or "Q-App", unless the title already says so. */
function kindLabel(service: QortalPublishedService, title: string) {
  if (service === 'WEBSITE') {
    return /\b(web)?site\b/i.test(title) ? null : 'Website';
  }
  return /\b(q-?)?app\b/i.test(title) ? null : 'Q-App';
}

/** A website or Q-App in a bio: its icon and title, opening in a new tab. */
function BioAppChip({
  url,
  name,
  service,
  onOpen,
}: {
  url: string;
  name: string;
  service: QortalPublishedService;
  onOpen: (event: React.SyntheticEvent) => void;
}) {
  const [title, setTitle] = useState(name);

  useEffect(() => {
    let live = true;
    setTitle(name);
    void fetchQortalAppMetadata(service, name).then((metadata) => {
      if (live && metadata?.title) setTitle(metadata.title);
    });
    return () => {
      live = false;
    };
  }, [name, service]);

  const kind = kindLabel(service, title);

  return (
    <AppChip
      role="link"
      tabIndex={0}
      title={url}
      aria-label={`Open ${title} in a new tab`}
      data-torq-bio-link="qortal"
      data-torq-bio-app={service === 'WEBSITE' ? 'website' : 'app'}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onOpen(event);
      }}
    >
      <QortalAvatar
        name={name}
        alt=""
        variant="rounded"
        revRing={false}
        sx={{
          bgcolor: 'background.paper',
          borderRadius: '8px',
          flexShrink: 0,
          fontSize: 13,
          fontWeight: 800,
          height: 28,
          width: 28,
        }}
      >
        {name[0]?.toUpperCase()}
      </QortalAvatar>
      <span data-bio-app-title="">{title}</span>
      {kind ? <span data-bio-app-kind="">{kind}</span> : null}
      <OpenInNewRoundedIcon
        aria-hidden
        sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 15 }}
      />
    </AppChip>
  );
}

interface BioTextProps {
  text: string;
}

export function BioText({ text }: BioTextProps) {
  const normalized = useMemo(
    () => text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
    [text]
  );
  const segments = useMemo(() => parseBioLinks(normalized), [normalized]);

  const openQortalLink = useCallback(async (url: string) => {
    try {
      await qortalRequest({
        action: 'OPEN_NEW_TAB',
        qortalLink: url,
      });
    } catch (error) {
      console.error('Failed to open Qortal link:', error);
      showError('Could not open Qortal link');
    }
  }, []);

  const copyHttpsLink = useCallback(async (url: string) => {
    if (!claimCopiedWebLink(url)) return;
    try {
      await copyToClipboard(url);
      showCopiedWebLink('Link copied. Open it in a web browser.');
    } catch (error) {
      releaseCopiedWebLink();
      console.error('Failed to copy link:', error);
      showError('Could not copy link');
    }
  }, []);

  const stopAndRun = useCallback(
    (event: React.SyntheticEvent, action: () => void | Promise<void>) => {
      event.preventDefault();
      event.stopPropagation();
      void action();
    },
    []
  );

  return (
    <BioContent data-torq-bio-text="">
      {segments.map((segment, index) => {
        if (segment.type === 'text') {
          return <span key={index}>{segment.value}</span>;
        }

        const isQortal = segment.type === 'qortal';
        const app = isQortal ? bioAppLink(segment.value) : null;
        if (app) {
          return (
            <BioAppChip
              key={index}
              url={segment.value}
              name={app.name}
              service={app.service}
              onOpen={(event) =>
                stopAndRun(event, () =>
                  openQortalLink(openableQortalLink(segment.value))
                )
              }
            />
          );
        }
        const activate = () =>
          isQortal
            ? openQortalLink(segment.value)
            : copyHttpsLink(segment.value);

        return (
          <BioLink
            key={index}
            role="link"
            tabIndex={0}
            title={
              isQortal ? 'Open in a new tab' : 'Copy to open in a web browser'
            }
            data-torq-bio-link={isQortal ? 'qortal' : 'https'}
            onClick={(event) => stopAndRun(event, activate)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                stopAndRun(event, activate);
              }
            }}
          >
            {segment.value}
          </BioLink>
        );
      })}
    </BioContent>
  );
}
