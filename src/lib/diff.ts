export interface DiffLine {
  type: 'equal' | 'added' | 'removed';
  text: string;
  oldNum: number | null;
  newNum: number | null;
}

/**
 * Lightweight LCS line-level diff viewer inspired by Myers diff.
 * Falls back to sentence splitting when both blocks are single long paragraphs
 * so academic essays and proposals still show clear additions/deletions.
 */
export function computeTextDiff(beforeRaw: string, afterRaw: string): DiffLine[] {
  const before = (beforeRaw || '').trim();
  const after = (afterRaw || '').trim();

  if (!before && !after) return [];
  if (!before) {
    return after.split(/\r?\n/).map((line, i) => ({
      type: 'added' as const,
      text: line,
      oldNum: null,
      newNum: i + 1,
    }));
  }

  let a = before.split(/\r?\n/);
  let b = after.split(/\r?\n/);

  // If both inputs are single paragraphs, split on sentence boundaries for readable diffs
  if (a.length === 1 && b.length === 1 && (before.length > 80 || after.length > 80)) {
    a = before.split(/(?<=[.!?])\s+/).filter(Boolean);
    b = after.split(/(?<=[.!?])\s+/).filter(Boolean);
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let oldNum = 1;
  let newNum = 1;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'equal', text: a[i], oldNum, newNum });
      i += 1;
      j += 1;
      oldNum += 1;
      newNum += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'removed', text: a[i], oldNum, newNum: null });
      i += 1;
      oldNum += 1;
    } else {
      result.push({ type: 'added', text: b[j], oldNum: null, newNum });
      j += 1;
      newNum += 1;
    }
  }
  while (i < m) {
    result.push({ type: 'removed', text: a[i], oldNum, newNum: null });
    i += 1;
    oldNum += 1;
  }
  while (j < n) {
    result.push({ type: 'added', text: b[j], oldNum: null, newNum });
    j += 1;
    newNum += 1;
  }

  return result;
}
