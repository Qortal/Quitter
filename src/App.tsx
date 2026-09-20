import { useGlobal } from 'qapp-core';
import { SocialApp } from './components/SocialApp';
import { qortalAvatarUrl } from './utils/mentionSearch';

function App() {
  const { auth } = useGlobal();

  return (
    <SocialApp
      userName={auth?.name || 'User'}
      userAvatar={auth?.name ? qortalAvatarUrl(auth.name) : undefined}
    />
  );
}

export default App;
