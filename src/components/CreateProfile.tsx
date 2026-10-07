import { useState } from 'react';
import { styled } from '@mui/system';
import {
  Box,
  Button,
  Typography,
  Paper,
  CircularProgress,
} from '@mui/material';
import { useGlobal } from 'qapp-core';
import { NameSwitcher } from './NameSwitcher';
import { EditProfileModal } from './EditProfileModal';

const Container = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  minHeight: 'var(--torq-page-min-height)',
  backgroundColor: theme.palette.background.default,
}));

const MainContent = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  flex: 1,
  padding: theme.spacing(2),
}));

const ProfileCard = styled(Paper)(({ theme }) => ({
  padding: theme.spacing(4),
  maxWidth: '500px',
  width: '100%',
  borderRadius: theme.spacing(2),
}));

const NameSwitcherWrapper = styled(Box)(({ theme }) => ({
  position: 'fixed',
  bottom: 0,
  left: 0,
  width: '280px',
  backgroundColor: theme.palette.background.paper,
  borderTop: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('lg')]: {
    width: '88px',
  },
}));

const FormTitle = styled(Typography)(({ theme }) => ({
  marginBottom: theme.spacing(3),
  fontWeight: 600,
  textAlign: 'center',
}));

const QortalNameDisplay = styled(Box)(({ theme }) => ({
  marginBottom: theme.spacing(3),
  padding: theme.spacing(2),
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(0, 0, 0, 0.05)',
  borderRadius: theme.spacing(1),
  textAlign: 'center',
}));

const CreateButton = styled(Button)(({ theme }) => ({
  marginTop: theme.spacing(2),
  padding: theme.spacing(1.5),
  fontWeight: 600,
  textTransform: 'none',
  fontSize: '16px',
}));

export function CreateProfile() {
  const { auth } = useGlobal();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const handleAuthenticate = async () => {
    try {
      await auth.authenticateUser();
    } catch (error) {
      console.error('Authentication failed:', error);
    }
  };

  // Case 1: User not authenticated (no address)
  if (!auth?.address) {
    return (
      <Container>
        <MainContent>
          <ProfileCard elevation={3}>
            <FormTitle variant="h4">Authentication Required</FormTitle>
            <Typography
              variant="body1"
              color="text.secondary"
              sx={{ mb: 3, textAlign: 'center' }}
            >
              Please authenticate with your Qortal account to create a profile
            </Typography>

            <CreateButton
              fullWidth
              variant="contained"
              color="primary"
              onClick={handleAuthenticate}
              size="large"
              disabled={auth.isLoadingUser}
              startIcon={
                auth.isLoadingUser ? (
                  <CircularProgress size={20} color="inherit" />
                ) : undefined
              }
            >
              {auth.isLoadingUser ? 'Authenticating...' : 'Authenticate'}
            </CreateButton>
          </ProfileCard>
        </MainContent>
      </Container>
    );
  }

  // Case 2: User authenticated but no name registered
  if (!auth.name) {
    return (
      <Container>
        <MainContent>
          <ProfileCard elevation={3}>
            <FormTitle variant="h4">Name Registration Required</FormTitle>
            <Typography
              variant="body1"
              color="text.secondary"
              sx={{ mb: 3, textAlign: 'center' }}
            >
              A Qortal name is required to publish on Qortal. Please register a
              name before creating your profile.
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ textAlign: 'center' }}
            >
              You can register a name through the Qortal Core application.
            </Typography>
          </ProfileCard>
        </MainContent>
      </Container>
    );
  }

  // Case 3: User authenticated with name - show profile creation prompt
  return (
    <Container>
      <MainContent>
        <ProfileCard elevation={3}>
          <FormTitle variant="h4">Create Your Profile</FormTitle>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 3, textAlign: 'center' }}
          >
            Get started by creating your profile with a bio and cover image
          </Typography>

          <QortalNameDisplay>
            <Typography variant="caption" color="text.secondary">
              Your Qortal Name
            </Typography>
            <Typography variant="h6" sx={{ fontWeight: 600, mt: 0.5 }}>
              @{auth.name}
            </Typography>
          </QortalNameDisplay>

          <CreateButton
            fullWidth
            variant="contained"
            color="primary"
            onClick={() => setIsCreateModalOpen(true)}
            size="large"
          >
            Create Profile
          </CreateButton>
        </ProfileCard>
      </MainContent>

      {/* Allow user to switch names if they have multiple names */}
      <NameSwitcherWrapper>
        <NameSwitcher />
      </NameSwitcherWrapper>

      {/* Profile creation modal */}
      <EditProfileModal
        open={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        currentProfile={null}
      />
    </Container>
  );
}
