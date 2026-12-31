import { Box, ButtonBase, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { MediaEmbedCard } from './MediaEmbedCard';
import { QortalAvatar } from './QortalAvatar';
import {
  AppIcon,
  LoadingBody,
  OpenButton,
  Unavailable,
  openQortalLink,
  useLoaded,
} from './qappCardParts';
import {
  loadLinqsPage,
  type LinqsBlock,
  type LinqsLink,
  type LinqsPageDetails,
  type LinqsTheme,
} from '../utils/qappLinqs';

/** Linqs' own lime. */
export const LINQS_ACCENT = '#9BCB3C';
/** Rows a card shows before "+N more". */
const SHOWN_ROWS = 4;

const FONTS: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif:
    '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace',
  rounded:
    'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Varela Round", system-ui, sans-serif',
  display:
    '"Avenir Next Condensed", "Bahnschrift", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif',
};

const RADIUS: Record<string, number> = {
  pill: 999,
  rounded: 16,
  square: 4,
  outline: 14,
  glass: 18,
  hard: 10,
  soft: 18,
};

/** A link button as the page draws it, in its own style. */
function buttonStyle(theme: LinqsTheme) {
  const base = {
    borderRadius: `${RADIUS[theme.button] ?? 14}px`,
    border: '1px solid transparent',
  };
  if (theme.button === 'outline') {
    return {
      ...base,
      background: 'transparent',
      color: theme.text,
      borderColor: theme.text,
    };
  }
  if (theme.button === 'glass') {
    return {
      ...base,
      background: alpha(theme.card, 0.14),
      color: theme.text,
      borderColor: alpha(theme.card, 0.26),
      backdropFilter: 'blur(14px)',
    };
  }
  // Below 55% the page's own text colour takes over, as Linqs does.
  const clear = theme.cardAlpha < 55;
  return {
    ...base,
    background: alpha(theme.card, theme.cardAlpha / 100),
    color: clear ? theme.text : theme.cardText,
    ...(theme.cardAlpha < 100 ? { borderColor: alpha(theme.text, 0.15) } : {}),
    ...(theme.button === 'hard'
      ? {
          borderWidth: 2,
          borderColor: theme.cardText,
          boxShadow: `4px 4px 0 ${theme.cardText}`,
        }
      : {}),
    ...(theme.button === 'soft'
      ? { boxShadow: '0 10px 24px -14px rgba(0,0,0,.5)' }
      : {}),
  };
}

function rowIcon(block: LinqsBlock): string {
  switch (block.kind) {
    case 'link':
      return block.icon;
    case 'paid':
      return block.icon || '🔒';
    case 'tip':
      return '💛';
    case 'goal':
      return '🎯';
    case 'contact':
      return '✉️';
    case 'group':
      return '👥';
    default:
      return '';
  }
}

function rowDetail(block: LinqsBlock): string {
  if (block.kind === 'paid') return `${block.price} QORT`;
  if (block.kind === 'goal') return `${block.target} QORT goal`;
  return '';
}

function PageRow({ block, theme }: { block: LinqsBlock; theme: LinqsTheme }) {
  if (block.kind === 'header') {
    return (
      <Typography
        sx={{
          color: theme.text,
          fontFamily: 'inherit',
          fontSize: 11.5,
          fontWeight: 800,
          letterSpacing: '0.08em',
          mt: 0.5,
          opacity: 0.85,
          textAlign: 'center',
          textTransform: 'uppercase',
        }}
      >
        {block.title}
      </Typography>
    );
  }
  const icon = rowIcon(block);
  const detail = rowDetail(block);
  const tip = block.kind === 'tip';
  return (
    <Box
      data-testid="linqs-row"
      sx={{
        ...buttonStyle(theme),
        ...(tip
          ? {
              background: theme.accent,
              borderColor: 'transparent',
              color: onColor(theme.accent),
            }
          : {}),
        alignItems: 'center',
        display: 'flex',
        gap: 1.25,
        minHeight: 42,
        textShadow: 'none',
        px: 1.75,
        py: 0.75,
        ...(theme.font === 'display'
          ? { textTransform: 'uppercase', letterSpacing: '0.04em' }
          : {}),
      }}
    >
      {icon ? (
        <Box component="span" aria-hidden sx={{ fontSize: 17, lineHeight: 1 }}>
          {icon}
        </Box>
      ) : null}
      <Typography
        noWrap
        sx={{
          color: 'inherit',
          flex: 1,
          fontFamily: 'inherit',
          fontSize: 14,
          fontWeight: 650,
          minWidth: 0,
          textAlign: icon || detail ? 'left' : 'center',
        }}
      >
        {block.title}
      </Typography>
      {detail ? (
        <Typography
          noWrap
          sx={{
            color: 'inherit',
            flexShrink: 0,
            fontFamily: 'inherit',
            fontSize: 12.5,
            fontWeight: 700,
            opacity: 0.8,
          }}
        >
          {detail}
        </Typography>
      ) : null}
    </Box>
  );
}

/** Dark or light text on a colour, as Linqs picks it. */
function onColor(hex: string): string {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  };
  const luminance =
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.36 ? '#111318' : '#ffffff';
}

function background(theme: LinqsTheme): string {
  const gradient = `linear-gradient(160deg, ${theme.bg} 0%, ${theme.bg2} 100%)`;
  if (!theme.image) return gradient;
  const shade = `rgba(0,0,0,${theme.dim / 100})`;
  return `linear-gradient(${shade}, ${shade}), url("${theme.image}") center / cover no-repeat, ${gradient}`;
}

/** The page itself, small: its colours, font, picture and first rows. */
function PagePreview({ page, url }: { page: LinqsPageDetails; url: string }) {
  const { theme } = page;
  const rows = page.blocks.filter((block) => block.kind !== 'header');
  const shown: LinqsBlock[] = [];
  let actions = 0;
  for (const block of page.blocks) {
    if (actions >= SHOWN_ROWS) break;
    // A heading shows only above a row that shows.
    if (block.kind !== 'header') actions += 1;
    shown.push(block);
  }
  while (shown.length && shown[shown.length - 1].kind === 'header') {
    shown.pop();
  }
  const more = rows.length - actions;
  return (
    <ButtonBase
      component="div"
      data-testid="linqs-preview"
      aria-label={`Open ${page.title} on Linqs`}
      onClick={(event) => {
        event.stopPropagation();
        openQortalLink(url);
      }}
      sx={{
        alignItems: 'stretch',
        background: background(theme),
        color: theme.text,
        display: 'flex',
        flexDirection: 'column',
        fontFamily: FONTS[theme.font] || 'inherit',
        gap: 1,
        px: { xs: 2, sm: 4 },
        py: 2.5,
        textAlign: 'center',
        width: '100%',
        // Over a picture, the name and bio keep a glow that sets them apart.
        ...(theme.image
          ? {
              textShadow:
                onColor(theme.text) === '#111318'
                  ? '0 1px 3px rgba(0,0,0,.75), 0 0 12px rgba(0,0,0,.5)'
                  : '0 1px 3px rgba(255,255,255,.8), 0 0 12px rgba(255,255,255,.55)',
            }
          : {}),
      }}
    >
      <QortalAvatar
        name={page.name}
        sx={{
          alignSelf: 'center',
          border: `2px solid ${alpha(theme.text, 0.35)}`,
          fontSize: 22,
          height: 64,
          width: 64,
        }}
      />
      <Typography
        sx={{
          color: 'inherit',
          fontFamily: 'inherit',
          fontSize: 19,
          fontWeight: theme.font === 'display' ? 900 : 750,
          lineHeight: 1.25,
          overflowWrap: 'anywhere',
          ...(theme.font === 'display' ? { textTransform: 'uppercase' } : {}),
        }}
      >
        {page.emoji ? `${page.emoji} ` : ''}
        {page.title}
      </Typography>
      {page.bio ? (
        <Typography
          sx={{
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: 3,
            color: 'inherit',
            display: '-webkit-box',
            fontFamily: 'inherit',
            fontSize: 13.5,
            lineHeight: 1.45,
            opacity: 0.85,
            overflow: 'hidden',
            overflowWrap: 'anywhere',
            whiteSpace: 'pre-line',
          }}
        >
          {page.bio}
        </Typography>
      ) : null}
      {shown.length ? (
        <Box sx={{ display: 'grid', gap: 1, mt: 0.75, textAlign: 'left' }}>
          {shown.map((block, index) => (
            <PageRow key={index} block={block} theme={theme} />
          ))}
        </Box>
      ) : null}
      {more > 0 ? (
        <Typography
          sx={{
            color: 'inherit',
            fontFamily: 'inherit',
            fontSize: 12.5,
            fontWeight: 650,
            opacity: 0.75,
          }}
        >
          +{more} more
        </Typography>
      ) : null}
    </ButtonBase>
  );
}

function footerLine(page: LinqsPageDetails): string {
  const links = page.blocks.filter((block) => block.kind === 'link').length;
  const parts = [`${links} ${links === 1 ? 'link' : 'links'}`];
  if (page.blocks.some((block) => block.kind === 'tip') && page.coins.length) {
    parts.push(
      page.coins.length === 1
        ? `Tips in ${page.coins[0]}`
        : `Tips in ${page.coins.length} coins`
    );
  }
  return parts.join(' · ');
}

export function LinqsCard({
  link,
  onDismiss,
}: {
  link: LinqsLink;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<LinqsPageDetails | null>(
    () => loadLinqsPage(link.name),
    link.name.toLowerCase()
  );
  return (
    <MediaEmbedCard
      testId="linqs-card"
      brand="Linqs"
      brandIcon={<AppIcon name="Linqs" />}
      accent={LINQS_ACCENT}
      kicker="Link in bio"
      onDismiss={onDismiss}
      media={value ? <PagePreview page={value} url={link.url} /> : undefined}
      footer={
        <>
          {value ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
            >
              {footerLine(value)}
            </Typography>
          ) : null}
          <OpenButton
            url={link.url}
            label={value === null ? 'Open Linqs' : 'Open page'}
          />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : value ? undefined : value === null ? (
        <Unavailable text={`${link.name} has no Linqs page yet.`} />
      ) : (
        <Unavailable text="This Linqs page could not be loaded right now." />
      )}
    </MediaEmbedCard>
  );
}
