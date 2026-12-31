import { Button } from '@mui/material';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import { useMarkAllNotificationsRead } from '../hooks/useMarkAllNotificationsRead';
import type { SeenNotificationMap } from '../utils/notificationTimestamp';

/**
 * Stays in place, dimmed, once everything is read: if it went away, a double
 * click would land on whatever moved up under the pointer.
 */
export function MarkAllReadButton({ seen }: { seen: SeenNotificationMap }) {
  const { hasUnread, markAllRead } = useMarkAllNotificationsRead(seen);
  return (
    <Button
      size="small"
      disabled={!hasUnread}
      onClick={markAllRead}
      startIcon={<DoneAllIcon />}
      sx={{
        marginLeft: 'auto',
        flexShrink: 0,
        textTransform: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      Mark all as read
    </Button>
  );
}
