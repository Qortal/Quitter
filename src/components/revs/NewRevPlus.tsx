import { ButtonBase } from '@mui/material';
import { styled } from '@mui/system';
import AddIcon from '@mui/icons-material/Add';
import { useSetAtom } from 'jotai';
import { useRevDraftSummary } from '../../hooks/useRevDraftSummary';
import { revEditorOpenAtom } from '../../state/global/revs';
import { REV_DRAFT_ORANGE } from '../../styles/revRing';
import { bounceMotion } from '../../utils/revMotion';
import { preloadRevEditor } from './revChunks';

// Sits on the corner of the avatar it belongs to, cut out of the card behind.
const Badge = styled(ButtonBase)(({ theme }) => ({
  position: 'absolute',
  zIndex: 1,
  right: -5,
  bottom: -5,
  width: 20,
  height: 20,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  border: `2px solid ${theme.palette.background.paper}`,
  boxShadow: '0 2px 5px rgba(0, 0, 0, 0.35)',
  transition: 'transform 0.2s ease',
  '& svg': { fontSize: 15 },
  // A finger needs more than the badge itself: the tap area reaches past it.
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: -7,
    borderRadius: '50%',
  },
  // An unfinished Rev is kept on this device: the + opens it.
  '&[data-draft]': {
    backgroundColor: REV_DRAFT_ORANGE,
    color: '#231200',
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '@media (hover: hover)': {
    '&:hover': { transform: 'scale(1.12)' },
  },
  '@media (max-width: 1000px)': {
    right: -4,
    bottom: -4,
    width: 18,
    height: 18,
    '& svg': { fontSize: 14 },
  },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}));

interface NewRevPlusProps {
  /** The signed-in name. Revs need one. */
  name: string;
}

/**
 * The + for a new Rev, on your avatar where the Revs row isn't: by Home's
 * composer while the Rev heads are off in Settings. Opens the editor, on
 * your draft when one is kept, turning orange to say so.
 */
export function NewRevPlus({ name }: NewRevPlusProps) {
  const openEditor = useSetAtom(revEditorOpenAtom);
  const draft = useRevDraftSummary(name);
  const label = draft ? 'New Rev (opens your draft)' : 'New Rev';

  return (
    <Badge
      aria-label={label}
      title={label}
      data-draft={draft ? '' : undefined}
      data-testid="composer-new-rev"
      // The editor starts loading as the finger lands. The composer around
      // it opens on a press, which this one isn't for.
      onPointerDown={(event) => {
        event.stopPropagation();
        preloadRevEditor();
      }}
      onClick={(event) => {
        event.stopPropagation();
        bounceMotion(event.currentTarget);
        openEditor(true);
      }}
    >
      <AddIcon />
    </Badge>
  );
}
