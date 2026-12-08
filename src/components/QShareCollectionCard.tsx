import { useMemo, useState, type ReactNode } from 'react';
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material';
import {
  ThemeProvider,
  alpha,
  darken,
  getContrastRatio,
  lighten,
  useTheme,
  type SxProps,
  type Theme,
} from '@mui/material/styles';
import { useAtomValue } from 'jotai';
import CollectionsBookmarkOutlinedIcon from '@mui/icons-material/CollectionsBookmarkOutlined';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import LibraryMusicOutlinedIcon from '@mui/icons-material/LibraryMusicOutlined';
import MovieOutlinedIcon from '@mui/icons-material/MovieOutlined';
import PhotoOutlinedIcon from '@mui/icons-material/PhotoOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import { ThemedAudioPlayer } from './ThemedAudioPlayer';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import {
  AppIcon,
  Byline,
  LoadingBody,
  OpenButton,
  Unavailable,
  formatDate,
  openQortalLink,
  useLoaded,
} from './qappCardParts';
import { useQdnImage } from '../hooks/useQdnImage';
import { heroWash, mixColors, readImageTint } from '../utils/coverTint';
import {
  attachmentKind,
  isVideoAttachment,
  playableAudioMime,
  type PostAttachment,
} from '../utils/qdnAttachments';
import {
  loadQShareCollection,
  loadQShareSharePreview,
  qshareFileUrl,
  type QShareSharePreview,
  type RichQAppLink,
} from '../utils/qappRichLinks';
import {
  countQShareShares,
  qshareCollectionPlace,
  qshareFolderLink,
  qshareItemCover,
  qshareShareLink,
  qshareThumbnailUrl,
  qshareTitleFromIdentifier,
  type QShareCollection,
  type QShareCollectionFolder,
  type QShareCollectionPlace,
  type QShareRef,
  type QShareSpace,
} from '../utils/qshareCollections';
import {
  UI_THEME_HUB,
  UI_THEME_WHITE,
  resolveTorqTheme,
} from '../styles/theme/theme';
import { normalizeUiTheme, uiThemeAtom } from '../state/global/settings';
import { withQuietBoundary } from './RenderBoundary';

/**
 * A Q-Share+ collection, or one of its folders, drawn in the look its owner
 * chose for it in Q-Share+ (its "space"): Music, Cinema, Library or Album,
 * or the standard card. Each look shows a few of the place's folders and
 * shares, and each opens in the app the post linked.
 */

type CollectionLink = Extract<RichQAppLink, { kind: 'qshare-collection' }>;

interface LookProps {
  link: CollectionLink;
  collection: QShareCollection;
  place: QShareCollectionPlace;
  accent: string;
}

const NARROW = '@container (max-width: 420px)';
/** Q-Share+ loads a share's own picture for a card up to this size. */
const CARD_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/** Tracks the Music look plays here; the rest are in Q-Share. */
const MAX_TRACKS = 5;
const SERIF = [
  '"Iowan Old Style"',
  '"Palatino Linotype"',
  'Palatino',
  '"Book Antiqua"',
  'Georgia',
  '"Noto Serif"',
  'serif',
].join(',');

const KICKERS: Record<QShareSpace, [collection: string, folder: string]> = {
  standard: ['Collection', 'Folder'],
  music: ['Music collection', 'Music folder'],
  cinema: ['Cinema', 'Cinema folder'],
  library: ['Library', 'Library shelf'],
  album: ['Photo album', 'Album folder'],
};

function clamp(lines: number) {
  return {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: lines,
    overflow: 'hidden',
    overflowWrap: 'anywhere',
  } as const;
}

function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`;
}

function placeFacts(place: QShareCollectionPlace): string {
  if (!place.folders.length && !place.shareCount) return 'Empty';
  return [
    place.folders.length ? plural(place.folders.length, 'folder') : '',
    place.shareCount ? plural(place.shareCount, 'share') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A steady number for a seed, so a share keeps its colours. */
function hash(seed: string): number {
  let value = 0;
  for (let i = 0; i < seed.length; i++) {
    value = (value * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return value;
}

type Entry =
  | { kind: 'folder'; key: string; folder: QShareCollectionFolder }
  | { kind: 'share'; key: string; item: QShareRef };

/** What a look shows of a place: its folders and shares, in the order the look leads with. */
function entriesOf(
  place: QShareCollectionPlace,
  lead: 'folders' | 'shares',
  max: number
): Entry[] {
  const folders: Entry[] = place.folders.map((folder) => ({
    kind: 'folder',
    key: `folder:${folder.id}`,
    folder,
  }));
  const shares: Entry[] = place.items.map((item) => ({
    kind: 'share',
    key: `share:${item.name}/${item.identifier}`,
    item,
  }));
  return (
    lead === 'folders' ? [...folders, ...shares] : [...shares, ...folders]
  ).slice(0, max);
}

function entryUrl(link: CollectionLink, entry: Entry): string {
  return entry.kind === 'folder'
    ? qshareFolderLink(link.app, link, entry.folder.id)
    : qshareShareLink(link.app, entry.item);
}

function useSharePreview(item: QShareRef | null) {
  return useLoaded<QShareSharePreview | null>(
    () =>
      item
        ? loadQShareSharePreview(item.name, item.identifier)
        : Promise.resolve(null),
    item ? `${item.name}\u0000${item.identifier}` : ''
  );
}

interface Picture {
  url: string;
  shape?: 'portrait' | 'landscape';
}

function isPicture(file: { mimeType: string; filename: string }): boolean {
  return attachmentKind(file) === 'image';
}

/** What a tile shows of a folder or share: its title and picture. */
function useEntry(collection: QShareCollection, entry: Entry) {
  const item = entry.kind === 'share' ? entry.item : null;
  const folder = entry.kind === 'folder' ? entry.folder : null;
  const { loading, value } = useSharePreview(item);
  const title = folder
    ? folder.title || 'Folder'
    : value?.title ||
      (loading || !item ? '' : qshareTitleFromIdentifier(item.identifier));
  const picture: Picture | null = folder
    ? folder.cover
      ? { url: qshareThumbnailUrl(folder.cover) }
      : null
    : item
      ? sharePicture(collection, item, value)
      : null;
  return { item, folder, preview: value, title, picture };
}

/** The owner's chosen cover, else the share's thumbnail, else a small picture of its own. */
function sharePicture(
  collection: QShareCollection,
  item: QShareRef,
  preview: QShareSharePreview | null | undefined
): Picture | null {
  const chosen = qshareItemCover(collection, item);
  if (chosen) {
    return { url: qshareThumbnailUrl(chosen.cover), shape: chosen.shape };
  }
  if (preview?.thumbnail) return { url: preview.thumbnail };
  const image = preview?.files.find(
    (file) =>
      isPicture(file) && file.size > 0 && file.size <= CARD_IMAGE_MAX_BYTES
  );
  const url = image ? qshareFileUrl(image) : null;
  return url ? { url } : null;
}

/**
 * A QDN picture laid over whatever its box already shows, which stays in
 * view while it loads and if the node can't serve it.
 */
function QdnPicture({
  url,
  fit = 'cover',
  onLoad,
  sx,
}: {
  url: string | null | undefined;
  fit?: 'cover' | 'contain';
  onLoad?: (image: HTMLImageElement) => void;
  sx?: SxProps<Theme>;
}) {
  const { src, onError } = useQdnImage(url);
  if (!src) return null;
  return (
    <Box
      component="img"
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={onError}
      onLoad={(event) => onLoad?.(event.currentTarget)}
      sx={[
        {
          display: 'block',
          height: '100%',
          inset: 0,
          objectFit: fit,
          position: 'absolute',
          width: '100%',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}

/** A tile that opens its folder or share in the linked app. */
function Tile({
  url,
  label,
  children,
  sx,
}: {
  url: string;
  label: string;
  children: ReactNode;
  sx?: SxProps<Theme>;
}) {
  return (
    <ButtonBase
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        openQortalLink(url);
      }}
      sx={[
        (theme) => ({
          alignItems: 'stretch',
          borderRadius: '10px',
          display: 'flex',
          flexDirection: 'column',
          // Tiles in a row line up at the top, whatever their titles' length.
          justifyContent: 'flex-start',
          minWidth: 0,
          textAlign: 'left',
          '&.Mui-focusVisible': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: 2,
          },
        }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </ButtonBase>
  );
}

/** Who keeps the collection, and how much is in this place. */
function MetaLine({
  link,
  collection,
  place,
  color,
}: Omit<LookProps, 'accent'> & { color?: string }) {
  // Two groups and no dots between them: a line that wraps never starts with one.
  return (
    <Box
      sx={{
        alignItems: 'center',
        color: color || 'text.secondary',
        columnGap: 1.5,
        display: 'flex',
        flexWrap: 'wrap',
        fontSize: 13,
        minWidth: 0,
        rowGap: 0.25,
      }}
    >
      <Box
        component="span"
        sx={{
          alignItems: 'center',
          display: 'inline-flex',
          gap: 0.75,
          minWidth: 0,
        }}
      >
        <QortalAvatar
          name={link.name}
          sx={{ width: 18, height: 18, fontSize: 10 }}
        />
        <Box component="span" sx={{ fontWeight: 650 }}>
          <QortalDisplayName name={link.name} />
        </Box>
        {collection.copiedFrom ? (
          <Box component="span">copied from {collection.copiedFrom.name}</Box>
        ) : null}
      </Box>
      <Box component="span">{placeFacts(place)}</Box>
    </Box>
  );
}

/** Folder titles above this place, for a folder link. */
function trailText(place: QShareCollectionPlace): string {
  return place.trail.join(' › ');
}

// ---------------------------------------------------------------------------
// Standard: the collection's cover beside its details, and a row of tiles.

function StandardTile({
  link,
  collection,
  entry,
}: {
  link: CollectionLink;
  collection: QShareCollection;
  entry: Entry;
}) {
  const { item, folder, title, picture } = useEntry(collection, entry);
  return (
    <Tile url={entryUrl(link, entry)} label={title || 'Share'}>
      <Box
        sx={{
          alignItems: 'center',
          aspectRatio: '16 / 10',
          bgcolor: 'action.hover',
          borderRadius: '10px',
          color: 'text.secondary',
          display: 'flex',
          justifyContent: 'center',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {folder ? (
          <FolderOutlinedIcon sx={{ fontSize: 28 }} />
        ) : (
          <InsertDriveFileOutlinedIcon sx={{ fontSize: 26 }} />
        )}
        <QdnPicture url={picture?.url} />
      </Box>
      <Typography
        component="span"
        sx={{
          ...clamp(2),
          fontSize: 13,
          fontWeight: 650,
          lineHeight: 1.3,
          mt: 0.75,
        }}
      >
        {title || <Skeleton width="80%" />}
      </Typography>
      <Typography
        component="span"
        noWrap
        sx={{ color: 'text.secondary', fontSize: 12 }}
      >
        {folder ? plural(countQShareShares(folder), 'share') : item?.name}
      </Typography>
    </Tile>
  );
}

function StandardLook({ link, collection, place, accent }: LookProps) {
  const entries = entriesOf(place, 'folders', 4);
  const trail = trailText(place);
  return (
    <>
      <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
        <Box
          sx={{
            alignItems: 'center',
            bgcolor: alpha(accent, 0.12),
            borderRadius: '12px',
            color: accent,
            display: 'flex',
            flexShrink: 0,
            height: 88,
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
            width: 88,
            [NARROW]: { height: 72, width: 72 },
          }}
        >
          <CollectionsBookmarkOutlinedIcon sx={{ fontSize: 34 }} />
          <QdnPicture
            url={place.cover ? qshareThumbnailUrl(place.cover) : null}
          />
        </Box>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.5,
            minWidth: 0,
          }}
        >
          {trail ? (
            <Typography noWrap sx={{ color: 'text.secondary', fontSize: 12.5 }}>
              In {trail}
            </Typography>
          ) : null}
          <MediaEmbedText
            title={place.title}
            byline={
              <Byline
                name={link.name}
                extra={[
                  collection.copiedFrom
                    ? `copied from ${collection.copiedFrom.name}`
                    : '',
                  formatDate(collection.updated),
                ]}
              />
            }
            description={place.description}
          />
        </Box>
      </Box>
      {entries.length ? (
        <Box
          data-testid="qshare-collection-tiles"
          sx={{
            display: 'grid',
            gap: 1.25,
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            mt: 1.25,
            [NARROW]: {
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            },
          }}
        >
          {entries.map((entry) => (
            <StandardTile
              key={entry.key}
              link={link}
              collection={collection}
              entry={entry}
            />
          ))}
        </Box>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Music: a hero washed in the cover's colour, album sleeves, and a player.

/** A sleeve without a picture: one of the theme's colours, the same for the same name. */
function sleeveColour(theme: Theme, seed: string): string {
  const { primary, secondary, success, warning, info, error } = theme.palette;
  const hues = [
    primary.main,
    info.main,
    success.main,
    secondary.main,
    warning.main,
    error.main,
  ];
  return darken(hues[hash(seed) % hues.length], 0.35);
}

function Sleeve({
  link,
  collection,
  entry,
}: {
  link: CollectionLink;
  collection: QShareCollection;
  entry: Entry;
}) {
  const theme = useTheme();
  const { item, folder, title, picture } = useEntry(collection, entry);
  const sub = folder
    ? folder.description || plural(countQShareShares(folder), 'share')
    : item?.name;
  return (
    <Tile url={entryUrl(link, entry)} label={title || 'Share'}>
      <Box
        sx={{
          alignItems: 'center',
          aspectRatio: '1',
          bgcolor: sleeveColour(theme, entry.key),
          borderRadius: '6px',
          boxShadow: `0 6px 16px ${alpha(theme.palette.common.black, 0.28)}`,
          color: alpha(theme.palette.common.white, 0.85),
          display: 'flex',
          justifyContent: 'center',
          overflow: 'hidden',
          position: 'relative',
          transition: 'transform 160ms ease',
          '.MuiButtonBase-root:hover > &': { transform: 'translateY(-2px)' },
          '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        }}
      >
        {folder ? (
          <FolderOutlinedIcon sx={{ fontSize: 30 }} />
        ) : (
          <LibraryMusicOutlinedIcon sx={{ fontSize: 30 }} />
        )}
        <QdnPicture url={picture?.url} />
      </Box>
      {/* Two lines: albums of one artist often start alike. */}
      <Typography
        component="span"
        sx={{
          ...clamp(2),
          fontSize: 13,
          fontWeight: 700,
          lineHeight: 1.3,
          mt: 0.75,
        }}
      >
        {title || <Skeleton width="80%" />}
      </Typography>
      <Typography
        component="span"
        noWrap
        sx={{ color: 'text.secondary', fontSize: 12 }}
      >
        {sub}
      </Typography>
    </Tile>
  );
}

/** "01 - Do I Wanna Know.mp3" plays as "Do I Wanna Know". */
function trackTitle(filename: string): string {
  return (
    filename
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/^\d{1,3}\s*[-.)]\s*/, '')
      .trim() || filename
  );
}

/** The first tracks of the place's own shares, to play right in the post. */
function MusicPlayer({
  items,
  coverUrl,
  app,
}: {
  items: QShareRef[];
  coverUrl?: string;
  app: string;
}) {
  const { value } = useLoaded<Array<QShareSharePreview | null>>(
    () =>
      Promise.all(
        items.map((item) =>
          loadQShareSharePreview(item.name, item.identifier).catch(() => null)
        )
      ),
    items.map((item) => `${item.name}\u0000${item.identifier}`).join('|')
  );
  const tracks = useMemo<PostAttachment[]>(() => {
    const out: PostAttachment[] = [];
    (value || []).forEach((preview, index) => {
      for (const file of preview?.files || []) {
        if (
          attachmentKind(file) !== 'audio' ||
          !file.name ||
          !file.identifier
        ) {
          continue;
        }
        out.push({
          name: file.name,
          service: 'FILE',
          identifier: file.identifier,
          filename: file.filename,
          mimeType: playableAudioMime(file),
          size: file.size,
          title: trackTitle(file.filename),
          shareName: items[index].name,
          shareIdentifier: items[index].identifier,
        });
      }
    });
    return out;
  }, [items, value]);
  if (!tracks.length) return null;
  const more = tracks.length - MAX_TRACKS;
  return (
    <Box
      data-testid="qshare-collection-player"
      sx={{ px: 2, pb: 2, [NARROW]: { px: 1.5, pb: 1.5 } }}
    >
      <ThemedAudioPlayer
        compact
        coverUrl={coverUrl}
        tracks={tracks.slice(0, MAX_TRACKS)}
      />
      {more > 0 ? (
        <Typography
          sx={{ color: 'text.secondary', fontSize: 12.5, mt: 0.5, pl: 1 }}
        >
          +{plural(more, 'more track')} in {app}
        </Typography>
      ) : null}
    </Box>
  );
}

function MusicLook({ link, collection, place, accent }: LookProps) {
  const theme = useTheme();
  const [tint, setTint] = useState<string | null>(null);
  const paper = theme.palette.background.paper;
  const wash = tint
    ? heroWash(tint, paper, [
        theme.palette.text.primary,
        theme.palette.text.secondary,
      ])
    : null;
  const coverUrl = place.cover ? qshareThumbnailUrl(place.cover) : undefined;
  const entries = entriesOf(place, 'folders', 4);
  // A place of one album needs no sleeve repeating the hero: its tracks say it.
  const sleeves = place.folders.length > 0 || entries.length > 1;
  const trail = trailText(place);
  return (
    <Box
      data-testid="qshare-collection-music"
      sx={{ bgcolor: 'background.paper' }}
    >
      <Box
        sx={{
          alignItems: 'flex-end',
          background: wash
            ? `linear-gradient(180deg, ${wash} 0%, ${paper} 100%)`
            : `linear-gradient(180deg, ${alpha(accent, 0.22)} 0%, ${alpha(accent, 0)} 100%)`,
          display: 'flex',
          gap: 2,
          p: 2,
          [NARROW]: { gap: 1.5, p: 1.5 },
        }}
      >
        <Box
          sx={{
            alignItems: 'center',
            bgcolor: sleeveColour(theme, `${link.name}/${link.identifier}`),
            borderRadius: '8px',
            boxShadow: `0 10px 28px ${alpha(theme.palette.common.black, 0.35)}`,
            color: alpha(theme.palette.common.white, 0.9),
            display: 'flex',
            flexShrink: 0,
            height: 132,
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
            width: 132,
            [NARROW]: { height: 96, width: 96 },
          }}
        >
          <LibraryMusicOutlinedIcon sx={{ fontSize: 44 }} />
          <QdnPicture
            url={coverUrl}
            onLoad={(image) => setTint(readImageTint(image))}
          />
        </Box>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.5,
            minWidth: 0,
          }}
        >
          {trail ? (
            <Typography
              noWrap
              sx={{
                color: 'text.secondary',
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
              }}
            >
              {trail}
            </Typography>
          ) : null}
          <Typography
            title={place.title}
            sx={{
              ...clamp(2),
              fontSize: 26,
              fontWeight: 850,
              letterSpacing: '-0.01em',
              lineHeight: 1.12,
              [NARROW]: { fontSize: 20 },
            }}
          >
            {place.title}
          </Typography>
          {place.description ? (
            <Typography
              sx={{
                ...clamp(2),
                color: 'text.secondary',
                fontSize: 13.5,
                lineHeight: 1.4,
              }}
            >
              {place.description}
            </Typography>
          ) : null}
          <MetaLine link={link} collection={collection} place={place} />
        </Box>
      </Box>
      {sleeves && entries.length ? (
        <Box
          data-testid="qshare-collection-tiles"
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            pb: 2,
            pt: 0.5,
            px: 2,
            [NARROW]: {
              gap: 1,
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              pb: 1.5,
              px: 1.5,
              '& > :nth-of-type(n+4)': { display: 'none' },
            },
          }}
        >
          {entries.map((entry) => (
            <Sleeve
              key={entry.key}
              link={link}
              collection={collection}
              entry={entry}
            />
          ))}
        </Box>
      ) : null}
      {place.items.length ? (
        <MusicPlayer
          items={place.items.slice(0, 3)}
          coverUrl={coverUrl}
          app={link.app}
        />
      ) : null}
    </Box>
  );
}

// ---------------------------------------------------------------------------
// Cinema: always a dark room, a billboard and a row of 16:9 posters.

/** Torq's own dark look in the user's theme (White has none: Hub's). */
function useCinemaTheme(): Theme {
  const outer = useTheme();
  const uiTheme = normalizeUiTheme(useAtomValue(uiThemeAtom));
  return useMemo(
    () =>
      outer.palette.mode === 'dark'
        ? outer
        : resolveTorqTheme(
            'dark',
            uiTheme === UI_THEME_WHITE ? UI_THEME_HUB : uiTheme
          ),
    [outer, uiTheme]
  );
}

/** Where a picture is missing: a dark screen, lit softly in one steady colour. */
function filmFrame(seed: string) {
  return (theme: Theme) => {
    const { secondary, info, success, warning } = theme.palette;
    const tints = [secondary.main, info.main, success.main, warning.main];
    return {
      backgroundColor: lighten(theme.palette.common.black, 0.08),
      backgroundImage: `radial-gradient(120% 110% at 50% -15%, ${alpha(tints[hash(seed) % tints.length], 0.5)}, transparent 72%)`,
    };
  };
}

/** A picture in a 16:9 frame: a vertical one stands whole on a dimmed blur of itself. */
function FramedPicture({ picture }: { picture: Picture | null }) {
  if (!picture) return null;
  if (picture.shape !== 'portrait') return <QdnPicture url={picture.url} />;
  return (
    <>
      <QdnPicture
        url={picture.url}
        sx={{ filter: 'blur(14px) brightness(0.55)', transform: 'scale(1.25)' }}
      />
      <QdnPicture url={picture.url} fit="contain" />
    </>
  );
}

function Poster({
  link,
  collection,
  entry,
}: {
  link: CollectionLink;
  collection: QShareCollection;
  entry: Entry;
}) {
  const { item, folder, preview, title, picture } = useEntry(collection, entry);
  const videos =
    preview?.files.filter((file) => isVideoAttachment(file)).length || 0;
  const sub = folder
    ? `Series · ${plural(countQShareShares(folder), 'share')}`
    : videos > 1
      ? `${videos} episodes`
      : item?.name;
  return (
    <Tile url={entryUrl(link, entry)} label={title || 'Share'}>
      <Box
        sx={[
          {
            alignItems: 'center',
            aspectRatio: '16 / 9',
            borderRadius: '8px',
            color: 'text.secondary',
            display: 'flex',
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
            transition: 'transform 160ms ease, box-shadow 160ms ease',
            '.MuiButtonBase-root:hover > &': {
              boxShadow: (theme: Theme) =>
                `0 0 0 2px ${theme.palette.text.primary}`,
            },
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          },
          filmFrame(entry.key),
        ]}
      >
        {folder ? (
          <FolderOutlinedIcon sx={{ fontSize: 28 }} />
        ) : (
          <MovieOutlinedIcon sx={{ fontSize: 28 }} />
        )}
        <FramedPicture picture={picture} />
      </Box>
      <Typography
        component="span"
        sx={{
          ...clamp(2),
          fontSize: 13,
          fontWeight: 700,
          lineHeight: 1.3,
          mt: 0.75,
        }}
      >
        {title || <Skeleton width="80%" />}
      </Typography>
      <Typography
        component="span"
        noWrap
        sx={{ color: 'text.secondary', fontSize: 12 }}
      >
        {sub}
      </Typography>
    </Tile>
  );
}

function CinemaLook({ link, collection, place }: LookProps) {
  const theme = useTheme();
  const first = place.items[0] || null;
  const { value: firstPreview } = useSharePreview(first);
  // Q-Share+'s billboard: the first film's picture, else the place's cover.
  const featured = first ? sharePicture(collection, first, firstPreview) : null;
  const backdrop =
    featured || (place.cover ? { url: qshareThumbnailUrl(place.cover) } : null);
  const entries = entriesOf(place, 'shares', 6);
  const trail = trailText(place);
  const { black, white } = theme.palette.common;
  return (
    <Box
      data-testid="qshare-collection-cinema"
      sx={{ bgcolor: 'background.default' }}
    >
      <Box
        sx={[
          {
            aspectRatio: '21 / 9',
            minHeight: 180,
            overflow: 'hidden',
            position: 'relative',
            [NARROW]: { aspectRatio: '4 / 3' },
          },
          filmFrame(`${link.name}/${link.identifier}`),
        ]}
      >
        <FramedPicture picture={backdrop} />
        <Box
          aria-hidden
          sx={{
            background: [
              `linear-gradient(90deg, ${alpha(black, 0.88)} 0%, ${alpha(black, 0.5)} 50%, ${alpha(black, 0.05)} 100%)`,
              `linear-gradient(0deg, ${alpha(black, 0.8)} 0%, ${alpha(black, 0)} 60%)`,
            ].join(','),
            inset: 0,
            position: 'absolute',
          }}
        />
        <Box
          sx={{
            bottom: 0,
            color: white,
            display: 'flex',
            flexDirection: 'column',
            gap: 0.5,
            left: 0,
            maxWidth: 460,
            p: 2,
            position: 'absolute',
            right: 0,
            [NARROW]: { p: 1.5 },
          }}
        >
          <Typography
            noWrap
            sx={{
              color: 'primary.main',
              fontSize: 11.5,
              fontWeight: 850,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
            }}
          >
            {trail || 'Now showing'}
          </Typography>
          <Typography
            title={place.title}
            sx={{
              ...clamp(2),
              fontSize: 27,
              fontWeight: 850,
              lineHeight: 1.1,
              textShadow: `0 2px 12px ${alpha(black, 0.6)}`,
              [NARROW]: { fontSize: 21 },
            }}
          >
            {place.title}
          </Typography>
          {place.description ? (
            <Typography
              sx={{
                ...clamp(2),
                color: alpha(white, 0.82),
                fontSize: 13.5,
                lineHeight: 1.4,
              }}
            >
              {place.description}
            </Typography>
          ) : null}
          <MetaLine
            link={link}
            collection={collection}
            place={place}
            color={alpha(white, 0.78)}
          />
        </Box>
      </Box>
      {entries.length ? (
        <Box
          data-testid="qshare-collection-tiles"
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            p: 2,
            [NARROW]: {
              gap: 1,
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              p: 1.5,
              '& > :nth-of-type(n+5)': { display: 'none' },
            },
          }}
        >
          {entries.map((entry) => (
            <Poster
              key={entry.key}
              link={link}
              collection={collection}
              entry={entry}
            />
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

// ---------------------------------------------------------------------------
// Library: a warm reading room, books in cloth or their covers on a shelf.

interface LibraryLookColours {
  room: string;
  lamp: string;
  ink: string;
  quiet: string;
  board: string;
  boardEdge: string;
  pages: string;
}

/** The library's colours, from the theme, warmed with its warning hue. */
function libraryColours(theme: Theme): LibraryLookColours {
  const { background, warning, text, mode, common } = theme.palette;
  let paper = common.white;
  try {
    paper = mixColors(
      background.paper,
      mode === 'dark' ? common.black : common.white,
      1
    );
  } catch {
    // A colour MUI can't take apart: the plain page.
  }
  const room = mixColors(warning.main, paper, mode === 'dark' ? 0.05 : 0.07);
  const board = mixColors(warning.main, room, mode === 'dark' ? 0.3 : 0.34);
  const paperWhite = mixColors(warning.main, common.white, 0.14);
  return {
    room,
    lamp: alpha(warning.main, 0.08),
    ink: text.primary,
    quiet: text.secondary,
    board,
    boardEdge: darken(board, 0.32),
    pages: mode === 'dark' ? mixColors(room, paperWhite, 0.3) : paperWhite,
  };
}

/** A book's cloth: one of the theme's hues taken dark, the same for the same seed. */
function bookCloth(
  theme: Theme,
  seed: string
): { cloth: string; foil: string } {
  const { primary, secondary, success, error, warning, info, common } =
    theme.palette;
  const hues = [
    primary.main,
    success.main,
    error.main,
    warning.main,
    info.main,
    secondary.main,
  ];
  const hue = hues[hash(seed) % hues.length];
  let cloth = hue;
  for (
    let amount = 0.3;
    getContrastRatio(common.white, cloth) < 9 && amount < 1;
    amount += 0.08
  ) {
    cloth = darken(hue, amount);
  }
  return { cloth, foil: lighten(warning.main, 0.65) };
}

/** A cover for a book without a picture: its title and author stamped in foil on woven cloth. */
function Cloth({
  seed,
  title,
  author,
}: {
  seed: string;
  title: string;
  author: string;
}) {
  const theme = useTheme();
  const { cloth, foil } = bookCloth(theme, seed);
  const { black, white } = theme.palette.common;
  return (
    <Box
      sx={{
        backgroundImage: [
          `linear-gradient(115deg, ${alpha(white, 0.08)}, transparent 45%, ${alpha(black, 0.16)})`,
          `repeating-linear-gradient(0deg, ${alpha(white, 0.025)} 0 1px, transparent 1px 3px)`,
          `repeating-linear-gradient(90deg, ${alpha(black, 0.04)} 0 1px, transparent 1px 3px)`,
        ].join(','),
        bgcolor: cloth,
        color: foil,
        containerType: 'inline-size',
        fontFamily: SERIF,
        inset: 0,
        position: 'absolute',
      }}
    >
      <Box
        sx={{
          alignItems: 'center',
          border: `1px solid ${alpha(foil, 0.6)}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '5cqw',
          inset: '5% 5% 5% 12%',
          overflow: 'hidden',
          padding: '10cqw 3cqw 6cqw',
          position: 'absolute',
          textAlign: 'center',
        }}
      >
        <Box
          component="span"
          sx={{
            ...clamp(5),
            fontSize: 'clamp(9px, 12cqw, 17px)',
            fontWeight: 600,
            lineHeight: 1.2,
            overflowWrap: 'break-word',
            width: '100%',
          }}
        >
          {title}
        </Box>
        <Box
          aria-hidden
          sx={{
            bgcolor: alpha(foil, 0.75),
            flexShrink: 0,
            height: '4cqw',
            minHeight: 4,
            minWidth: 4,
            transform: 'rotate(45deg)',
            width: '4cqw',
          }}
        />
        <Box
          component="span"
          sx={{
            ...clamp(1),
            flexShrink: 0,
            fontSize: 'clamp(8px, 8cqw, 12px)',
            letterSpacing: '0.04em',
            mt: 'auto',
            width: '100%',
          }}
        >
          {author}
        </Box>
      </Box>
    </Box>
  );
}

function Book({
  link,
  collection,
  entry,
  colours,
}: {
  link: CollectionLink;
  collection: QShareCollection;
  entry: Entry;
  colours: LibraryLookColours;
}) {
  const theme = useTheme();
  const { item, folder, title, picture } = useEntry(collection, entry);
  const author = folder
    ? plural(countQShareShares(folder), 'book')
    : item?.name || '';
  const { black, white } = theme.palette.common;
  return (
    <Tile
      url={entryUrl(link, entry)}
      label={title || 'Book'}
      sx={{ borderRadius: '3px' }}
    >
      <Box
        sx={{
          aspectRatio: '2 / 3',
          borderRadius: '2px 3px 3px 2px',
          boxShadow: `3px 2px 10px ${alpha(black, 0.38)}`,
          position: 'relative',
          transition: 'transform 180ms ease',
          width: 'calc(100% - 3px)',
          '.MuiButtonBase-root:hover > &': { transform: 'translateY(-4px)' },
          '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          // The block of pages, seen from the side.
          '&::after': {
            backgroundImage: `repeating-linear-gradient(to bottom, ${alpha(black, 0.1)} 0 1px, transparent 1px 3px)`,
            bgcolor: colours.pages,
            borderRadius: '0 1px 1px 0',
            bottom: 3,
            boxShadow: `inset 1px 0 1px ${alpha(black, 0.3)}`,
            content: '""',
            left: '100%',
            position: 'absolute',
            top: 3,
            width: 3,
          },
        }}
      >
        <Box
          sx={{
            borderRadius: 'inherit',
            inset: 0,
            overflow: 'hidden',
            position: 'absolute',
          }}
        >
          <Cloth seed={entry.key} title={title} author={author} />
          <QdnPicture url={picture?.url} />
          {/* The crease down the spine. */}
          <Box
            aria-hidden
            sx={{
              background: `linear-gradient(to right, ${alpha(black, 0.22)}, ${alpha(white, 0.12)} 45%, ${alpha(black, 0.2)} 80%, transparent)`,
              bottom: 0,
              left: 0,
              pointerEvents: 'none',
              position: 'absolute',
              top: 0,
              width: '9%',
            }}
          />
          {folder ? (
            <FolderOutlinedIcon
              aria-hidden
              sx={{
                bottom: 4,
                color: alpha(white, 0.85),
                fontSize: 16,
                position: 'absolute',
                right: 4,
              }}
            />
          ) : null}
        </Box>
      </Box>
    </Tile>
  );
}

function LibraryLook({ link, collection, place }: LookProps) {
  const theme = useTheme();
  const colours = useMemo(() => libraryColours(theme), [theme]);
  const entries = entriesOf(place, 'shares', 6);
  const trail = trailText(place);
  const { black } = theme.palette.common;
  return (
    <Box
      data-testid="qshare-collection-library"
      sx={{
        backgroundImage: `radial-gradient(120% 70% at 50% -10%, ${colours.lamp}, transparent 70%)`,
        bgcolor: colours.room,
        color: colours.ink,
        pt: 2.25,
        px: 2,
        [NARROW]: { pt: 1.75, px: 1.5 },
      }}
    >
      <Typography
        noWrap
        sx={{
          color: colours.quiet,
          fontFamily: SERIF,
          fontSize: 11.5,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
        }}
      >
        {trail || 'The library'}
      </Typography>
      <Typography
        title={place.title}
        sx={{
          ...clamp(2),
          fontFamily: SERIF,
          fontSize: 25,
          fontWeight: 600,
          lineHeight: 1.15,
          mt: 0.25,
          [NARROW]: { fontSize: 21 },
        }}
      >
        {place.title}
      </Typography>
      <Typography
        component="div"
        sx={{
          color: colours.quiet,
          fontFamily: SERIF,
          fontSize: 13.5,
          fontStyle: 'italic',
          mt: 0.5,
        }}
      >
        Collected by <QortalDisplayName name={link.name} />
        {collection.copiedFrom
          ? `, copied from ${collection.copiedFrom.name}`
          : ''}
        {' · '}
        {placeFacts(place)}
      </Typography>
      {place.description ? (
        <Typography
          sx={{
            ...clamp(2),
            color: colours.quiet,
            fontFamily: SERIF,
            fontSize: 14,
            lineHeight: 1.45,
            mt: 0.75,
          }}
        >
          {place.description}
        </Typography>
      ) : null}
      {entries.length ? (
        <Box
          data-testid="qshare-collection-tiles"
          sx={{
            alignItems: 'end',
            display: 'grid',
            gap: 1.75,
            gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
            mt: 2,
            px: 1,
            [NARROW]: {
              gap: 1.25,
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              px: 0.5,
              '& > :nth-of-type(n+5)': { display: 'none' },
            },
          }}
        >
          {entries.map((entry) => (
            <Book
              key={entry.key}
              link={link}
              collection={collection}
              entry={entry}
              colours={colours}
            />
          ))}
        </Box>
      ) : (
        <Typography
          sx={{
            color: colours.quiet,
            fontFamily: SERIF,
            fontStyle: 'italic',
            mt: 2,
          }}
        >
          This shelf is empty.
        </Typography>
      )}
      {/* The shelf board, edge to edge. */}
      <Box
        aria-hidden
        sx={{
          bgcolor: colours.board,
          boxShadow: `0 6px 0 ${colours.boardEdge}, 0 14px 18px ${alpha(black, 0.22)}`,
          height: 10,
          mt: entries.length ? 0 : 1.5,
          mx: -2,
          [NARROW]: { mx: -1.5 },
        }}
      />
      <Box sx={{ height: 26 }} />
    </Box>
  );
}

// ---------------------------------------------------------------------------
// Album: a title picture, then a justified wall of the shares' pictures.

const ALBUM_SHARES = 4;
const PICTURES_PER_SHARE = 2;

function WallTile({
  url,
  label,
  picture,
  tag,
  icon,
}: {
  url: string;
  label: string;
  picture: string | null;
  /** Said on the picture: a kind ("PDF") or a folder's name. */
  tag?: string;
  icon?: ReactNode;
}) {
  const [ratio, setRatio] = useState(picture ? 1.5 : 1.25);
  return (
    <Tile
      url={url}
      label={label}
      sx={{
        bgcolor: 'action.hover',
        borderRadius: '4px',
        flexBasis: `calc(var(--album-row) * ${ratio})`,
        flexGrow: ratio,
        height: 'var(--album-row)',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* A print's mount: a fine line inside the edge, waiting for its picture. */}
      <Box
        aria-hidden
        sx={{
          alignItems: 'center',
          border: 1,
          borderColor: 'divider',
          color: 'text.secondary',
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
          inset: 6,
          justifyContent: 'center',
          px: 1,
          position: 'absolute',
          textAlign: 'center',
        }}
      >
        {icon || <PhotoOutlinedIcon sx={{ fontSize: 24 }} />}
        {tag ? null : (
          <Box
            component="span"
            sx={{
              ...clamp(2),
              fontSize: 11.5,
              fontWeight: 600,
              lineHeight: 1.25,
            }}
          >
            {label}
          </Box>
        )}
      </Box>
      <QdnPicture
        url={picture}
        onLoad={(image) => {
          if (image.naturalWidth && image.naturalHeight) {
            setRatio(
              Math.min(
                2.2,
                Math.max(0.6, image.naturalWidth / image.naturalHeight)
              )
            );
          }
        }}
      />
      {tag ? (
        <Box
          component="span"
          sx={(theme) => ({
            ...clamp(1),
            bgcolor: alpha(theme.palette.common.black, 0.62),
            borderRadius: '6px',
            bottom: 6,
            color: theme.palette.common.white,
            fontSize: 11.5,
            fontWeight: 700,
            left: 6,
            maxWidth: 'calc(100% - 12px)',
            px: 0.75,
            py: 0.25,
            position: 'absolute',
          })}
        >
          {tag}
        </Box>
      ) : null}
    </Tile>
  );
}

/** One share's pictures on the wall; a share without any isn't hung. */
function AlbumShare({
  link,
  collection,
  item,
}: {
  link: CollectionLink;
  collection: QShareCollection;
  item: QShareRef;
}) {
  const { loading, value } = useSharePreview(item);
  const url = qshareShareLink(link.app, item);
  if (loading) {
    return (
      <Skeleton
        variant="rounded"
        sx={{
          flexBasis: 'calc(var(--album-row) * 1.5)',
          flexGrow: 1.5,
          height: 'var(--album-row)',
        }}
      />
    );
  }
  const title = value?.title || qshareTitleFromIdentifier(item.identifier);
  const chosen = qshareItemCover(collection, item);
  const images = (value?.files || []).filter(isPicture);
  if (chosen) {
    // The owner's cover puts a share without pictures (a PDF, say) among the photos.
    const kind =
      value && !images.length
        ? attachmentKind(value.files[0] || { mimeType: '', filename: '' })
        : '';
    return (
      <WallTile
        url={url}
        label={title}
        picture={qshareThumbnailUrl(chosen.cover)}
        tag={
          kind === 'pdf'
            ? 'PDF'
            : kind === 'audio'
              ? 'Audio'
              : kind
                ? title
                : undefined
        }
      />
    );
  }
  const small = images
    .map((file) =>
      file.size > 0 && file.size <= CARD_IMAGE_MAX_BYTES
        ? qshareFileUrl(file)
        : null
    )
    .filter((src): src is string => Boolean(src))
    .slice(0, PICTURES_PER_SHARE);
  if (small.length) {
    return (
      <>
        {small.map((src) => (
          <WallTile key={src} url={url} label={title} picture={src} />
        ))}
      </>
    );
  }
  if (value?.thumbnail) {
    return <WallTile url={url} label={title} picture={value.thumbnail} />;
  }
  // Pictures too large to fetch for a card: their mount, until opened.
  return images.length ? (
    <WallTile url={url} label={title} picture={null} />
  ) : null;
}

function AlbumLook({ link, collection, place }: LookProps) {
  const theme = useTheme();
  const cover = place.cover ? qshareThumbnailUrl(place.cover) : null;
  const trail = trailText(place);
  const { black, white } = theme.palette.common;
  const folders = place.folders.slice(0, 2);
  const shares = place.items.slice(0, ALBUM_SHARES);
  const heading = (
    <>
      <Typography
        noWrap
        sx={{
          color: cover ? alpha(white, 0.85) : 'text.secondary',
          fontSize: 11.5,
          fontWeight: 800,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
        }}
      >
        {trail || 'Photo album'}
      </Typography>
      <Typography
        title={place.title}
        sx={{
          ...clamp(2),
          fontSize: 27,
          fontWeight: 850,
          lineHeight: 1.1,
          textShadow: cover ? `0 2px 12px ${alpha(black, 0.55)}` : 'none',
          [NARROW]: { fontSize: 21 },
        }}
      >
        {place.title}
      </Typography>
    </>
  );
  return (
    <Box
      data-testid="qshare-collection-album"
      sx={{ bgcolor: 'background.paper' }}
    >
      {cover ? (
        <Box
          sx={{
            aspectRatio: '2.4 / 1',
            bgcolor: 'action.hover',
            minHeight: 150,
            overflow: 'hidden',
            position: 'relative',
            [NARROW]: { aspectRatio: '16 / 10' },
          }}
        >
          <QdnPicture url={cover} />
          <Box
            aria-hidden
            sx={{
              background: `linear-gradient(0deg, ${alpha(black, 0.75)} 0%, ${alpha(black, 0)} 65%)`,
              inset: 0,
              position: 'absolute',
            }}
          />
          <Box
            sx={{
              bottom: 0,
              color: white,
              display: 'flex',
              flexDirection: 'column',
              gap: 0.25,
              left: 0,
              p: 2,
              position: 'absolute',
              right: 0,
              [NARROW]: { p: 1.5 },
            }}
          >
            {heading}
            <MetaLine
              link={link}
              collection={collection}
              place={place}
              color={alpha(white, 0.82)}
            />
          </Box>
        </Box>
      ) : (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.25,
            pt: 2,
            px: 2,
            [NARROW]: { px: 1.5 },
          }}
        >
          {heading}
          <MetaLine link={link} collection={collection} place={place} />
        </Box>
      )}
      {place.description ? (
        <Typography
          sx={{
            ...clamp(2),
            color: 'text.secondary',
            fontSize: 13.5,
            lineHeight: 1.45,
            pt: 1.25,
            px: 2,
            [NARROW]: { px: 1.5 },
          }}
        >
          {place.description}
        </Typography>
      ) : null}
      {shares.length || folders.length ? (
        <Box
          data-testid="qshare-collection-tiles"
          sx={{
            '--album-row': '112px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '4px',
            p: 1.5,
            [NARROW]: { '--album-row': '84px', p: 1 },
            // Keeps the last row from stretching its pictures wide.
            '&::after': { content: '""', flexGrow: 10 },
          }}
        >
          {shares.map((item) => (
            <AlbumShare
              key={`${item.name}/${item.identifier}`}
              link={link}
              collection={collection}
              item={item}
            />
          ))}
          {folders.map((folder) => (
            <WallTile
              key={folder.id}
              url={qshareFolderLink(link.app, link, folder.id)}
              label={folder.title || 'Folder'}
              picture={folder.cover ? qshareThumbnailUrl(folder.cover) : null}
              tag={folder.title || 'Folder'}
              icon={<FolderOutlinedIcon sx={{ fontSize: 24 }} />}
            />
          ))}
        </Box>
      ) : (
        <Box sx={{ height: 16 }} />
      )}
    </Box>
  );
}

// ---------------------------------------------------------------------------

function QShareCollectionCardContent({
  link,
  accent,
  onDismiss,
}: {
  link: CollectionLink;
  /** Q-Share's brand colour. */
  accent: string;
  onDismiss?: () => void;
}) {
  const { loading, value: collection } = useLoaded<QShareCollection | null>(
    () => loadQShareCollection(link.name, link.identifier),
    `${link.name}:${link.identifier}`
  );
  // Only an emptied collection is a deleted one: filling it again brings it back.
  const deleted = Boolean(
    collection?.deleted &&
      !collection.items.length &&
      !collection.folders.length
  );
  const place =
    collection && !deleted
      ? qshareCollectionPlace(collection, link.folderId)
      : null;
  const space: QShareSpace =
    place && collection ? collection.space : 'standard';
  const outerTheme = useTheme();
  const cinemaTheme = useCinemaTheme();

  let media: ReactNode = null;
  let body: ReactNode;
  if (loading) {
    body = <LoadingBody />;
  } else if (!collection) {
    body = (
      <Unavailable text="This collection could not be loaded right now." />
    );
  } else if (deleted) {
    body = (
      <Unavailable
        text={`“${collection.title || 'This collection'}” was deleted. Its shares are still on QDN.`}
      />
    );
  } else if (!place) {
    body = (
      <Unavailable
        text={`This folder is no longer in “${collection.title || 'the collection'}”.`}
      />
    );
  } else {
    const props: LookProps = { link, collection, place, accent };
    if (space === 'music') media = <MusicLook {...props} />;
    else if (space === 'cinema') media = <CinemaLook {...props} />;
    else if (space === 'library') media = <LibraryLook {...props} />;
    else if (space === 'album') media = <AlbumLook {...props} />;
    else body = <StandardLook {...props} />;
  }

  // One tree for every state, so the card isn't drawn again when Cinema
  // turns it dark.
  return (
    <ThemeProvider theme={space === 'cinema' ? cinemaTheme : outerTheme}>
      <MediaEmbedCard
        testId="qshare-collection-card"
        brand={link.app}
        brandIcon={<AppIcon name={link.app} />}
        accent={accent}
        kicker={KICKERS[space][link.folderId ? 1 : 0]}
        onDismiss={onDismiss}
        media={media}
        footer={
          <>
            {/* The looks say it under their title. */}
            {place && space === 'standard' ? (
              <Typography
                sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
              >
                {placeFacts(place)}
              </Typography>
            ) : null}
            <OpenButton
              url={link.url}
              label={link.folderId ? 'Open folder' : 'Open collection'}
            />
          </>
        }
      >
        {body}
      </MediaEmbedCard>
    </ThemeProvider>
  );
}

// One that breaks hides itself, not the post around it.
export const QShareCollectionCard = withQuietBoundary(
  QShareCollectionCardContent,
  'QShareCollectionCard'
);
