import { NOSP } from './dict';

// how much room words take up in Montserrat, in ems, for picking a size they fit at (on a mosaic's tiles, a review's card)

// about how wide a word is (languages without spaces can break anywhere, so they never need shrinking)
function wordEm(word: string) {
  if (NOSP.test(word)) return 1;
  let n = 0;
  for (const c of word) n += /[iljI'’.,!:;]/.test(c) ? 0.3 : /[tfr]/.test(c) ? 0.41 : /[sczJ]/.test(c) ? 0.54 : /[mwMW]/.test(c) ? 1.03 : /[A-ZÀ-Þ]/.test(c) ? 0.76 : 0.645;
  return n;
}
// the longest word in some text
export const longest = (text: string) => Math.max(1, ...text.split(/[\s-]+/).map(wordEm));
// all of it, end to end on one line
export const wordsEm = (text: string) =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .reduce((n, w) => n + wordEm(w) + 0.27, 0);
