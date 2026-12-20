/**
 * "Did you mean …?" for searches with no results (C3). Compares each query word with a
 * vocabulary built from product names, brands and category names, and replaces it with the
 * closest word within a small edit distance. Good enough for a catalog of a few thousand
 * products; switch to Postgres pg_trgm similarity if the catalog grows well beyond that.
 */
export function suggestQuery(
  query: string,
  vocabulary: ReadonlySet<string>,
): string | null {
  const words = tokenize(query);
  if (!words.length) return null;

  let changed = false;
  const corrected = words.map((word) => {
    if (vocabulary.has(word) || word.length < 3) return word;
    const best = closest(word, vocabulary);
    if (best) changed = true;
    return best ?? word;
  });
  return changed ? corrected.join(' ') : null;
}

/** Lower-cased words of 2+ letters, Arabic and Latin alike. */
export function tokenize(text: string): string[] {
  return text
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2);
}

function closest(word: string, vocabulary: ReadonlySet<string>): string | null {
  // Allow 1 edit for short words, 2 for longer ones.
  const limit = word.length <= 5 ? 1 : 2;
  let best: string | null = null;
  let bestDistance = limit + 1;
  for (const candidate of vocabulary) {
    if (Math.abs(candidate.length - word.length) > limit) continue;
    const d = editDistance(word, candidate, bestDistance);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

/** Damerau–Levenshtein (adjacent swaps count as one edit), stopping early past `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin >= max) return rowMin;
  }
  return d[a.length][b.length];
}
