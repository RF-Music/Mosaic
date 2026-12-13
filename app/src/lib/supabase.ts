import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

// The same database as the website: accounts, logs, likes, follows, mosaics and messages all carry over.
// This is the public (publishable) key, the same one the website uses.
export const SUPABASE_URL = 'https://akzscmkkdzikwfrgfmxz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_bt6anw7GyR5bGKS_W5jXEQ_yFQnsCpD';

// Signing in is remembered on the phone, so the app opens signed in next time
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

// keep the sign-in fresh only while the app is open
AppState.addEventListener('change', (s) => {
  if (s === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

// the website's own server (Cloudflare): word meanings and artwork
export const SITE = 'https://mosaicmusic.freddiepeyy.workers.dev';
