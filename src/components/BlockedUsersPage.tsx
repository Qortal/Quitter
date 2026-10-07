import { styled } from '@mui/system';
import { pinnedHeaderFill } from '../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA, scrollAwayHeader } from '../styles/scrollAway';
import {
  Typography,
  IconButton,
  Avatar,
  Button,
  Checkbox,
  CircularProgress,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import { useState, useMemo } from 'react';
import { useGlobal } from 'qapp-core';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useBlockedNames as useBlockedNamesQapp } from 'qapp-core';
import { LIST_POSTS_FEED } from '../constants/qdn';
import { useAtomValue } from 'jotai';
import { userNamesAtom } from '../state/global/userNames';
import { ScrollAwayHeader } from './ScrollAwayHeader';

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: '600px',
  margin: '0 auto',
  minHeight: 'var(--torq-page-min-height)',
  position: 'relative',
  // Expand when right sidebar is hidden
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
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  // On a phone it makes way while you read down the page, as on Home.
  ...scrollAwayHeader(PHONE_LAYOUT_MEDIA),
}));

const BackButton = styled(IconButton)(({ theme }) => ({
  padding: theme.spacing(1),
  borderRadius: '50%',
  transition: 'background-color 160ms ease, transform 160ms ease',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.1)',
    transform: 'scale(1.1)',
  },
}));

const HeaderActions = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  marginLeft: 'auto',
}));

const UnblockButton = styled(Button)(({ theme }) => ({
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 700,
  padding: theme.spacing(1, 2.5),
  transition: 'all 0.2s ease',
  '&:hover': {
    transform: 'scale(1.05)',
  },
}));

const BlockedUsersList = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

const BlockedUserItem = styled('div')<{ selected?: boolean }>(
  ({ theme, selected }) => ({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(2),
    padding: theme.spacing(2.5),
    borderBottom: `1px solid ${theme.palette.divider}`,
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    backgroundColor: selected
      ? theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.1)'
        : 'rgba(29, 155, 240, 0.05)'
      : 'transparent',
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.05)'
          : 'rgba(0, 0, 0, 0.02)',
    },
  })
);

const UserInfo = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  flex: 1,
  minWidth: 0,
});

const UserAvatar = styled(Avatar)(({ theme }) => ({
  width: 48,
  height: 48,
  border: `2px solid ${theme.palette.divider}`,
}));

const UserDetails = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  flex: 1,
});

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(8),
  textAlign: 'center',
  gap: theme.spacing(2),
}));

const FetchPrompt = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(8),
  textAlign: 'center',
  gap: theme.spacing(3),
}));

const EmptyIcon = styled('div')(({ theme }) => ({
  fontSize: '64px',
  marginBottom: theme.spacing(2),
  opacity: 0.5,
}));

interface BlockedUsersPageProps {
  onBack?: () => void;
  onUserClick?: (userName: string) => void;
}

export function BlockedUsersPage({
  onBack = () => {},
  onUserClick,
}: BlockedUsersPageProps) {
  const { auth, lists } = useGlobal();
  const {
    blockedNames,
    isLoading,
    hasFetched,
    refetch: refetchBlockedNames,
  } = useBlockedNames();
  const { removeFromBlockedList } = useBlockedNamesQapp();
  const userNames = useAtomValue(userNamesAtom);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [isUnblocking, setIsUnblocking] = useState(false);

  // Convert Set to Array and filter out own names
  const blockedUsersArray = useMemo(
    () =>
      Array.from(blockedNames)
        .filter((name) => !userNames.includes(name))
        .sort(),
    [blockedNames, userNames]
  );

  const handleSelectUser = (userName: string) => {
    setSelectedUsers((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(userName)) {
        newSet.delete(userName);
      } else {
        newSet.add(userName);
      }
      return newSet;
    });
  };

  const handleSelectAll = () => {
    if (selectedUsers.size === blockedUsersArray.length) {
      setSelectedUsers(new Set());
    } else {
      setSelectedUsers(new Set(blockedUsersArray));
    }
  };

  const handleUnblockSelected = async () => {
    if (selectedUsers.size === 0 || !auth?.name) return;

    setIsUnblocking(true);
    try {
      const usersToUnblock = Array.from(selectedUsers);
      await removeFromBlockedList(usersToUnblock);
      // Delete the posts feed list after unblocking to refresh the feed
      lists.deleteList(LIST_POSTS_FEED);

      setSelectedUsers(new Set());
    } catch (error) {
      console.error('Error unblocking users:', error);
    } finally {
      setIsUnblocking(false);
    }
  };

  const handleUnblockSingle = async (userName: string) => {
    if (!auth?.name) return;

    setIsUnblocking(true);
    try {
      await removeFromBlockedList([userName]);
      // Delete the posts feed list after unblocking to refresh the feed
      lists.deleteList(LIST_POSTS_FEED);
      // Refetch blocked names to update the UI
      await refetchBlockedNames();
      // Remove from selection if it was selected
      setSelectedUsers((prev) => {
        const newSet = new Set(prev);
        newSet.delete(userName);
        return newSet;
      });
    } catch (error) {
      console.error('Error unblocking user:', error);
    } finally {
      setIsUnblocking(false);
    }
  };

  const hasSelection = selectedUsers.size > 0;
  const allSelected =
    blockedUsersArray.length > 0 &&
    selectedUsers.size === blockedUsersArray.length;

  return (
    <PageContainer>
      <ScrollAwayHeader header={PageHeader}>
        <BackButton onClick={onBack} size="small">
          <ArrowBackIcon />
        </BackButton>
        <div>
          <Typography variant="h6" fontWeight={700}>
            Blocked Users
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {blockedUsersArray.length}{' '}
            {blockedUsersArray.length === 1 ? 'user' : 'users'} blocked
          </Typography>
        </div>
        {blockedUsersArray.length > 0 && (
          <HeaderActions>
            <Checkbox
              checked={allSelected}
              indeterminate={hasSelection && !allSelected}
              onChange={handleSelectAll}
              sx={{ padding: 1 }}
            />
            <UnblockButton
              variant="contained"
              color="primary"
              startIcon={
                isUnblocking ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <LockOpenIcon />
                )
              }
              onClick={handleUnblockSelected}
              disabled={!hasSelection || isUnblocking || !auth?.name}
            >
              {isUnblocking
                ? 'Unblocking...'
                : `Unblock ${selectedUsers.size > 0 ? `(${selectedUsers.size})` : ''}`}
            </UnblockButton>
          </HeaderActions>
        )}
      </ScrollAwayHeader>

      {!hasFetched && !isLoading ? (
        <FetchPrompt>
          <EmptyIcon>🔒</EmptyIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            Fetch Blocked Users
          </Typography>
          <Typography variant="body1" color="text.secondary">
            To view your blocked users list, please fetch it first.
          </Typography>
          <Button
            variant="contained"
            color="primary"
            onClick={refetchBlockedNames}
            disabled={isLoading}
            sx={{
              borderRadius: '20px',
              textTransform: 'none',
              fontWeight: 700,
              padding: (theme) => theme.spacing(1.5, 3),
              marginTop: (theme) => theme.spacing(2),
            }}
          >
            Fetch Blocked Users
          </Button>
        </FetchPrompt>
      ) : isLoading ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '48px',
          }}
        >
          <CircularProgress />
        </div>
      ) : blockedUsersArray.length === 0 ? (
        <EmptyState>
          <EmptyIcon>🚫</EmptyIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            No Blocked Users
          </Typography>
          <Typography variant="body1" color="text.secondary">
            You haven't blocked any users yet.
          </Typography>
        </EmptyState>
      ) : (
        <BlockedUsersList>
          {blockedUsersArray.map((userName) => (
            <BlockedUserItem
              key={userName}
              selected={selectedUsers.has(userName)}
              onClick={() => handleSelectUser(userName)}
            >
              <Checkbox
                checked={selectedUsers.has(userName)}
                onChange={() => handleSelectUser(userName)}
                onClick={(e) => e.stopPropagation()}
                sx={{ padding: 1 }}
              />
              <UserInfo
                onClick={(e) => {
                  e.stopPropagation();
                  if (onUserClick) {
                    onUserClick(userName);
                  }
                }}
                style={{ cursor: onUserClick ? 'pointer' : 'default' }}
              >
                <UserAvatar>{userName[0]}</UserAvatar>
                <UserDetails>
                  <Typography variant="body1" fontWeight={700}>
                    {userName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    @{userName}
                  </Typography>
                </UserDetails>
              </UserInfo>
              <UnblockButton
                variant="outlined"
                size="small"
                startIcon={<LockOpenIcon />}
                onClick={(e) => {
                  e.stopPropagation();
                  handleUnblockSingle(userName);
                }}
                disabled={isUnblocking || !auth?.name}
                sx={{
                  minWidth: '100px',
                  borderColor: 'success.main',
                  color: 'success.main',
                  '&:hover': {
                    borderColor: 'success.dark',
                    backgroundColor: 'rgba(46, 125, 50, 0.05)',
                  },
                }}
              >
                Unblock
              </UnblockButton>
            </BlockedUserItem>
          ))}
        </BlockedUsersList>
      )}
    </PageContainer>
  );
}
