import { useId, useState, type ReactNode } from 'react';
import { useGlobal } from 'qapp-core';
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import PushPinRoundedIcon from '@mui/icons-material/PushPinRounded';
import GraphicEqRoundedIcon from '@mui/icons-material/GraphicEqRounded';
import { ImageViewer } from './ImageViewer';
import { EmbedDescription, MediaEmbedCard } from './MediaEmbedCard';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import {
  AppIcon,
  OpenButton,
  Unavailable,
  formatDate,
  openQortalLink,
  useLoaded,
} from './qappCardParts';
import { contentLinkTitle } from '../utils/contentLinks';
import { openContentLink } from '../utils/openContentLink';
import {
  loadQcvAccount,
  loadQcvFirstSeen,
  loadQcvPinned,
  loadQcvWork,
  qcvPeriods,
  type QcvAccount,
  type QcvLink,
  type QcvPeriod,
  type QcvPin,
  type QcvSavedCopy,
  type QcvWorkList,
} from '../utils/qappQcv';

/** QCV's blues: the page's in light, its lighter one in dark. */
const QCV_BLUE = '#2a56a5';
const QCV_BLUE_LIGHT = '#84aff0';

const count = (value: number) => value.toLocaleString();
const plural = (value: number, one: string, many: string) =>
  `${count(value)} ${value === 1 ? one : many}`;
const monthYear = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const shortAddress = (address: string) =>
  `${address.slice(0, 6)}…${address.slice(-4)}`;

/** QCV's own mark, drawn here: its picture on QDN may not be on the node. */
function QcvMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="14" fill={QCV_BLUE} />
      <path
        d="M18 12h20l10 10v30a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V14a2 2 0 0 1 2-2Z"
        fill="#f6f2ea"
      />
      <path d="M38 12v8a2 2 0 0 0 2 2h8Z" fill={QCV_BLUE_LIGHT} />
      <circle cx="26" cy="26" r="5" fill={QCV_BLUE} />
      <path
        d="M22 38h20M22 44h20M22 50h12"
        stroke={QCV_BLUE}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

const Role = styled('span')(({ theme }) => ({
  color: theme.palette.mode === 'dark' ? QCV_BLUE_LIGHT : QCV_BLUE,
  fontSize: 11,
  fontWeight: 750,
  letterSpacing: '0.09em',
  textTransform: 'uppercase',
}));

const Label = styled('h4')(({ theme }) => ({
  color: theme.palette.text.secondary,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: '0.08em',
  margin: 0,
  textTransform: 'uppercase',
}));

// Two by two on a phone, all in one row where they fit.
const Figures = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: 1,
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  margin: theme.spacing(1.25, 0, 0),
  overflow: 'hidden',
  borderRadius: 12,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.divider,
  '@container (min-width: 440px)': {
    gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))',
  },
  // Three fit side by side on a phone too, the blocks minted being longest.
  '&:has(> div:nth-of-type(3):last-of-type)': {
    gridTemplateColumns: '0.8fr 1.3fr 1fr',
  },
}));

function Figure({ value, label }: { value: ReactNode; label: string }) {
  return (
    <Box
      sx={{
        bgcolor: 'background.paper',
        display: 'flex',
        // The figure over its label, though a list reads the label first.
        flexDirection: 'column-reverse',
        minWidth: 0,
        px: 1.25,
        py: 1,
      }}
    >
      <Typography
        component="dt"
        noWrap
        sx={{ color: 'text.secondary', fontSize: 11.5 }}
      >
        {label}
      </Typography>
      <Typography
        component="dd"
        noWrap
        sx={{
          fontSize: 18,
          fontVariantNumeric: 'tabular-nums',
          fontWeight: 750,
          lineHeight: 1.25,
          m: 0,
        }}
      >
        {value}
      </Typography>
    </Box>
  );
}

/** Transactions over time, the busiest period the tallest. */
function Activity({ saved }: { saved: QcvSavedCopy }) {
  const { unit, periods } = qcvPeriods(saved.months, saved.at);
  const most = Math.max(...periods.map((period) => period.count));
  if (periods.length < 2 || !most) return null;
  const words = `${plural(saved.made, 'transaction', 'transactions')}${
    saved.capped ? ' or more' : ''
  }${saved.days > 1 ? ` on ${count(saved.days)} different days` : ''}`;
  const when = ({ start }: QcvPeriod) =>
    unit === 'year'
      ? String(new Date(start).getUTCFullYear())
      : monthYear(start);
  return (
    <Box sx={{ mt: 1.5 }} data-testid="qcv-activity">
      <Label>Activity</Label>
      <Typography sx={{ color: 'text.secondary', fontSize: 12.5, mt: 0.25 }}>
        {words}, as of {formatDate(saved.at)}
      </Typography>
      <Box
        role="img"
        aria-label={`Activity by ${unit}: ${words}`}
        sx={{
          alignItems: 'flex-end',
          display: 'flex',
          gap: '2px',
          height: 44,
          mt: 0.75,
        }}
      >
        {periods.map((period) => (
          <Box
            key={period.start}
            title={`${when(period)}: ${count(period.count)}`}
            sx={{
              bgcolor: (theme) =>
                period.count
                  ? theme.palette.mode === 'dark'
                    ? QCV_BLUE_LIGHT
                    : QCV_BLUE
                  : theme.palette.divider,
              borderRadius: '2px 2px 0 0',
              flex: '1 1 0',
              // A quiet period still shows as one.
              height: period.count
                ? `${Math.max(8, (period.count / most) * 100)}%`
                : '2px',
              maxWidth: 48,
              minWidth: 0,
            }}
          />
        ))}
      </Box>
      <Box
        aria-hidden
        sx={{
          borderTop: '1px solid',
          borderColor: 'divider',
          color: 'text.secondary',
          display: 'flex',
          fontSize: 11.5,
          justifyContent: 'space-between',
          pt: 0.25,
        }}
      >
        <span>{when(periods[0])}</span>
        <span>
          {unit === 'year'
            ? new Date(saved.at).getUTCFullYear()
            : monthYear(saved.at)}
        </span>
      </Box>
    </Box>
  );
}

const Chip = styled('li')(({ theme }) => ({
  alignItems: 'center',
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 999,
  display: 'flex',
  fontSize: 12.5,
  fontWeight: 600,
  gap: theme.spacing(0.75),
  maxWidth: '100%',
  minWidth: 0,
  padding: theme.spacing(0.4, 1.1, 0.4, 0.5),
  '& > span': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
}));

const CHIPS = 6;

function ChipPicture({ name }: { name: string }) {
  return (
    <QortalAvatar
      name={name}
      alt=""
      aria-hidden
      revRing={false}
      sx={{ fontSize: 10, height: 20, width: 20 }}
    />
  );
}

/** What they made: their own apps and sites, then their work in other apps. */
function Work({ work }: { work: QcvWorkList }) {
  const chips = [
    ...work.sites.map((site) => ({
      key: `${site.kind}-${site.name}`,
      icon:
        site.kind === 'app' ? (
          <ChipPicture name={site.name} />
        ) : (
          <LanguageRoundedIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
        ),
      text: `${site.name} · ${site.kind === 'app' ? 'Q-App' : 'website'}`,
    })),
    ...work.apps.map((app) => ({
      key: `work-${app.on}-${app.one}`,
      icon: app.logo ? (
        <ChipPicture name={app.logo} />
      ) : (
        <GraphicEqRoundedIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
      ),
      // Counts of only the newest publishes would be too low: none, then.
      text: work.capped
        ? `${app.many[0].toUpperCase()}${app.many.slice(1)} on ${app.on}`
        : `${plural(app.count, app.one, app.many)} on ${app.on}`,
    })),
  ];
  if (!chips.length) return null;
  // Both kinds show, however many apps they have.
  const sites = work.sites.length;
  const shownSites = Math.min(
    sites,
    Math.max(3, CHIPS - (chips.length - sites))
  );
  const shown = [
    ...chips.slice(0, shownSites),
    ...chips.slice(sites, sites + CHIPS - shownSites),
  ];
  const more = chips.length - shown.length;
  return (
    <Box sx={{ mt: 1.5 }} data-testid="qcv-work">
      <Label>Work on QDN</Label>
      <Box
        component="ul"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 0.75,
          listStyle: 'none',
          m: 0,
          mt: 0.75,
          p: 0,
        }}
      >
        {shown.map((chip) => (
          <Chip key={chip.key} title={chip.text}>
            {chip.icon}
            <span>{chip.text}</span>
          </Chip>
        ))}
        {more > 0 ? (
          <Chip sx={{ color: 'text.secondary', pl: 1.1 }}>
            <span>{count(more)} more</span>
          </Chip>
        ) : null}
      </Box>
    </Box>
  );
}

function Photo({ name, size }: { name: string; size: number }) {
  return (
    <QortalAvatar
      name={name || undefined}
      alt=""
      revRing={false}
      sx={{
        border: '3px solid',
        borderColor: 'background.paper',
        boxShadow: (theme) =>
          `0 0 0 1.5px ${alpha(
            theme.palette.mode === 'dark' ? QCV_BLUE_LIGHT : QCV_BLUE,
            0.65
          )}`,
        flexShrink: 0,
        fontSize: size / 2.6,
        height: size,
        m: '2px',
        width: size,
      }}
    >
      {(name || 'Q')[0].toUpperCase()}
    </QortalAvatar>
  );
}

/** In their own words: what they wrote about themselves in QCV. */
function About({ pin }: { pin: QcvPin }) {
  return (
    <Box
      data-testid="qcv-about"
      sx={{
        borderLeft: '3px solid',
        borderColor: (theme) =>
          alpha(
            theme.palette.mode === 'dark' ? QCV_BLUE_LIGHT : QCV_BLUE,
            0.55
          ),
        display: 'flex',
        flexDirection: 'column',
        mt: 1.25,
        pl: 1.25,
        '& [data-testid="embed-description"]': {
          color: 'text.primary',
          fontSize: 14,
          mt: 0,
        },
      }}
    >
      {/* Blank lines would take up most of the three lines a card shows. */}
      <EmbedDescription
        description={pin.about.replace(/\n+/g, '\n')}
        linkDescription
        expandable
      />
    </Box>
  );
}

/** Up to three pictures side by side; a tap opens them full screen. */
function Pictures({ pin }: { pin: QcvPin }) {
  const [open, setOpen] = useState<number | null>(null);
  const [broken, setBroken] = useState<string[]>([]);
  const pictures = pin.pictures.filter(({ url }) => !broken.includes(url));
  if (!pictures.length) return null;
  return (
    <>
      <Box
        data-testid="qcv-pictures"
        sx={{
          display: 'grid',
          gap: 0.75,
          gridAutoColumns: 'minmax(0, 1fr)',
          gridAutoFlow: 'column',
          mt: 1.5,
        }}
      >
        {pictures.map((picture, index) => (
          <ButtonBase
            key={picture.url}
            aria-label={picture.text || `Picture ${index + 1}`}
            title={picture.text || undefined}
            onClick={(event) => {
              event.stopPropagation();
              setOpen(index);
            }}
            sx={{
              aspectRatio: pictures.length === 1 ? '16 / 9' : '1 / 1',
              bgcolor: 'action.hover',
              borderRadius: '12px',
              overflow: 'hidden',
            }}
          >
            <Box
              component="img"
              src={picture.url}
              alt=""
              loading="lazy"
              // One the node doesn't have leaves its place to the others.
              onError={() => setBroken((urls) => [...urls, picture.url])}
              sx={{ height: '100%', objectFit: 'cover', width: '100%' }}
            />
          </ButtonBase>
        ))}
      </Box>
      {open !== null ? (
        <ImageViewer
          open
          images={pictures.map(({ url }) => url)}
          index={Math.min(open, pictures.length - 1)}
          authorName={pin.name}
          onClose={() => setOpen(null)}
          onIndexChange={setOpen}
        />
      ) : null}
    </>
  );
}

/** The links they chose: Qortal ones open in Hub, web ones are copied. */
function Links({ pin }: { pin: QcvPin }) {
  const { auth } = useGlobal();
  const address = (auth as { address?: string } | null)?.address;
  if (!pin.links.length) return null;
  return (
    <Box sx={{ mt: 1.5 }} data-testid="qcv-links">
      <Label>Links</Label>
      <Box
        sx={{
          display: 'grid',
          gap: 0.75,
          mt: 0.75,
          '@container (min-width: 440px)': {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          },
        }}
      >
        {pin.links.map((link) => (
          <ButtonBase
            key={link.url}
            title={contentLinkTitle(link.url)}
            onClick={(event) => {
              event.stopPropagation();
              void openContentLink(link.url, address);
            }}
            sx={{
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: '12px',
              gap: 1,
              justifyContent: 'flex-start',
              minWidth: 0,
              px: 1,
              py: 0.75,
              textAlign: 'left',
              '&:hover, &:focus-visible': { bgcolor: 'action.hover' },
            }}
          >
            {link.name ? (
              <AppIcon name={link.name} />
            ) : (
              <LanguageRoundedIcon
                sx={{ color: 'text.secondary', fontSize: 22 }}
              />
            )}
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 650 }}>
                {link.title || link.name || link.place}
              </Typography>
              <Typography noWrap sx={{ color: 'text.secondary', fontSize: 12 }}>
                {link.place}
              </Typography>
            </Box>
          </ButtonBase>
        ))}
      </Box>
    </Box>
  );
}

function CvLoading() {
  return (
    <Box
      aria-busy
      aria-label="Loading the CV"
      sx={{ alignItems: 'center', display: 'flex', gap: 1.5 }}
    >
      <Skeleton variant="circular" width={84} height={84} />
      <Box sx={{ flex: 1 }}>
        <Skeleton height={16} width="30%" />
        <Skeleton height={30} width="65%" />
        <Skeleton height={18} width="50%" />
      </Box>
    </Box>
  );
}

function CvBody({ account }: { account: QcvAccount }) {
  const saved = account.pin?.saved ?? null;
  // The saved copy answers at once; without one these take a second or two.
  const first = useLoaded<number>(
    () =>
      saved?.firstSeen
        ? Promise.resolve(saved.firstSeen)
        : loadQcvFirstSeen(account.address),
    `${account.address}:${saved?.firstSeen ?? 0}`
  );
  const read = useLoaded<QcvWorkList | null>(
    () => (saved ? Promise.resolve(null) : loadQcvWork(account.address)),
    `${account.address}:${saved ? 'saved' : 'read'}`
  );
  const work = saved?.work ?? read.value ?? null;
  const firstSeen = saved?.firstSeen || first.value || 0;
  const role = account.minterAdmin
    ? 'Minter Admin'
    : account.minter
      ? 'Minter'
      : 'Qortal account';
  const label = account.name || shortAddress(account.address);
  return (
    <>
      <Box
        sx={{ alignItems: 'center', display: 'flex', gap: 1.5, minWidth: 0 }}
      >
        <Photo name={account.name} size={84} />
        <Box sx={{ minWidth: 0 }}>
          <Role>{role}</Role>
          <Typography
            component="h3"
            title={label}
            sx={{
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: 2,
              display: '-webkit-box',
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: '-0.01em',
              lineHeight: 1.2,
              overflow: 'hidden',
              overflowWrap: 'anywhere',
            }}
          >
            {account.name ? <QortalDisplayName name={account.name} /> : label}
          </Typography>
          {firstSeen ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, mt: 0.25 }}
            >
              On Qortal since {monthYear(firstSeen)}
            </Typography>
          ) : first.loading ? (
            <Skeleton height={20} width={150} />
          ) : null}
        </Box>
      </Box>
      {account.pin?.about ? <About pin={account.pin} /> : null}
      {account.pin ? <Pictures pin={account.pin} /> : null}
      <Figures>
        <Figure value={count(account.level)} label="Level" />
        <Figure
          value={count(account.blocksMinted)}
          label={account.blocksMinted === 1 ? 'Block minted' : 'Blocks minted'}
        />
        {saved?.made ? (
          <Figure
            value={`${count(saved.made)}${saved.capped ? '+' : ''}`}
            label={saved.made === 1 ? 'Transaction' : 'Transactions'}
          />
        ) : null}
        {/* The newest publishes alone would tell too few: then, none. */}
        {work?.total && !work.capped ? (
          <Figure value={count(work.total)} label="Published" />
        ) : read.loading ? (
          <Figure value={<Skeleton width={48} />} label="Published" />
        ) : null}
      </Figures>
      {saved ? <Activity saved={saved} /> : null}
      {work ? <Work work={work} /> : null}
      {account.pin ? <Links pin={account.pin} /> : null}
    </>
  );
}

function CvCard({
  link,
  onDismiss,
}: {
  link: Extract<QcvLink, { kind: 'qcv-cv' }>;
  onDismiss?: () => void;
}) {
  const { loading, value: account } = useLoaded(
    () => loadQcvAccount(link.who),
    link.who
  );
  const pin = account?.pin;
  return (
    <MediaEmbedCard
      testId="qcv-card"
      brand="QCV"
      brandIcon={<QcvMark />}
      accent={QCV_BLUE}
      kicker="CV"
      onDismiss={onDismiss}
      footer={
        <>
          {pin?.pinnedAt ? (
            <Typography
              sx={{
                alignItems: 'center',
                color: 'text.secondary',
                display: 'flex',
                fontSize: 12.5,
                gap: 0.5,
              }}
            >
              <PushPinRoundedIcon sx={{ fontSize: 15 }} />
              Pinned {formatDate(pin.pinnedAt)}
            </Typography>
          ) : null}
          <OpenButton url={link.url} label="Open CV" />
        </>
      }
    >
      {loading ? (
        <CvLoading />
      ) : account ? (
        <CvBody account={account} />
      ) : (
        <Unavailable text="No account has this name or address on your node." />
      )}
    </MediaEmbedCard>
  );
}

const PINNED_SHOWN = 4;

function PinnedRow({ pin, link }: { pin: QcvPin; link: QcvLink }) {
  const labelId = useId();
  // In the app the link names, whatever its letters' case.
  const base = link.url.replace(/^(qortal:\/\/APP\/[^/?#]+).*$/i, '$1');
  // As QCV's own links: by address when the name would break one.
  const who =
    /[/\\?#%]/.test(pin.name) || /^\.+$/.test(pin.name)
      ? pin.address
      : pin.name;
  return (
    <ButtonBase
      aria-labelledby={labelId}
      data-testid="qcv-pinned-row"
      onClick={(event) => {
        event.stopPropagation();
        openQortalLink(`${base}/cv/${encodeURIComponent(who)}`);
      }}
      sx={{
        borderRadius: '10px',
        display: 'flex',
        gap: 1.25,
        justifyContent: 'flex-start',
        mx: -0.75,
        px: 0.75,
        py: 0.75,
        textAlign: 'left',
        '&:hover, &:focus-visible': { bgcolor: 'action.hover' },
      }}
    >
      <Photo name={pin.name} size={40} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          id={labelId}
          noWrap
          sx={{ fontSize: 14.5, fontWeight: 700 }}
        >
          <QortalDisplayName name={pin.name} />
        </Typography>
        <Typography noWrap sx={{ color: 'text.secondary', fontSize: 13 }}>
          {pin.about.replace(/\s+/g, ' ') ||
            `Pinned ${formatDate(pin.pinnedAt)}`}
        </Typography>
      </Box>
    </ButtonBase>
  );
}

function PinnedCard({
  link,
  onDismiss,
}: {
  link: Extract<QcvLink, { kind: 'qcv-pinned' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded(loadQcvPinned, 'pinned');
  return (
    <MediaEmbedCard
      testId="qcv-pinned-card"
      brand="QCV"
      brandIcon={<QcvMark />}
      accent={QCV_BLUE}
      kicker="Pinned CVs"
      onDismiss={onDismiss}
      footer={
        <>
          {value?.total ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
            >
              {count(value.total)}
              {value.more ? '+' : ''} pinned
            </Typography>
          ) : null}
          <OpenButton url={link.url} label="Open pinned CVs" />
        </>
      }
    >
      <Typography sx={{ fontSize: 17, fontWeight: 750 }}>
        People and their CVs
      </Typography>
      {loading ? (
        <CvLoading />
      ) : value?.pins.length ? (
        value.pins
          .slice(0, PINNED_SHOWN)
          .map((pin) => <PinnedRow key={pin.name} pin={pin} link={link} />)
      ) : (
        <Unavailable text="No CVs are pinned yet, or your node doesn't have them." />
      )}
    </MediaEmbedCard>
  );
}

/** Cards for QCV's links: one person's CV, and the page of pinned CVs. */
export function QcvCard({
  link,
  onDismiss,
}: {
  link: QcvLink;
  onDismiss?: () => void;
}) {
  return link.kind === 'qcv-cv' ? (
    <CvCard link={link} onDismiss={onDismiss} />
  ) : (
    <PinnedCard link={link} onDismiss={onDismiss} />
  );
}
