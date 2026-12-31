import { Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import {
  AppIcon,
  Byline,
  LoadingBody,
  OpenButton,
  Unavailable,
  formatDate,
  useLoaded,
} from './qappCardParts';
import {
  loadCooperateProject,
  type CooperateLink,
  type CooperateProject,
} from '../utils/qappCooperate';

const COOPERATE_ACCENT = '#0EA5E9';

const STATUS_COLORS: Record<string, string> = {
  Open: '#22c55e',
  'In progress': '#0ea5e9',
  Completed: '#64748b',
  Cancelled: '#ef4444',
};

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <Box
      component="span"
      sx={{
        bgcolor: alpha(color, 0.16),
        border: `1px solid ${alpha(color, 0.45)}`,
        borderRadius: '999px',
        color: 'text.primary',
        fontSize: 11.5,
        fontWeight: 750,
        lineHeight: 1,
        px: 1,
        py: 0.45,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </Box>
  );
}

function projectFacts(project: CooperateProject): string[] {
  const facts = [
    project.reward ? `Reward: ${project.reward}` : '',
    project.location,
    project.maxHelpers
      ? `${project.helpers}/${project.maxHelpers} helpers`
      : project.helpers
        ? `${project.helpers} ${project.helpers === 1 ? 'helper' : 'helpers'}`
        : '',
    project.milestones
      ? `${project.milestonesDone}/${project.milestones} milestones`
      : '',
    project.deadline
      ? `Due ${formatDate(new Date(`${project.deadline}T12:00:00`).getTime())}`
      : '',
  ];
  return facts.filter(Boolean);
}

export function CooperateCard({
  link,
  onDismiss,
}: {
  link: CooperateLink;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<CooperateProject | null>(
    () => loadCooperateProject(link.author, link.projectId),
    `${link.author.toLowerCase()}:${link.projectId}`
  );
  return (
    <MediaEmbedCard
      testId="cooperate-card"
      brand="Cooperate"
      brandIcon={<AppIcon name="Cooperate" />}
      accent={COOPERATE_ACCENT}
      kicker="Project"
      onDismiss={onDismiss}
      media={
        value?.cover ? (
          <Box
            component="img"
            src={value.cover}
            alt=""
            loading="lazy"
            onError={(event) => {
              (event.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            sx={{
              aspectRatio: '16 / 7',
              display: 'block',
              objectFit: 'cover',
              width: '100%',
            }}
          />
        ) : undefined
      }
      footer={<OpenButton url={link.url} label="Open project" />}
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This project is private or no longer shared." />
      ) : (
        <>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 0.5 }}>
            <Pill
              label={value.status}
              color={STATUS_COLORS[value.status] || '#64748b'}
            />
            <Pill label={value.category.label} color={value.category.color} />
          </Box>
          <MediaEmbedText
            title={value.title}
            byline={<Byline name={link.author} />}
            description={value.description}
          />
          {projectFacts(value).length ? (
            <Typography
              sx={{
                color: 'text.secondary',
                fontSize: 12.5,
                fontWeight: 600,
                mt: 0.5,
              }}
            >
              {projectFacts(value).join(' · ')}
            </Typography>
          ) : null}
        </>
      )}
    </MediaEmbedCard>
  );
}
