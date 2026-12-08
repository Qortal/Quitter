import { useEffect } from 'react';
import { useGlobal } from 'qapp-core';
import { SocialApp } from './components/SocialApp';
import { qortalAvatarUrl } from './utils/mentionSearch';
import { forgetMissingAvatar } from './utils/missingAvatars';
import { alwaysCheckAvatar } from './utils/avatarStore';

function App() {
  const { auth } = useGlobal();
  // Your own avatar is asked for afresh each open, and this device's copy
  // checked, so one just published in Hub shows at once, not a day later.
  useEffect(() => {
    forgetMissingAvatar(auth?.name || undefined);
    alwaysCheckAvatar(auth?.name || undefined);
  }, [auth?.name]);

  return (
    <SocialApp
      userName={auth?.name || 'User'}
      userAvatar={auth?.name ? qortalAvatarUrl(auth.name) : undefined}
    />
  );
}

export default App;
