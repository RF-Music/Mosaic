import { ProfileView } from '@/components/profile-view';
import { S, useStore } from '@/lib/store';

// your own profile: the fourth page
export function ProfilePage() {
  useStore();
  if (!S.user) return null;
  return <ProfileView name={S.user} own />;
}
