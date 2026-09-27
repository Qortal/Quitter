import { GlobalProvider } from 'qapp-core';
import Layout from './styles/Layout';
import { publicSalt } from './qapp-config';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  rememberedFeedScrollTop,
  settleRememberedFeedScroll,
} from './utils/pageScroll';

export const AppWrapper = () => {
  const location = useLocation();

  useEffect(() => {
    if (location.pathname === '/' && rememberedFeedScrollTop() != null) {
      return settleRememberedFeedScroll();
    }
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant',
    });
  }, [location.pathname]);
  return (
    <GlobalProvider
      config={{
        appName: 'quitter', // change to your own
        auth: {
          balanceSetting: {
            interval: 180000,
            onlyOnMount: false,
          },
          authenticateOnMount: true,
        },
        publicSalt: publicSalt,
      }}
    >
      <Layout />
    </GlobalProvider>
  );
};
