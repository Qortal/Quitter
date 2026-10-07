import { styled } from '@mui/system';
import { pinnedHeaderFill } from '../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA, scrollAwayHeader } from '../styles/scrollAway';
import { Typography, IconButton, Button } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { QortalDisplayName } from './QortalDisplayName';
import { ScrollAwayHeader } from './ScrollAwayHeader';

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
  margin: '0 auto',
  minHeight: 'var(--torq-app-height)',
  position: 'relative',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  ...pinnedHeaderFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2.5),
  // On a phone it makes way while you read down the page, as on Home.
  ...scrollAwayHeader(PHONE_LAYOUT_MEDIA),
}));

const BackButton = styled(IconButton)(({ theme }) => ({
  padding: theme.spacing(1),
  borderRadius: '50%',
}));

const ErrorContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(6),
  textAlign: 'center',
  gap: theme.spacing(2),
}));

const ButtonContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1),
  alignItems: 'center',
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'stretch',
    '& > button': {
      flex: 1,
    },
  },
}));

export function HiddenUserNotice({
  userName,
  onBack,
  onUnhide,
  onViewFeed,
}: {
  userName: string;
  onBack: () => void;
  onUnhide: () => void;
  onViewFeed: () => void;
}) {
  return (
    <PageContainer>
      <ScrollAwayHeader header={PageHeader}>
        <BackButton onClick={onBack} size="small" aria-label="Back">
          <ArrowBackIcon />
        </BackButton>
        <div>
          <Typography variant="h6" fontWeight={700}>
            <QortalDisplayName name={userName} />
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Profile
          </Typography>
        </div>
      </ScrollAwayHeader>
      <ErrorContainer>
        <VisibilityOffIcon sx={{ fontSize: 48, opacity: 0.5 }} />
        <Typography variant="h5" fontWeight={700} color="text.primary">
          User hidden
        </Typography>
        <Typography variant="body1" color="text.secondary">
          You hid @{userName} in Torq. Their posts stay off your feeds, and they
          are not blocked across Qortal.
        </Typography>
        <ButtonContainer sx={{ mt: 3 }}>
          <Button
            variant="contained"
            onClick={onViewFeed}
            aria-label="View feed anyway"
          >
            View feed anyway
          </Button>
          <Button variant="outlined" onClick={onUnhide} aria-label="Unhide">
            Unhide
          </Button>
        </ButtonContainer>
      </ErrorContainer>
    </PageContainer>
  );
}
