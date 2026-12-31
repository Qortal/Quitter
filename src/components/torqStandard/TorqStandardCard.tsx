import { Box, Button } from '@mui/material';
import IntegrationInstructionsOutlinedIcon from '@mui/icons-material/IntegrationInstructionsOutlined';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import { useSetAtom } from 'jotai';
import torqMark from '../../assets/images/torq-mark.webp';
import { torqStandardOpenAtom } from '../../state/global/torqStandard';
import { MediaEmbedCard, MediaEmbedText } from '../MediaEmbedCard';
import { loadTorqStandardDialog } from './loadTorqStandardDialog';

const TORQ_ACCENT = '#1d9bf0';
const CODE_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function SpecChip({ tag, label }: { tag: string; label: string }) {
  return (
    <Box
      component="span"
      sx={{
        alignItems: 'center',
        bgcolor: 'rgba(0, 0, 0, 0.24)',
        border: '1px solid rgba(255, 255, 255, 0.28)',
        borderRadius: '999px',
        display: 'inline-flex',
        fontSize: 12.5,
        fontWeight: 650,
        gap: 0.75,
        px: 1.1,
        py: 0.5,
        whiteSpace: 'nowrap',
      }}
    >
      <Box
        component="code"
        sx={{ fontFamily: CODE_FONT, fontSize: 12, fontWeight: 700 }}
      >
        {tag}
      </Box>
      {label}
    </Box>
  );
}

/** The card's picture: the guide's two parts, on Torq's colours. */
function StandardBanner() {
  return (
    <Box
      aria-hidden
      sx={{
        alignItems: 'center',
        backgroundImage:
          'linear-gradient(135deg, #0b3a5c 0%, #1d9bf0 58%, #7856ff 100%)',
        color: '#fff',
        display: 'flex',
        gap: 1.75,
        overflow: 'hidden',
        position: 'relative',
        px: 2,
        py: 2.25,
      }}
    >
      <Box
        sx={{
          bgcolor: 'rgba(255, 255, 255, 0.16)',
          border: '1px solid rgba(255, 255, 255, 0.3)',
          borderRadius: '14px',
          display: 'grid',
          flexShrink: 0,
          height: 52,
          placeItems: 'center',
          width: 52,
        }}
      >
        <IntegrationInstructionsOutlinedIcon sx={{ fontSize: 30 }} />
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          minWidth: 0,
          position: 'relative',
        }}
      >
        <SpecChip tag="tqc1" label="Comments" />
        <SpecChip tag="tqe1" label="Link cards" />
      </Box>
      <Box
        component="span"
        sx={{
          bottom: -20,
          fontFamily: CODE_FONT,
          fontSize: 92,
          fontWeight: 700,
          lineHeight: 1,
          opacity: 0.13,
          pointerEvents: 'none',
          position: 'absolute',
          right: 14,
        }}
      >
        {'{ }'}
      </Box>
    </Box>
  );
}

/**
 * A qortal://APP/Torq/standard link in a post: the Torq Standard guide, which
 * opens over the page, as from Settings.
 */
export function TorqStandardCard({ onDismiss }: { onDismiss?: () => void }) {
  const openGuide = useSetAtom(torqStandardOpenAtom);
  return (
    <MediaEmbedCard
      testId="torq-standard-card"
      brand="Torq"
      brandIcon={
        <Box
          component="img"
          src={torqMark}
          alt=""
          sx={{ borderRadius: '6px', display: 'block', height: 22, width: 22 }}
        />
      }
      accent={TORQ_ACCENT}
      kicker="For builders"
      onDismiss={onDismiss}
      media={<StandardBanner />}
      footer={
        <Button
          variant="contained"
          startIcon={<MenuBookRoundedIcon />}
          onPointerEnter={() => void loadTorqStandardDialog()}
          onFocus={() => void loadTorqStandardDialog()}
          onClick={(event) => {
            event.stopPropagation();
            openGuide(true);
          }}
          sx={{
            borderRadius: '10px',
            fontSize: 13,
            fontWeight: 700,
            minHeight: 36,
            ml: 'auto',
            px: 1.75,
            textTransform: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          Open guide
        </Button>
      }
    >
      <MediaEmbedText
        title="Torq Standard"
        description="Comments and link cards that work across Q-Apps, Qortal websites and Torq. A guide for coders and agents, with code to copy."
      />
    </MediaEmbedCard>
  );
}
