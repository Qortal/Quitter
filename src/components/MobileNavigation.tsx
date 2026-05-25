import { styled } from '@mui/system';
import { Badge, IconButton, Drawer, Box } from '@mui/material';
import HomeIcon from '@mui/icons-material/Home';
import SearchIcon from '@mui/icons-material/Search';
import PersonIcon from '@mui/icons-material/Person';
import NotificationsIcon from '@mui/icons-material/Notifications';
import MenuIcon from '@mui/icons-material/Menu';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import BlockIcon from '@mui/icons-material/Block';
import GroupsIcon from '@mui/icons-material/Groups';
import { useState } from 'react';
import { useAtomValue } from 'jotai';
import { hasUnreadNotificationsAtom } from '../state/global/notifications';
import { isPublicNodeAtom } from '../state/global/system';
import { DISABLE_SUBSCRIPTIONS } from '../constants/qdn';
import { useGlobal } from 'qapp-core';
import { NameSwitcher } from './NameSwitcher';

const MobileBottomNav = styled('div')<{ visible?: boolean }>(({ theme, visible = true }) => ({
  position: 'fixed',
  bottom: 0,
  left: 0,
  right: 0,
  height: '60px',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(21, 32, 43, 0.95)'
      : 'rgba(255, 255, 255, 0.95)',
  backdropFilter: 'blur(20px)',
  borderTop: `1px solid ${theme.palette.divider}`,
  display: 'none',
  alignItems: 'center',
  justifyContent: 'space-around',
  zIndex: 1000,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 -2px 10px rgba(0, 0, 0, 0.3)'
      : '0 -2px 10px rgba(0, 0, 0, 0.1)',
  transform: visible ? 'translateY(0)' : 'translateY(100%)',
  transition: 'transform 0.3s ease-in-out',
  '@media (max-width: 1000px)': {
    display: 'flex',
  },
}));

const NavIconButton = styled(IconButton)<{ active?: boolean }>(
  ({ theme, active }) => ({
    color: active ? theme.palette.primary.main : theme.palette.text.primary,
    padding: theme.spacing(1.5),
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(29, 155, 240, 0.15)'
          : 'rgba(29, 155, 240, 0.1)',
    },
    '& .MuiSvgIcon-root': {
      fontSize: '28px',
    },
  })
);

const FloatingPostButton = styled(IconButton)<{ visible?: boolean }>(({ theme, visible = true }) => ({
  position: 'fixed',
  bottom: '80px',
  right: theme.spacing(2),
  width: '56px',
  height: '56px',
  backgroundColor: theme.palette.primary.main,
  color: '#fff',
  boxShadow: '0 4px 12px rgba(29, 155, 240, 0.4)',
  zIndex: 1000,
  display: 'none',
  transform: visible ? 'scale(1)' : 'scale(0)',
  opacity: visible ? 1 : 0,
  transition: 'transform 0.3s ease-in-out, opacity 0.3s ease-in-out',
  '&:hover': {
    backgroundColor: theme.palette.primary.dark,
    transform: visible ? 'scale(1.05)' : 'scale(0)',
  },
  '&:active': {
    transform: 'scale(0.95)',
  },
  '@media (max-width: 1000px)': {
    display: 'flex',
  },
}));

const DrawerHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: theme.spacing(2),
  borderBottom: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(21, 32, 43, 0.95)'
      : 'rgba(255, 255, 255, 0.95)',
}));

const DrawerContent = styled(Box)(({ theme }) => ({
  padding: theme.spacing(2),
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  height: '100%',
  overflow: 'auto', // Allow scrolling for content
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgb(21, 32, 43)'
      : 'rgb(255, 255, 255)',
}));

const MenuButton = styled('button')<{ active?: boolean }>(
  ({ theme, active }) => ({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(2),
    padding: theme.spacing(1.5, 2),
    borderRadius: '12px',
    border: 'none',
    backgroundColor: active
      ? theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.1)'
      : 'transparent',
    cursor: 'pointer',
    fontSize: '18px',
    fontWeight: active ? 600 : 400,
    color: active ? theme.palette.primary.main : theme.palette.text.primary,
    transition: 'all 0.2s ease',
    width: '100%',
    textAlign: 'left',
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(29, 155, 240, 0.15)'
          : 'rgba(29, 155, 240, 0.1)',
    },
    '&:disabled': {
      opacity: 0.5,
      cursor: 'not-allowed',
    },
  })
);

const Divider = styled('div')(({ theme }) => ({
  height: '1px',
  backgroundColor: theme.palette.divider,
  margin: theme.spacing(1, 0),
}));

interface MobileNavigationProps {
  activePage?: string;
  onNavigate: (page: string) => void;
  onTweet: () => void;
  visible?: boolean;
  showFloatingButton?: boolean; // Control whether to show the floating post button
}

export function MobileNavigation({
  activePage = 'home',
  onNavigate,
  onTweet,
  visible = true,
  showFloatingButton = true,
}: MobileNavigationProps) {
  const { auth } = useGlobal();
  const hasUnread = useAtomValue(hasUnreadNotificationsAtom);
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleNavClick = (page: string) => {
    if (
      page === 'profile' ||
      page === 'notifications' ||
      page === 'blocked' ||
      (!DISABLE_SUBSCRIPTIONS && page === 'groups')
    ) {
      if (!auth?.name) return;
    }
    onNavigate(page);
  };

  const handleTweetClick = () => {
    if (!auth?.name) return;
    onTweet();
  };

  const handleDrawerToggle = () => {
    setDrawerOpen(!drawerOpen);
  };

  const handleMenuItemClick = (page: string) => {
    if (
      page === 'profile' ||
      page === 'notifications' ||
      page === 'blocked' ||
      (!DISABLE_SUBSCRIPTIONS && page === 'groups')
    ) {
      if (!auth?.name) return;
    }
    onNavigate(page);
    setDrawerOpen(false);
  };

  return (
    <>
      {/* Bottom Navigation Bar */}
      <MobileBottomNav visible={visible}>
        <NavIconButton
          active={activePage === 'home'}
          onClick={() => handleNavClick('home')}
          aria-label="Home"
        >
          <HomeIcon />
        </NavIconButton>

        <NavIconButton
          active={activePage === 'search'}
          onClick={() => handleNavClick('search')}
          aria-label="Search"
        >
          <SearchIcon />
        </NavIconButton>

        <NavIconButton
          active={activePage === 'notifications'}
          onClick={() => handleNavClick('notifications')}
          disabled={!auth?.name}
          aria-label="Notifications"
        >
          <Badge
            color="primary"
            variant="dot"
            invisible={!hasUnread}
            sx={{
              '& .MuiBadge-dot': {
                backgroundColor: '#1d9bf0',
                boxShadow: '0 0 0 2px rgba(0, 0, 0, 0.1)',
              },
            }}
          >
            <NotificationsIcon
              sx={{
                color: hasUnread ? '#1d9bf0' : 'inherit',
                transition: 'color 0.2s ease',
              }}
            />
          </Badge>
        </NavIconButton>

        <NavIconButton
          active={activePage === 'profile'}
          onClick={() => handleNavClick('profile')}
          disabled={!auth?.name}
          aria-label="Profile"
        >
          <PersonIcon />
        </NavIconButton>

        <NavIconButton onClick={handleDrawerToggle} aria-label="More options">
          <MenuIcon />
        </NavIconButton>
      </MobileBottomNav>

      {/* Floating Post Button - only show when showFloatingButton is true */}
      {showFloatingButton && (
        <FloatingPostButton
          visible={visible}
          onClick={handleTweetClick}
          disabled={!auth?.name}
          aria-label="Create post"
        >
          <AddIcon />
        </FloatingPostButton>
      )}

      {/* Side Drawer for Additional Options */}
      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={handleDrawerToggle}
        sx={{
          '& .MuiDrawer-paper': {
            width: '85vw',
            maxWidth: '350px',
          },
        }}
      >
        <DrawerHeader>
          <Box sx={{ fontSize: '20px', fontWeight: 700 }}>Menu</Box>
          <IconButton onClick={handleDrawerToggle} aria-label="Close menu">
            <CloseIcon />
          </IconButton>
        </DrawerHeader>

        <DrawerContent>
          {/* Name Switcher */}
          <NameSwitcher />

          <Divider />

          {/* Additional Navigation Options */}
          {!isPublicNode && (
            <MenuButton
              active={activePage === 'blocked'}
              onClick={() => handleMenuItemClick('blocked')}
              disabled={!auth?.name}
            >
              <BlockIcon />
              Blocked Users
            </MenuButton>
          )}

          {!DISABLE_SUBSCRIPTIONS && (
            <MenuButton
              active={activePage === 'groups'}
              onClick={() => handleMenuItemClick('groups')}
              disabled={!auth?.name}
            >
              <GroupsIcon />
              Subscriptions
            </MenuButton>
          )}
        </DrawerContent>
      </Drawer>
    </>
  );
}
