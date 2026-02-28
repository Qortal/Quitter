import { styled } from '@mui/system';
import {
  Typography,
  IconButton,
  Button,
  CircularProgress,
  Card,
  CardContent,
  Box,
  Chip,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import GroupIcon from '@mui/icons-material/Group';
import LockIcon from '@mui/icons-material/Lock';
import { useState, useMemo, useEffect, useRef } from 'react';
import {
  useGlobal,
  showError,
  showSuccess,
  showLoading,
  dismissToast,
} from 'qapp-core';
import { useAtom, useAtomValue } from 'jotai';
import {
  hasProfileAtom,
  profileDataAtom,
  profileNameAtom,
  ownedGroupsAtom,
  isLoadingOwnedGroupsAtom,
  ownedGroupsErrorAtom,
} from '../state/global/profile';
import { saveProfileToCache } from '../utils/profileCache';
import { objectToBase64, usePublish } from 'qapp-core';
import { Profile } from '../utils/profileQdn';

const PageContainer = styled('div')({
  width: '100%',
  maxWidth: '600px',
  minHeight: '100vh',
  position: 'relative',
});

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  background:
    theme.palette.mode === 'dark'
      ? 'rgba(21, 32, 43, 0.85)'
      : 'rgba(255, 255, 255, 0.85)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2.5),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
}));

const BackButton = styled(IconButton)(({ theme }) => ({
  padding: theme.spacing(1),
  borderRadius: '50%',
  transition: 'all 0.2s ease',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.1)',
    transform: 'scale(1.1)',
  },
}));

const ContentContainer = styled('div')(({ theme }) => ({
  padding: theme.spacing(3),
}));

const FeatureInfoCard = styled(Card)(({ theme }) => ({
  marginBottom: theme.spacing(3),
  background:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.1)'
      : 'rgba(29, 155, 240, 0.05)',
  border: `1px solid ${theme.palette.primary.main}20`,
}));

const GroupsList = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
});

const GroupCard = styled(Card)<{ attached?: boolean }>(
  ({ theme, attached }) => ({
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    border: attached
      ? `2px solid ${theme.palette.primary.main}`
      : `1px solid ${theme.palette.divider}`,
    backgroundColor: attached
      ? theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.08)'
      : 'transparent',
    '&:hover': {
      transform: 'translateY(-2px)',
      boxShadow:
        theme.palette.mode === 'dark'
          ? '0 4px 12px rgba(0, 0, 0, 0.4)'
          : '0 4px 12px rgba(0, 0, 0, 0.15)',
      borderColor: theme.palette.primary.main,
    },
  })
);

const GroupCardContent = styled(CardContent)(({ theme }) => ({
  display: 'flex',
  alignItems: 'flex-start',
  gap: theme.spacing(2),
  '&:last-child': {
    paddingBottom: theme.spacing(2),
  },
}));

const GroupIconContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 48,
  height: 48,
  borderRadius: '50%',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.2)'
      : 'rgba(29, 155, 240, 0.1)',
  color: theme.palette.primary.main,
}));

const GroupInfo = styled('div')({
  flex: 1,
  minWidth: 0,
});

const AttachButton = styled(Button)(({ theme }) => ({
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 700,
  padding: theme.spacing(1, 2.5),
}));

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(8),
  textAlign: 'center',
  gap: theme.spacing(2),
}));

const EmptyIcon = styled('div')(({ theme }) => ({
  fontSize: '64px',
  marginBottom: theme.spacing(2),
  opacity: 0.5,
}));

interface AddGroupPageProps {
  onBack?: () => void;
  embedded?: boolean; // When true, hides the header and back button
}

export function AddGroupPage({
  onBack = () => {},
  embedded = false,
}: AddGroupPageProps) {
  const { auth, identifierOperations } = useGlobal();
  const { publishMultipleResources, updatePublish } = usePublish();
  const groups = useAtomValue(ownedGroupsAtom);
  const isLoading = useAtomValue(isLoadingOwnedGroupsAtom);
  const error = useAtomValue(ownedGroupsErrorAtom);
  const [, setOwnedGroups] = useAtom(ownedGroupsAtom);
  const [, setIsLoading] = useAtom(isLoadingOwnedGroupsAtom);
  const [, setError] = useAtom(ownedGroupsErrorAtom);
  const [profileData, setProfileData] = useAtom(profileDataAtom);
  const [, setHasProfile] = useAtom(hasProfileAtom);
  const [, setProfileName] = useAtom(profileNameAtom);
  const [isAttaching, setIsAttaching] = useState(false);
  const hasFetchedRef = useRef(false);

  // Create a Set of attached group IDs for quick lookup
  // Read directly from profileData to ensure we're checking the actual profile groups
  // Use useMemo to ensure it updates when profileData changes
  const attachedGroupIds = useMemo(() => {
    // Explicitly check profileData.groups to ensure we're reading the latest data
    const groupsFromProfile = profileData?.groups || [];

    return new Set(groupsFromProfile.map((g) => g));
  }, [profileData]);

  // Refetch function for retry
  const refetch = async () => {
    if (!auth?.address) return;

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`/groups/owner/${auth.address}`);

      if (!response.ok) {
        if (response.status === 404) {
          setOwnedGroups([]);
          return;
        }
        throw new Error(`Failed to fetch groups: ${response.statusText}`);
      }

      const data = await response.json();
      const groupsArray = Array.isArray(data) ? data : data.groups || [];
      setOwnedGroups(groupsArray.filter((group: any) => !group.isOpen));
    } catch (err) {
      console.error('Error fetching owned groups:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch groups');
      setOwnedGroups([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Ensure groups are loaded when component mounts
  useEffect(() => {
    // Only fetch once on mount if groups haven't been loaded
    if (
      auth?.address &&
      !hasFetchedRef.current &&
      groups.length === 0 &&
      !isLoading
    ) {
      hasFetchedRef.current = true;
      refetch();
    }
  }, [auth?.address]);

  const handleAttachGroup = async (group: {
    groupId: number;
    groupName: string;
  }) => {
    if (!auth?.name || isAttaching) return;

    setIsAttaching(true);
    let loadId: string | undefined;

    try {
      loadId = showLoading('Attaching group to profile...');

      // Get current profile or create new one
      const currentProfile: Profile = profileData
        ? { ...profileData }
        : { bio: '' };

      // Initialize groups array if it doesn't exist
      if (!currentProfile.groups) {
        currentProfile.groups = [];
      }

      // Check if group is already attached
      const isAlreadyAttached = currentProfile.groups.some(
        (g) => g === group.groupId
      );

      // Prepare the updated profile (don't update UI state yet)
      const updatedProfile: Profile = { ...currentProfile };
      const currentGroups = updatedProfile.groups || [];
      if (isAlreadyAttached) {
        // Detach group
        updatedProfile.groups = currentGroups.filter(
          (g) => g !== group.groupId
        );
      } else {
        // Attach group - store full group object with id and name
        updatedProfile.groups = [...currentGroups, group.groupId];
      }

      // Save profile to blockchain first (this can throw)
      await saveProfile(updatedProfile);

      // Save to cache for immediate display
      await saveProfileToCache(auth.name, updatedProfile);

      // Update global state (this will automatically update attachedGroupsAtom)
      setProfileData(updatedProfile);
      setHasProfile(true);
      setProfileName(auth.name);

      showSuccess(
        isAlreadyAttached
          ? 'Group detached from profile'
          : 'Group attached to profile successfully!'
      );
    } catch (err) {
      console.error('Error attaching group:', err);
      showError(
        err instanceof Error
          ? `Failed to attach group: ${err.message}`
          : 'Failed to attach group. Please try again.'
      );
    } finally {
      if (loadId) {
        dismissToast(loadId);
      }
      setIsAttaching(false);
    }
  };

  const saveProfile = async (profileData: Profile) => {
    if (!auth.name) {
      throw new Error('Cannot save profile without a Qortal name');
    }

    if (!identifierOperations) {
      throw new Error('Identifier operations not available');
    }

    const id = await identifierOperations.createSingleIdentifier('profile');
    if (!id) throw new Error('Failed to create identifier');

    const profileBase64 = await objectToBase64(profileData);

    const resourcesToPublish: {
      service: 'METADATA' | 'DOCUMENT';
      identifier: string;
      name: string;
      base64: string;
    }[] = [];

    resourcesToPublish.push({
      service: 'METADATA',
      identifier: id,
      name: auth.name,
      base64: profileBase64,
    });

    await publishMultipleResources(resourcesToPublish);

    updatePublish(
      {
        name: auth.name,
        service: 'DOCUMENT',
        identifier: id,
      },
      profileData
    );
  };

  if (!auth?.address) {
    return (
      <PageContainer>
        {!embedded && (
          <PageHeader>
            <BackButton onClick={onBack} size="small">
              <ArrowBackIcon />
            </BackButton>
            <div>
              <Typography variant="h6" fontWeight={700}>
                Attach Subscription
              </Typography>
            </div>
          </PageHeader>
        )}
        <EmptyState>
          <EmptyIcon>🔐</EmptyIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            Authentication Required
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Please authenticate with your Qortal account to attach subscriptions
            to your profile.
          </Typography>
        </EmptyState>
      </PageContainer>
    );
  }

  // Check if user is not on their primary name
  if (auth?.name !== auth?.primaryName) {
    return (
      <PageContainer>
        {!embedded && (
          <PageHeader>
            <BackButton onClick={onBack} size="small">
              <ArrowBackIcon />
            </BackButton>
            <div>
              <Typography variant="h6" fontWeight={700}>
                Manage Owned Subscriptions
              </Typography>
            </div>
          </PageHeader>
        )}
        <EmptyState>
          <EmptyIcon>👤</EmptyIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            Switch to Primary Name
          </Typography>
          <Typography variant="body1" color="text.secondary">
            To manage subscription groups, please switch to your primary name.
            Only primary names can attach groups to profiles.
          </Typography>
        </EmptyState>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {!embedded && (
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              Attach Subscription
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Attach subscriptions you own to your profile
            </Typography>
          </div>
        </PageHeader>
      )}

      <ContentContainer>
        <FeatureInfoCard>
          <CardContent>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <LockIcon color="primary" />
              <Typography variant="h6" fontWeight={700}>
                How Subscriptions Work
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary" paragraph>
              <strong>Publishing Encrypted Content:</strong>
              <br />
              When you attach a private group you own to your profile, you can
              create encrypted posts that only members of that group can decrypt
              and read.
            </Typography>
            <Typography variant="body2" color="text.secondary" paragraph>
              <strong>How It Works:</strong>
              <br />
              • Select a private group you own from the list below
              <br />
              • Attach it to your profile to enable encrypted posting
              <br />
              • Create private posts that only your group members can see
              <br />• Share exclusive content with your subscribers
            </Typography>
            <Box
              sx={{
                p: 2,
                borderRadius: '8px',
                backgroundColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(255, 193, 7, 0.1)'
                    : 'rgba(255, 193, 7, 0.05)',
                border: (theme) =>
                  `1px solid ${
                    theme.palette.mode === 'dark'
                      ? 'rgba(255, 193, 7, 0.3)'
                      : 'rgba(255, 193, 7, 0.2)'
                  }`,
                mb: 2,
              }}
            >
              <Typography variant="body2" color="text.secondary">
                <strong>⚠️ Important:</strong> When a new member joins your
                private group, remember to re-encrypt the group keys in Qortal
                Chat. This ensures new members can decrypt and view your
                encrypted posts.
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Your private group members will be able to view your encrypted
              posts in their Subscriptions feed.
            </Typography>
          </CardContent>
        </FeatureInfoCard>

        {isLoading ? (
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              padding: '48px',
            }}
          >
            <CircularProgress />
          </Box>
        ) : error ? (
          <EmptyState>
            <EmptyIcon>⚠️</EmptyIcon>
            <Typography variant="h5" fontWeight={700} color="text.primary">
              Error Loading Subscriptions
            </Typography>
            <Typography variant="body1" color="text.secondary">
              {error}
            </Typography>
            <Button
              variant="contained"
              color="primary"
              onClick={refetch}
              sx={{
                borderRadius: '20px',
                textTransform: 'none',
                fontWeight: 700,
                marginTop: 2,
              }}
            >
              Retry
            </Button>
          </EmptyState>
        ) : groups.length === 0 ? (
          <EmptyState>
            <EmptyIcon>👥</EmptyIcon>
            <Typography variant="h5" fontWeight={700} color="text.primary">
              No Subscriptions Found
            </Typography>
            <Typography variant="body1" color="text.secondary">
              You don't own any subscriptions yet. Create a subscription first
              to attach it to your profile.
            </Typography>
          </EmptyState>
        ) : (
          <GroupsList>
            {groups.map((group) => {
              const isAttached = attachedGroupIds.has(group.groupId);

              return (
                <GroupCard
                  key={group.groupId}
                  attached={isAttached}
                  onClick={() =>
                    handleAttachGroup({
                      groupId: group.groupId,
                      groupName: group.groupName,
                    })
                  }
                >
                  <GroupCardContent>
                    <GroupIconContainer>
                      <GroupIcon />
                    </GroupIconContainer>
                    <GroupInfo>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          mb: 0.5,
                        }}
                      >
                        <Typography variant="h6" fontWeight={700}>
                          {group.groupName || group.groupId}
                        </Typography>
                        {isAttached && (
                          <Chip
                            label="Attached"
                            size="small"
                            color="primary"
                            sx={{ height: '20px', fontSize: '11px' }}
                          />
                        )}
                      </Box>
                      {group.description && (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ mb: 1 }}
                        >
                          {group.description}
                        </Typography>
                      )}
                    </GroupInfo>
                    <AttachButton
                      variant={isAttached ? 'outlined' : 'contained'}
                      color="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAttachGroup({
                          groupId: group.groupId,
                          groupName: group.groupName,
                        });
                      }}
                      disabled={isAttaching}
                      startIcon={
                        isAttaching ? (
                          <CircularProgress size={16} color="inherit" />
                        ) : undefined
                      }
                    >
                      {isAttached ? 'Detach' : 'Attach'}
                    </AttachButton>
                  </GroupCardContent>
                </GroupCard>
              );
            })}
          </GroupsList>
        )}
      </ContentContainer>
    </PageContainer>
  );
}
