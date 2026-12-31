import { Fragment, type SyntheticEvent } from 'react';
import { styled } from '@mui/material/styles';
import { useGlobal } from 'qapp-core';
import { parseBioLinks } from '../utils/bioLinks';
import { contentLinkTitle } from '../utils/contentLinks';
import { openContentLink } from '../utils/openContentLink';

const Link = styled('a')(({ theme }) => ({
  color: theme.palette.primary.main,
  cursor: 'pointer',
  fontWeight: 600,
  overflowWrap: 'anywhere',
  textDecoration: 'underline',
  textDecorationThickness: '1px',
  textUnderlineOffset: '2px',
  '&:hover': { textDecorationThickness: '2px' },
  '&:focus-visible': {
    borderRadius: 2,
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

/** Plain text from another Q-App with its Qortal and web links made live. */
export function LinkedText({ text }: { text: string }) {
  const { auth } = useGlobal();
  const address = (auth as { address?: string } | null)?.address;
  const follow = (event: SyntheticEvent, url: string) => {
    event.preventDefault();
    event.stopPropagation();
    void openContentLink(url, address);
  };

  return (
    <>
      {parseBioLinks(text).map((segment, index) =>
        segment.type === 'text' ? (
          <Fragment key={index}>{segment.value}</Fragment>
        ) : (
          <Link
            key={index}
            href={segment.value}
            target="_blank"
            rel="noopener noreferrer"
            title={contentLinkTitle(segment.value)}
            onClick={(event) => follow(event, segment.value)}
          >
            {segment.value}
          </Link>
        )
      )}
    </>
  );
}
