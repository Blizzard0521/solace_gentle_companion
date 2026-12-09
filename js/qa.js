// qa.js – matches a spoken (or tapped) question to one of our Q&A entries by keywords.
// No AI and no network: normalise the text, count matching keywords, pick the best.
// So every answer is predictable and comes from our own checked content.

// Lower-case, unify Unicode forms and turn punctuation into spaces.
// \p{L} = any letter, \p{M} = combining marks (needed for Tamil), \p{N} = digits – in any script.
export function normalise(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Does the keyword appear in the text?
// - Latin-script keywords must start at a word boundary, so "ic" doesn't match "certificate".
// - Chinese/Tamil keywords match anywhere: Chinese has no spaces between words,
//   and Tamil adds endings to words (வாரிசு → வாரிசுகளும்).
function contains(text, keyword) {
  const kw = normalise(keyword);
  return /^[a-z0-9 -]+$/.test(kw) ? ` ${text}`.includes(` ${kw}`) : text.includes(kw);
}

// Score = matching keywords; a two-word keyword counts 2 because it is more specific
function score(text, keywords) {
  return keywords.reduce((sum, kw) => sum + (contains(text, kw) ? kw.split(' ').length : 0), 0);
}

// Best-scoring entry among the given languages' keywords, or null if nothing matched
function best(text, qaList, langs) {
  let top = null;
  let topScore = 0;
  for (const entry of qaList) {
    const s = Math.max(...langs.map((l) => (entry[l] ? score(text, entry[l].keywords) : 0)));
    if (s > topScore) { top = entry; topScore = s; }   // ties: the first entry wins
  }
  return top;
}

// Try the chosen language first, then the others – Malaysians often mix languages,
// e.g. "what is surat kuasa?" in English, or "how long ke?" in BM.
export function findAnswer(question, qaList, lang) {
  const text = normalise(question);
  const others = ['en', 'ms', 'zh', 'ta'].filter((l) => l !== lang);
  return best(text, qaList, [lang]) || best(text, qaList, others);
}
