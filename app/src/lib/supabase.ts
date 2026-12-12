import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';

// The same database as the website: accounts, reviews, likes and follows all carry over.
// This is the public (publishable) key, the same one the website uses.
export const SUPABASE_URL = 'https://akzscmkkdzikwfrgfmxz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_bt6anw7GyR5bGKS_W5jXEQ_yFQnsCpD';

// Signing in comes later; for now the app only reads what anyone can see.
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
