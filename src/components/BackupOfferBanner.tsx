import { useSyncExternalStore } from 'react';
import { useAtomValue } from 'jotai';
import { keyframes } from '@mui/system';
import { styled } from '@mui/material/styles';
import { Button, IconButton } from '@mui/material';
import { orange } from '@mui/material/colors';
import CloseIcon from '@mui/icons-material/Close';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import { showSuccess } from 'qapp-core';
import { useBackupOffer } from '../hooks/useQdnBackup';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { arrivalShownAtom } from '../state/global/notifications';
import { backupOfferText } from '../utils/backupStatusText';
import {
  readDiscardedDraft,
  subscribeDiscardedDraft,
} from '../utils/composerDrafts';
import { useScrolledPast } from '../utils/scrollChrome';

// Dark words on orange read well over light and dark pages alike.
const INK = '#1f1302';

const rise = keyframes`
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: none; }
`;

const Banner = styled('div')({
  position: 'fixed',
  // Over the round buttons, under side panels (1200) and dialogs.
  zIndex: 1150,
  right: 24,
  bottom: 24,
  maxWidth: 'calc(100vw - 48px)',
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto auto',
  gridTemplateAreas: '"icon text save close"',
  alignItems: 'center',
  columnGap: 10,
  padding: '8px 6px 8px 14px',
  borderRadius: 14,
  background: orange[700],
  color: INK,
  boxShadow: '0 10px 28px rgba(0, 0, 0, 0.3)',
  animation: `${rise} 260ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
  transition: 'bottom 220ms ease',
  // Above the scroll-to-top button while it shows.
  '&[data-raised]': { bottom: 96 },
  // Beside the round buttons on a phone, with Save under the words.
  '&[data-phone]': {
    left: 12,
    right: 84,
    bottom: 'calc(20px + var(--torq-safe-bottom))',
    maxWidth: 'none',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    gridTemplateAreas: '"icon text close" ". save ."',
    rowGap: 6,
    padding: '10px 6px 12px 12px',
  },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
  },
});

const Icon = styled(CloudUploadIcon)({ gridArea: 'icon', fontSize: 22 });

const Words = styled('span')({
  gridArea: 'text',
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.3,
});

const SaveButton = styled(Button)({
  gridArea: 'save',
  justifySelf: 'start',
  minWidth: 0,
  padding: '4px 16px',
  borderRadius: 999,
  background: INK,
  color: '#fff',
  fontWeight: 800,
  textTransform: 'none',
  '&:hover': { background: '#000' },
  '&.Mui-disabled': {
    background: 'rgba(31, 19, 2, 0.6)',
    color: 'rgba(255, 255, 255, 0.85)',
  },
});

const Close = styled(IconButton)({ gridArea: 'close', color: INK });

/**
 * The orange banner in the lower right that offers to save new settings
 * and bookmarks to QDN, or to dismiss them until the next change. It steps
 * aside while a notification or Undo shares the corner.
 */
export function BackupOfferBanner() {
  const { offer, status, save, dismiss } = useBackupOffer();
  const phone = usePhoneLayout();
  const raised = useScrolledPast(400) && !phone;
  const arrival = useAtomValue(arrivalShownAtom);
  const draftUndo = useSyncExternalStore(
    subscribeDiscardedDraft,
    readDiscardedDraft
  );
  if (!offer || arrival || draftUndo) return null;

  const saving = status.state === 'saving';
  const failed = status.state === 'failed';
  const text = saving
    ? 'Saving to QDN…'
    : failed
      ? "Couldn't save to QDN"
      : backupOfferText(offer);

  const onSave = async () => {
    if (await save()) showSuccess('Saved to QDN');
  };

  return (
    <Banner
      role="status"
      data-testid="backup-offer"
      data-phone={phone ? '' : undefined}
      data-raised={raised ? '' : undefined}
    >
      <Icon aria-hidden />
      <Words>{text}</Words>
      <SaveButton size="small" onClick={() => void onSave()} disabled={saving}>
        {saving ? 'Saving…' : failed ? 'Try again' : 'Save'}
      </SaveButton>
      <Close
        size="small"
        aria-label="Dismiss"
        data-close-x="plain"
        onClick={dismiss}
      >
        <CloseIcon fontSize="small" />
      </Close>
    </Banner>
  );
}
