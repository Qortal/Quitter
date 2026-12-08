import { GlobalProvider } from 'qapp-core';
import Layout from './styles/Layout';
import { publicSalt } from './qapp-config';
import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  rememberedFeedScrollTop,
  scrollPageToTop,
  settleRememberedFeedScroll,
} from './utils/pageScroll';
import { profileBasePath } from './utils/profileTabs';

export const AppWrapper = () => {
  const location = useLocation();
  const lastPathRef = useRef(location.pathname);

  // Before paint, so a page never shows a frame at the last page's offset.
  useLayoutEffect(() => {
    const from = lastPathRef.current;
    lastPathRef.current = location.pathname;
    // Another tab of the same profile: the profile places the page itself.
    const profile = profileBasePath(location.pathname);
    if (
      from !== location.pathname &&
      profile &&
      profile === profileBasePath(from)
    ) {
      return;
    }
    if (location.pathname === '/' && rememberedFeedScrollTop() != null) {
      return settleRememberedFeedScroll();
    }
    // Framed in Hub or GO the page scrolls inside #root, which the window's
    // scroll never reached: a post opened from far down the feed kept the
    // feed's offset and opened cut off at its bottom.
    scrollPageToTop('instant');
  }, [location.pathname]);
  return (
    <GlobalProvider
      config={{
        // Part of every identifier Torq publishes and searches: changing it
        // would hide every post, like and follow already on QDN.
        appName: 'quitter',
        auth: {
          // Once at startup, not every 3 minutes for the life of the app:
          // only Edit Profile reads it, and asks again as it opens (the
          // SuperLike dialog reads its own).
          balanceSetting: {
            onlyOnMount: true,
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
