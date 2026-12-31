import { styled } from '@mui/system';
import { Button, Typography } from '@mui/material';
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import { useBackUpNow, useQdnBackup } from '../hooks/useQdnBackup';
import type { BackupStatus } from '../state/global/backup';
import { backupStatusText } from '../utils/backupStatusText';

const Stack = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  minWidth: 0,
});

const Done = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 30,
  padding: theme.spacing(0, 1),
  fontSize: 13,
  fontWeight: 650,
  color: theme.palette.text.secondary,
  '& svg': { fontSize: 18, color: theme.palette.success.main },
}));

const SHORT: Partial<Record<BackupStatus['state'], string>> = {
  pending: 'Not backed up yet',
  declined: 'Declined',
  failed: "Couldn't back up",
  off: 'Backup off',
};

/**
 * The Bookmarks page's word on the backup: done, or a button that backs
 * up now, since bookmarks go in the same backup as the settings.
 */
export function BookmarksBackup() {
  const { status, canBackUp } = useQdnBackup();
  const backUpNow = useBackUpNow();
  if (!canBackUp || status.state === 'idle') return null;

  if (status.state === 'saved' || status.state === 'checking') {
    return (
      <Done
        data-testid="bookmarks-backup"
        title={backupStatusText(status)}
        aria-label={backupStatusText(status)}
      >
        <CloudDoneOutlinedIcon />
        {status.state === 'saved' ? 'Backed up' : 'Checking backup'}
      </Done>
    );
  }

  const saving = status.state === 'saving';
  const note = SHORT[status.state];
  // Filled only when a backup didn't go through: waiting is the usual.
  const stuck = status.state === 'declined' || status.state === 'failed';
  return (
    <Stack data-testid="bookmarks-backup">
      <Button
        size="small"
        variant={stuck ? 'contained' : 'outlined'}
        startIcon={<CloudUploadIcon />}
        onClick={() => void backUpNow()}
        disabled={saving}
      >
        {saving ? 'Backing up…' : 'Back up now'}
      </Button>
      {note ? (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ mt: 0.25, fontSize: 11, opacity: 0.72, lineHeight: 1.2 }}
        >
          {note}
        </Typography>
      ) : null}
    </Stack>
  );
}
