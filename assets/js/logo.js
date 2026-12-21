// The wordmark, drawn on a grid. The flat SVG logo and the 3D one made of
// cubes both come from these letters. Baseline is the last row.
const stem = (n, r) => Array(n).fill(r);
export const LETTERS = {
  b: [...stem(4, '###......'), '########.', '#########', ...stem(6, '###...###'), '#########', '########.'],
  l: stem(14, '###'),
  a: ['########.', '#########', '......###', '......###', '.########', '#########', '###...###', '###...###', '#########', '.########'],
  s: ['.########', '#########', '###......', '###......', '########.', '.########', '......###', '......###', '#########', '########.'],
  t: [...stem(3, '###....'), '#######', '#######', ...stem(6, '###....'), '#######', '.######'],
  w: [...stem(8, '###..###..###'), '#############', '.###########.'],
  v: [...stem(5, '###...###'), ...stem(2, '.###.###.'), '.#######.', '..#####..', '...###...'],
  e: ['.#######.', '#########', '###...###', '###...###', '#########', '#########', '###......', '###......', '#########', '.########'],
  r: ['.######', '#######', ...stem(8, '###....')],
};

// Cells of a word as [x, y] with y up and the baseline at 0.
export function word_cells(word, gap = 2) {
  const cells = [];
  let x = 0;
  for (const ch of word) {
    const rows = LETTERS[ch];
    rows.forEach((row, j) => [...row].forEach((c, i) => {
      if (c === '#') cells.push([x + i, rows.length - 1 - j]);
    }));
    x += rows[0].length + gap;
  }
  return { cells, width: x - gap };
}
