import { memo } from 'react';

import { ProfileView } from '@/components/profile-view';
import { S, useSel } from '@/lib/store';

// your own profile: the fifth page
export const ProfilePage = memo(function ProfilePage() {
  const me = useSel(() => S.user);
  if (!me) return null;
  return <ProfileView name={me} own />;
});
