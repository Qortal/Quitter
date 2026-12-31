import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import ThemeProviderWrapper from './styles/theme/theme-provider.tsx';
import './index.css';
import { Routes } from './routes/Routes.tsx';
import { installErrorLog } from './utils/errorLog';
import {
  applyDocumentChrome,
  ensureQdnBaseHref,
  watchEmbeddedFrame,
  stripHubChromeSearch,
} from './utils/hubBoot';
import { installKeepLoadedFeedPosts } from './utils/keepLoadedFeedPosts';
import { installQdnFetchCache } from './utils/qdnMemoryCache';
import { loadStoredAvatars } from './utils/avatarStore';
import { loadHomeSnapshot } from './utils/homeSnapshot';
import {
  installBlockedResourceGuard,
  primeBlockedNames,
  restoreBlockedNames,
} from './utils/blockedNames';
import { RenderBoundary } from './components/RenderBoundary';

installErrorLog();
ensureQdnBaseHref();
applyDocumentChrome();
watchEmbeddedFrame();
stripHubChromeSearch();
installKeepLoadedFeedPosts();
installQdnFetchCache();
installBlockedResourceGuard();
// The block list from the last launch, then the first render at once: GO and
// browsers waited up to 2.8 s for Hub/GO's answer first. It follows behind.
restoreBlockedNames();
void primeBlockedNames();
// Avatars and the last Home page kept on this device, read while the
// first searches run.
void loadStoredAvatars();
void loadHomeSnapshot();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Outside the theme too: a theme that breaks leaves a message and
        Try again, not a white screen. */}
    <RenderBoundary label="Torq couldn’t be shown.">
      <ThemeProviderWrapper>
        <Routes />
      </ThemeProviderWrapper>
    </RenderBoundary>
  </StrictMode>
);
