import {
  useEffect,
  useState,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';
import { alpha, styled, useTheme } from '@mui/material/styles';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { fetchQortalAppMetadata } from '../utils/qortalAppMetadata';
import {
  fetchWidgetTitle,
  openWidgetPage,
  type MentionService,
} from '../utils/appMentions';

/**
 * The title a Q-App, website or widget was published with, or its name
 * meanwhile.
 */
export function useQortalAppTitle(
  service: MentionService,
  name: string,
  identifier?: string
): string {
  const [title, setTitle] = useState(name);
  useEffect(() => {
    let live = true;
    setTitle(name);
    const lookup =
      service === 'WIDGET'
        ? fetchWidgetTitle(name, identifier || '')
        : fetchQortalAppMetadata(service, name).then(
            (metadata) => metadata?.title || null
          );
    void lookup
      .then((found) => {
        if (live && found) setTitle(found);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [identifier, name, service]);
  return title;
}

/** "Website", "Widget" or "Q-App", unless the title already says so. */
export function appKindLabel(service: MentionService, title: string) {
  if (service === 'WEBSITE') {
    return /\b(web)?site\b/i.test(title) ? null : 'Website';
  }
  if (service === 'WIDGET') {
    return /\bwidget\b/i.test(title) ? null : 'Widget';
  }
  return /\b(q-?)?app\b/i.test(title) ? null : 'Q-App';
}

const INLINE_TITLE_MAX = 32;

function clipTitle(title: string) {
  return title.length > INLINE_TITLE_MAX
    ? `${title.slice(0, INLINE_TITLE_MAX - 1).trimEnd()}…`
    : title;
}

// Sized in em so the picture keeps to the line the text is set in.
// overflow: hidden puts its baseline at its bottom edge, so the offset below
// sets the picture just under the text's baseline, as an emoji sits.
const InlinePicture = styled('span')({
  display: 'inline-block',
  height: '1.15em',
  lineHeight: 0,
  marginRight: '0.22em',
  overflow: 'hidden',
  verticalAlign: '-0.2em',
  width: '1.15em',
  '& > .MuiAvatar-root': {
    display: 'flex',
  },
});

const MentionText = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  cursor: 'pointer',
  fontWeight: 600,
  transition: 'color 0.2s ease',
  whiteSpace: 'nowrap',
  '&:hover [data-mention-name]': {
    textDecoration: 'underline',
  },
  '&:hover': {
    color: theme.palette.primary.dark,
  },
}));

/**
 * @name in a post: their picture in place of the @, then their name, in
 * the run of the text.
 */
export function InlineMention({
  name,
  onClick,
}: {
  name: string;
  onClick?: (event: MouseEvent) => void;
}) {
  return (
    <MentionText
      data-post-control=""
      data-torq-mention={name}
      role="link"
      aria-label={`@${name}`}
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onClick?.(event as unknown as MouseEvent);
        }
      }}
    >
      <InlinePicture aria-hidden>
        <QortalAvatar
          name={name}
          alt=""
          revRing={false}
          sx={{
            fontSize: '0.62em',
            fontWeight: 800,
            height: '100%',
            width: '100%',
          }}
        >
          {name[0]?.toUpperCase()}
        </QortalAvatar>
      </InlinePicture>
      <span data-mention-name="">
        <QortalDisplayName name={name} />
      </span>
    </MentionText>
  );
}

const AppText = styled('span')(({ theme }) => ({
  backgroundColor: alpha(theme.palette.primary.main, 0.09),
  borderRadius: 6,
  boxDecorationBreak: 'clone',
  color: theme.palette.primary.main,
  cursor: 'pointer',
  fontWeight: 650,
  padding: '0.08em 0.38em 0.08em 0.16em',
  transition: 'background-color 0.15s ease',
  whiteSpace: 'nowrap',
  WebkitBoxDecorationBreak: 'clone',
  '&:hover, &:focus-visible': {
    backgroundColor: alpha(theme.palette.primary.main, 0.18),
    outline: 'none',
  },
}));

/**
 * A Q-App or website named in a post: its icon and title, read as part of
 * the sentence, opening the app on a tap.
 */
export function InlineAppChip({
  url,
  name,
  service,
  identifier,
  onOpen,
}: {
  url: string;
  name: string;
  service: MentionService;
  /** A widget's APP identifier. */
  identifier?: string;
  onOpen: (event: SyntheticEvent) => void;
}) {
  const theme = useTheme();
  const title = useQortalAppTitle(service, name, identifier);
  const kind = appKindLabel(service, title) || '';
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  // A widget opens its page in Hub, where it can be added to Home; a Q-App
  // or website opens itself.
  const open = (event: SyntheticEvent) => {
    if (service !== 'WIDGET' || !identifier) {
      onOpen(event);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void openWidgetPage(name, identifier, url).catch((error) =>
      console.error('Failed to open widget:', error)
    );
  };
  return (
    <AppText
      role="link"
      tabIndex={0}
      title={kind ? `${title} · ${kind}` : title}
      aria-label={`Open ${title}${kind ? `, ${kind}` : ''}`}
      data-post-control=""
      data-post-link=""
      data-torq-inline-app={service.toLowerCase()}
      data-url={url}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onContextMenu={stop}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') open(event);
      }}
    >
      <InlinePicture aria-hidden sx={{ marginRight: '0.28em' }}>
        <QortalAvatar
          name={name}
          alt=""
          variant="rounded"
          revRing={false}
          sx={{
            bgcolor: alpha(theme.palette.primary.main, 0.28),
            borderRadius: '0.3em',
            color: theme.palette.primary.main,
            fontSize: '0.62em',
            fontWeight: 800,
            height: '100%',
            width: '100%',
          }}
        >
          {name[0]?.toUpperCase()}
        </QortalAvatar>
      </InlinePicture>
      {clipTitle(title)}
    </AppText>
  );
}
