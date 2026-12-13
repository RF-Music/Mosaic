import { useLocalSearchParams } from 'expo-router';

import { ProfileView } from '@/components/profile-view';
import { S, useStore } from '@/lib/store';

// someone's profile, slid in over the four pages
export default function UserScreen() {
  useStore();
  const { name } = useLocalSearchParams<{ name: string }>();
  const n = String(name || '');
  return <ProfileView name={n} own={n === S.user} />;
}
