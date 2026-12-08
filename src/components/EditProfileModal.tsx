import { useEffect, useState } from 'react';
import { styled } from '@mui/system';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Typography,
  CircularProgress,
  IconButton,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useAtom } from 'jotai';
import {
  useGlobal,
  objectToBase64,
  usePublish,
  type Service,
  showError,
  showSuccess,
  useQortBalance,
} from 'qapp-core';
import {
  hasProfileAtom,
  profileDataAtom,
  profileNameAtom,
} from '../state/global/profile';
import { saveProfileToCache } from '../utils/profileCache';
import { showFailure } from '../utils/showFailure';

interface Profile {
  bio: string;
  groups?: number[];
  [key: string]: any; // Allow other profile fields to be preserved
}

const StyledDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    borderRadius: theme.spacing(2),
    maxWidth: '600px',
    width: '100%',
    '@media (max-width: 1000px)': {
      maxWidth: '100%',
      width: '100%',
      height: '100%',
      maxHeight: '100%',
      margin: 0,
      borderRadius: 0,
    },
  },
}));

const StyledDialogTitle = styled(DialogTitle)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingBottom: theme.spacing(2),
  borderBottom: `1px solid ${theme.palette.divider}`,
}));

const StyledTextField = styled(TextField)(({ theme }) => ({
  marginBottom: theme.spacing(2),
}));

interface EditProfileModalProps {
  open: boolean;
  onClose: () => void;
  currentProfile?: Profile | null;
}

export function EditProfileModal({
  open,
  onClose,
  currentProfile,
}: EditProfileModalProps) {
  const { auth, identifierOperations } = useGlobal();
  const { updatePublish, publishMultipleResources } = usePublish();
  const { value: balance, getBalance } = useQortBalance();
  const [, setHasProfile] = useAtom(hasProfileAtom);
  const [profileData, setProfileData] = useAtom(profileDataAtom);
  const [, setProfileName] = useAtom(profileNameAtom);

  const existingBio = currentProfile?.bio || profileData?.bio || '';
  const [bio, setBio] = useState(existingBio);
  const [bioError, setBioError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBio(existingBio);
    setBioError('');
  }, [open, existingBio]);

  // The balance is read once at startup; a fresh one as the dialog opens,
  // for the check before publishing.
  useEffect(() => {
    if (!open) return;
    getBalance().catch(() => {});
  }, [open, getBalance]);

  const handleBioChange = (value: string) => {
    // Enforce 200 character limit
    if (value.length <= 200) {
      setBio(value);
    }
    // Clear error when user starts typing
    if (bioError) {
      setBioError('');
    }
  };

  const validateForm = (): boolean => {
    if (!bio.trim()) {
      setBioError('Bio is required');
      return false;
    }

    if (bio.length > 200) {
      setBioError('Bio must be 200 characters or less');
      return false;
    }

    return true;
  };

  const handleSaveProfile = async () => {
    if (!validateForm()) {
      return;
    }

    // Check balance before publishing
    if (!balance || balance < 0.01) {
      showError(
        'Insufficient balance. You need at least 0.01 QORT to publish a profile.'
      );
      return;
    }

    if (!auth.name) {
      showError('Cannot save profile without a Qortal name');
      return;
    }

    setIsLoading(true);

    try {
      // Create profile object, preserving ALL existing data except bio
      const newProfileData: Profile = {
        ...profileData, // Preserve all existing profile data
        bio, // Update only the bio
      };

      // Publish profile to blockchain
      await saveProfile(newProfileData);

      // Save to cache for immediate display
      await saveProfileToCache(auth.name, newProfileData);

      // Update global state
      setProfileData(newProfileData);
      setHasProfile(true);
      setProfileName(auth.name);

      showSuccess('Profile updated');
      onClose();
    } catch (error) {
      showFailure(error, "Couldn't save your profile. Try again.", 'Profile');
    } finally {
      setIsLoading(false);
    }
  };

  const saveProfile = async (profileData: Profile) => {
    if (!auth.name) {
      throw new Error('Cannot save profile without a Qortal name');
    }

    const id = await identifierOperations.createSingleIdentifier('profile');
    if (!id) throw new Error('Failed to create identifier');

    const profileBase64 = await objectToBase64(profileData);

    const resourcesToPublish: {
      service: Service;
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

  return (
    <StyledDialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <StyledDialogTitle>
        <Typography variant="h6" fontWeight={700} component="span">
          {currentProfile ? 'Edit Profile' : 'Create Profile'}
        </Typography>
        <IconButton
          onClick={onClose}
          size="small"
          aria-label="Close"
          data-close-x="plain"
        >
          <CloseIcon />
        </IconButton>
      </StyledDialogTitle>

      <DialogContent sx={{ pt: 3 }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Add a bio to personalize your profile
        </Typography>

        {/* Bio Section */}
        <StyledTextField
          fullWidth
          label="Bio"
          variant="outlined"
          multiline
          rows={4}
          value={bio}
          onChange={(e) => handleBioChange(e.target.value)}
          error={!!bioError}
          helperText={
            <span
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
              }}
            >
              <span>{bioError || ''}</span>
              <Typography
                component="span"
                variant="caption"
                color={bio.length > 200 ? 'error' : 'text.secondary'}
                sx={{ ml: 'auto' }}
              >
                {bio.length}/200
              </Typography>
            </span>
          }
          placeholder="Tell us about yourself..."
          required
          inputProps={{ maxLength: 200 }}
          sx={{
            '& .MuiInputBase-input': {
              fontSize: { xs: 16, sm: 14 },
            },
          }}
        />
      </DialogContent>

      <DialogActions sx={{ p: 3, pt: 2 }}>
        <Button onClick={onClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSaveProfile}
          disabled={isLoading}
          startIcon={
            isLoading ? (
              <CircularProgress size={20} color="inherit" />
            ) : undefined
          }
        >
          {isLoading ? 'Saving...' : 'Save Profile'}
        </Button>
      </DialogActions>
    </StyledDialog>
  );
}
