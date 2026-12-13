import AsyncStorage from '@react-native-async-storage/async-storage';

// Small things kept on this phone (your look, recent searches, what you've seen in Listen...), read straight away like the
// website's localStorage: everything is loaded into memory once at start-up, and writes go to the phone behind the scenes.
const MEM = new Map<string, unknown>();
const PRE = 'mosaic:';
let ready: Promise<void> | null = null;

export function kvInit() {
  if (!ready)
    ready = (async () => {
      try {
        const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PRE));
        const pairs = await AsyncStorage.multiGet(keys);
        for (const [k, v] of pairs) {
          if (v == null) continue;
          try {
            MEM.set(k.slice(PRE.length), JSON.parse(v));
          } catch {}
        }
      } catch {}
    })();
  return ready;
}

export function kvGet<T>(k: string, d: T): T {
  return MEM.has(k) ? (MEM.get(k) as T) : d;
}

export function kvSet(k: string, v: unknown) {
  MEM.set(k, v);
  AsyncStorage.setItem(PRE + k, JSON.stringify(v)).catch(() => {});
}

export function kvDel(k: string) {
  MEM.delete(k);
  AsyncStorage.removeItem(PRE + k).catch(() => {});
}
