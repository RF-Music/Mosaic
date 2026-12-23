import { useLocalSearchParams } from 'expo-router';

import { ProfileView } from '@/components/profile-view';
import { S, useSel } from '@/lib/store';

// someone's profile, slid in over the five pages
export default function UserScreen() {
  const me = useSel(() => S.user);
  const { name } = useLocalSearchParams<{ name: string }>();
  const n = String(name || '');
  return <ProfileView name={n} own={n === me} />;
}
