import { Image, type ImageRef } from 'expo-image';

/* Covers got ready ahead of time, for the walls of them: the sign-in page's, and Song of the Day's opening. Each is fetched and decoded
   once, away from what's on screen, and then handed to every tile that shows it. So a tile is drawn with its cover already on it (none
   can pop in late, or flash what's behind it first), and a wall takes no more loading than the few dozen different covers on it.
   Each wall has a box of its own, and empties it when it's finished with. */
export function coverBox() {
  let got = new Map<string, ImageRef>(),
    going = new Map<string, Promise<ImageRef | null>>();
  // a cover that's ready, or null
  const now = (url: string) => got.get(url) || null;
  // a cover, as soon as it's ready (null if it can't be had)
  function get(url: string): Promise<ImageRef | null> {
    const r = got.get(url);
    if (r) return Promise.resolve(r);
    const was = going.get(url);
    if (was) return was;
    const mine = got,
      p = Image.loadAsync(url).then(
        (x) => {
          mine.set(url, x);
          return x;
        },
        () => null,
      );
    going.set(url, p);
    // (one that couldn't be had can be asked for again)
    p.then((r) => {
      if (!r && going.get(url) === p) going.delete(url);
    });
    return p;
  }
  // several: settles once enough of them are ready, or every one has been tried, or ms have gone by, whichever comes first
  function some(urls: string[], enough = urls.length, ms = 10000): Promise<void> {
    const l = [...new Set(urls)];
    return new Promise((done) => {
      if (!l.length) return done();
      let ok = 0,
        tried = 0;
      const tm = setTimeout(done, ms);
      l.forEach((u) =>
        get(u).then((r) => {
          tried++;
          if (r) ok++;
          if (ok < enough && tried < l.length) return;
          clearTimeout(tm);
          done();
        }),
      );
    });
  }
  // whichever's ready, or null
  function any() {
    const l = [...got.values()];
    return l.length ? l[Math.floor(Math.random() * l.length)] : null;
  }
  // finished with: they're let go as soon as nothing is showing them
  function clear() {
    got = new Map();
    going = new Map();
  }
  return { now, get, some, any, clear };
}
