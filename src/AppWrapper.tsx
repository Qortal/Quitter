import { GlobalProvider } from 'qapp-core';
import Layout from './styles/Layout';
import { publicSalt } from './qapp-config';
import { Component, useLayoutEffect, useRef } from 'react';
import {
  useLocation,
  useNavigationType,
  type Location,
} from 'react-router-dom';
import { scrollPageToTop } from './utils/pageScroll';
import {
  beginPage,
  isHomePath,
  restorePagePlace,
  savePagePlace,
} from './utils/pagePlaces';
import { isReturningInHistory } from './utils/hubLocation';
import { profileBasePath } from './utils/profileTabs';

/**
 * Saves the page being left while it is still on screen. Only a class gets
 * that moment (getSnapshotBeforeUpdate); an effect runs once it is gone.
 */
class PagePlaceKeeper extends Component<{ location: Location; back: boolean }> {
  getSnapshotBeforeUpdate(previous: { location: Location }) {
    const { location, back } = this.props;
    if (previous.location.pathname !== location.pathname) {
      savePagePlace(previous.location);
      beginPage(location, back);
    }
    return null;
  }

  // React wants it beside getSnapshotBeforeUpdate.
  componentDidUpdate() {}

  render() {
    return null;
  }
}

export const AppWrapper = () => {
  const location = useLocation();
  const navigationType = useNavigationType();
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
    // A Rev or guide opened from a link shows over Home, which stays put.
    if (
      from !== location.pathname &&
      isHomePath(from) &&
      isHomePath(location.pathname)
    ) {
      return;
    }
    if (from !== location.pathname) return restorePagePlace(location);
    // Framed in Hub or GO the page scrolls inside #root, which the window's
    // scroll never reached: a post opened from far down the feed kept the
    // feed's offset and opened cut off at its bottom.
    scrollPageToTop('instant');
    // The query belongs to the page; a new one alone moves nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      <PagePlaceKeeper
        location={location}
        // Hub's and GO's Back open the page as a new one, but say so first.
        back={navigationType === 'POP' || isReturningInHistory()}
      />
      <Layout />
    </GlobalProvider>
  );
};
