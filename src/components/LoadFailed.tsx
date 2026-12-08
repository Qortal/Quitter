import { Box, Button } from '@mui/material';
import { LoaderState } from './LoaderState';

interface LoadFailedProps {
  /** What failed, such as "Couldn't load replies". */
  title: string;
  message?: string;
  onRetry: () => void;
}

/**
 * A list or page that couldn't load, laid out like its empty state, with a
 * Retry button. "Nothing here yet" would be wrong: Torq doesn't know.
 */
export function LoadFailed({
  title,
  message = 'Check the connection, then try again.',
  onRetry,
}: LoadFailedProps) {
  return (
    <Box role="alert">
      <LoaderState
        status="NO_RESULTS"
        emptyIcon="⚠️"
        emptyTitle={title}
        emptyMessage={message}
        action={
          <Button variant="contained" onClick={onRetry}>
            Retry
          </Button>
        }
      />
    </Box>
  );
}
