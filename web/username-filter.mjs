// Made By Ritesh Rana, contact@riteshrana.engineer
// Offensive-username check shared by the page (instant feedback) and the
// leaderboard Worker (enforcement). The Worker bundles this file, so after
// editing it redeploy the Worker as well as the site.
//
// Names are already limited to 3-20 of [A-Za-z0-9_-]. Each name is checked in
// three spellings: as typed, with digits dropped, and with look-alike digits
// read as letters (sh1t -> shit). Short words that hide inside ordinary words
// ("ass" in "class") only match as whole words split on _ or -; unambiguous
// roots match anywhere, after removing separators and repeated letters.

// Matched anywhere in the name.
const ROOTS = [
  'fuck', 'cunt', 'bitch', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'asshole', 'asshat',
  'dickhead', 'cocksucker', 'motherf', 'porn', 'hitler', 'killyourself', 'jizz', 'bastard',
  'dildo', 'pedophile', 'wetback', 'tranny', 'blowjob', 'handjob',
  // "shit" alone is a whole word below: it hides in names like Yoshito and Ishita.
  'shithead', 'shitface', 'shitty', 'shitter', 'shitbag', 'shitshow', 'bullshit', 'horseshit', 'dipshit'
];

// Matched only as a whole word, because they appear inside innocent words.
const WORDS = new Set([
  'ass', 'arse', 'anal', 'anus', 'butt', 'cock', 'cum', 'dick', 'fag', 'penis', 'pussy',
  'sex', 'tit', 'tits', 'boob', 'boobs', 'rape', 'rapist', 'retard', 'retarded', 'nazi',
  'kys', 'kkk', 'pedo', 'spic', 'chink', 'kike', 'cuck', 'wank', 'wanker', 'piss', 'slag', 'fuk',
  'shit', 'shits', 'twat', 'twats'
]);

// Ordinary words that contain a root; removed before the root check.
const ALLOWED_PARTS = ['scunthorpe', 'snigger'];

const LOOKALIKES = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };

const squeeze = text => text.replace(/(.)\1+/g, '$1');          // fuuuck -> fuck
const squeezeToTwo = text => text.replace(/(.)\1{2,}/g, '$1$1'); // asss -> ass

// Each root becomes a pattern where every letter may repeat (fuuuck) but a
// double letter must stay at least double: nigger -> n+i+g{2,}e+r+. Squeezing
// doubles to one letter would match innocent words (niger, fagot).
const rootPattern = root => root.match(/(.)\1*/g)
  .map(run => run.length > 1 ? `${run[0]}{${run.length},}` : `${run}+`)
  .join('');
const ROOT_PATTERN = new RegExp(ROOTS.map(rootPattern).join('|'));

function spellings(name) {
  const lower = name.toLowerCase();
  const lookalike = lower
    .replace(/ph/g, 'f')
    .replace(/[0-9]/g, digit => LOOKALIKES[digit] ?? '')
    .replace(/v/g, 'u');
  return [lower, lower.replace(/[0-9]/g, ''), lookalike];
}

function hasBlockedWord(spelling) {
  const compact = spelling.replace(/[_-]+/g, '');
  const words = [...spelling.split(/[_-]+/), compact].filter(Boolean);
  return words.some(word => WORDS.has(word) || WORDS.has(squeezeToTwo(word)) || WORDS.has(squeeze(word)));
}

function hasBlockedRoot(spelling) {
  let compact = spelling.replace(/[_-]+/g, '');
  for (const part of ALLOWED_PARTS) compact = compact.split(part).join('');
  return ROOT_PATTERN.test(compact);
}

/**
 * @param {unknown} name
 * @returns {boolean} true when the name should be refused
 */
export function isOffensiveName(name) {
  if (typeof name !== 'string') return false;
  return spellings(name).some(spelling => hasBlockedWord(spelling) || hasBlockedRoot(spelling));
}
