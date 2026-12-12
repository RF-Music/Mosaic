import { NativeTabs } from 'expo-router/native-tabs';

import { C } from '@/constants/theme';

// The real iOS tab bar (Liquid Glass on iOS 26 and later): Home, Listen, the day's Song/Word of the Day
// (labelled with today's date, like the home-screen app), Profile, and search in its own round button.
export default function AppTabs() {
  const now = new Date();
  const today = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;

  return (
    <NativeTabs
      tintColor={C.ink}
      iconColor={{ default: C.faint, selected: C.ink }}
      labelStyle={{ default: { color: C.faint }, selected: { color: C.ink } }}
      backgroundColor={C.bg}
      minimizeBehavior="never">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="listen">
        <NativeTabs.Trigger.Label>Listen</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ear" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Label>{today}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="circle.lefthalf.filled" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="search" role="search">
        <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
