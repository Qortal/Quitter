import { Box, Typography } from '@mui/material';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import { QortalAvatar } from './QortalAvatar';
import {
  AppIcon,
  Byline,
  LoadingBody,
  OpenButton,
  Unavailable,
  useLoaded,
} from './qappCardParts';
import {
  loadNameComesWith,
  loadQortalName,
  type QortalNameDetails,
} from '../utils/qappRichLinks';
import {
  QORTAL_WORLD_BIOMES,
  QORTAL_WORLD_VENUES,
  loadQortalWorldArea,
  loadQortalWorldVenueApps,
  type QortalWorldArea,
  type QortalWorldLink,
} from '../utils/qappQortalWorld';

const WORLD_ACCENT = '#2E8FD0';
const BRAND = 'Qortal World';

/** Where a few trees stand on the drawn island, by how wooded it is. */
const TREES = [
  [150, 126],
  [430, 122],
  [205, 112],
  [395, 108],
  [250, 136],
  [360, 138],
  [180, 140],
  [420, 142],
];

/** The island: sea, sand, cliff and grass in its landscape's colours. */
function IslandScene({
  area,
  icon,
  name,
}: {
  area: QortalWorldArea | null;
  /** A venue's sign instead of an owner's picture. */
  icon?: string;
  name?: string;
}) {
  const biome = QORTAL_WORLD_BIOMES[area?.biome || 'meadow'];
  const trees = Math.round(Math.min(TREES.length, 3 * biome.trees));
  const flags = (area?.palette || []).slice(0, 3);
  return (
    <Box
      data-testid="qworld-scene"
      sx={{
        background:
          'linear-gradient(180deg, #9fd8f2 0%, #5fb3e0 55%, #2a78b4 100%)',
        height: 150,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* The island keeps its shape at any width, sitting on the sea's floor. */}
      <svg
        viewBox="0 70 600 104"
        preserveAspectRatio="xMidYMax meet"
        width="100%"
        height="100%"
        aria-hidden
        style={{ bottom: 0, display: 'block', left: 0, position: 'absolute' }}
      >
        <ellipse
          cx="300"
          cy="138"
          rx="215"
          ry="34"
          fill="#ffffff"
          opacity="0.18"
        />
        <ellipse cx="300" cy="132" rx="196" ry="30" fill={biome.sand} />
        <ellipse cx="300" cy="124" rx="170" ry="27" fill={biome.cliff} />
        <ellipse cx="300" cy="117" rx="164" ry="24" fill={biome.grass} />
        {TREES.slice(0, trees).map(([x, y], index) => (
          <g key={index}>
            <rect
              x={x - 2}
              y={y - 4}
              width="4"
              height="10"
              fill={biome.cliff}
            />
            <circle cx={x} cy={y - 10} r="11" fill={biome.tree} />
          </g>
        ))}
        {flags.map((color, index) => {
          // Beside the picture in the middle, not behind it.
          const x = [228, 372, 478][index];
          return (
            <g key={color + index}>
              <rect x={x - 1} y="84" width="2.5" height="32" fill="#5b4a3a" />
              <path d={`M${x + 1.5} 85 l22 6 l-22 6 z`} fill={color} />
            </g>
          );
        })}
      </svg>
      <Box
        sx={{
          left: '50%',
          position: 'absolute',
          top: 14,
          transform: 'translateX(-50%)',
        }}
      >
        {icon ? (
          <Box
            aria-hidden
            sx={{
              alignItems: 'center',
              bgcolor: 'rgba(255,255,255,0.92)',
              borderRadius: '50%',
              boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
              display: 'flex',
              fontSize: 34,
              height: 64,
              justifyContent: 'center',
              width: 64,
            }}
          >
            {icon}
          </Box>
        ) : name ? (
          <QortalAvatar
            name={name}
            sx={{
              border: '3px solid #fff',
              boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
              fontSize: 24,
              height: 64,
              width: 64,
            }}
          />
        ) : null}
      </Box>
    </Box>
  );
}

function Facts({ items }: { items: string[] }) {
  const shown = items.filter(Boolean);
  return shown.length ? (
    <Typography
      sx={{ color: 'text.secondary', fontSize: 12.5, fontWeight: 600, mt: 0.5 }}
    >
      {shown.join(' · ')}
    </Typography>
  ) : null;
}

/** "a website, 3 videos and a song" */
function listWords(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

type IslandDetails = {
  owner: QortalNameDetails | null;
  area: QortalWorldArea | null;
  buildings: string[];
};

function IslandCard({
  link,
  onDismiss,
}: {
  link: Extract<QortalWorldLink, { kind: 'qworld-island' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<IslandDetails>(async () => {
    const [owner, area, buildings] = await Promise.all([
      loadQortalName(link.name),
      loadQortalWorldArea(link.name).catch(() => null),
      loadNameComesWith(link.name).catch(() => [] as string[]),
    ]);
    return { owner, area, buildings };
  }, link.name.toLowerCase());
  const name = value?.owner?.name || link.name;
  const area = value?.area || null;
  const unknown = value !== undefined && value.owner === null;
  return (
    <MediaEmbedCard
      testId="qworld-island-card"
      brand={BRAND}
      brandIcon={<AppIcon name={BRAND} />}
      accent={WORLD_ACCENT}
      kicker="Island"
      onDismiss={onDismiss}
      media={
        unknown ? undefined : (
          <IslandScene area={area} name={value ? name : undefined} />
        )
      }
      footer={<OpenButton url={link.url} label="Visit island" />}
    >
      {loading ? (
        <LoadingBody />
      ) : unknown ? (
        <Unavailable text={`${link.name} is not a registered Qortal name.`} />
      ) : (
        <>
          <MediaEmbedText
            title={`${name}’s island`}
            byline={<Byline name={name} />}
            description={[area?.greet || area?.banner, area?.line]
              .filter(Boolean)
              .join('\n')}
          />
          <Facts
            items={[
              area?.biome ? QORTAL_WORLD_BIOMES[area.biome].label : '',
              value?.buildings.length
                ? `Built from ${listWords(value.buildings)}`
                : '',
              area?.guestbook ? 'Guestbook open' : '',
            ]}
          />
        </>
      )}
    </MediaEmbedCard>
  );
}

function VenueCard({
  link,
  onDismiss,
}: {
  link: Extract<QortalWorldLink, { kind: 'qworld-venue' }>;
  onDismiss?: () => void;
}) {
  const venue = QORTAL_WORLD_VENUES[link.venue];
  const { value: apps } = useLoaded(
    () => loadQortalWorldVenueApps(link.venue),
    link.venue
  );
  return (
    <MediaEmbedCard
      testId="qworld-venue-card"
      brand={BRAND}
      brandIcon={<AppIcon name={BRAND} />}
      accent={WORLD_ACCENT}
      kicker="Place"
      onDismiss={onDismiss}
      media={<IslandScene area={null} icon={venue.icon} />}
      footer={
        <OpenButton
          url={link.url}
          label={`Visit the ${venue.label.toLowerCase()}`}
        />
      }
    >
      <MediaEmbedText title={venue.label} description={venue.description} />
      {apps?.length ? (
        <Facts items={[`Apps here: ${apps.join(', ')}`]} />
      ) : null}
    </MediaEmbedCard>
  );
}

function LookoutCard({
  link,
  onDismiss,
}: {
  link: Extract<QortalWorldLink, { kind: 'qworld-lookout' }>;
  onDismiss?: () => void;
}) {
  return (
    <MediaEmbedCard
      testId="qworld-lookout-card"
      brand={BRAND}
      brandIcon={<AppIcon name={BRAND} />}
      accent={WORLD_ACCENT}
      kicker="Place"
      onDismiss={onDismiss}
      media={<IslandScene area={null} icon="🔭" />}
      footer={<OpenButton url={link.url} label="Open the lookout" />}
    >
      <MediaEmbedText
        title="Lookout"
        description="What people publish on Qortal, newest first. Pick a kind or a topic, then visit the island."
      />
    </MediaEmbedCard>
  );
}

export function QortalWorldCard({
  link,
  onDismiss,
}: {
  link: QortalWorldLink;
  onDismiss?: () => void;
}) {
  if (link.kind === 'qworld-island') {
    return <IslandCard link={link} onDismiss={onDismiss} />;
  }
  if (link.kind === 'qworld-venue') {
    return <VenueCard link={link} onDismiss={onDismiss} />;
  }
  return <LookoutCard link={link} onDismiss={onDismiss} />;
}
