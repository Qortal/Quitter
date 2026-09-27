import { useCallback, useMemo } from 'react';
import { styled } from '@mui/system';
import { showError } from 'qapp-core';
import { copyToClipboard } from '../utils/clipboard';
import {
  claimCopiedWebLink,
  releaseCopiedWebLink,
  showCopiedWebLink,
} from '../utils/copiedLinkNotice';
import { parseBioLinks } from '../utils/bioLinks';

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
