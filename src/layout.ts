/** A rectangle in terminal cells, with the right and bottom edges excluded. */
export interface Rect {
  x: number;
  y: number;
  columns: number;
  rows: number;
}

/** Positive sizes are fixed, negative sizes share the remaining space by weight. */
export function split(rect: Rect, axis: 'rows' | 'columns', sizes: readonly number[], gap = 0): Rect[] {
  const length = rect[axis];
  if (!Number.isSafeInteger(length) || length < 0 || !Number.isSafeInteger(gap) || gap < 0 ||
      sizes.some(size => !Number.isSafeInteger(size))) {
    throw new RangeError('Expected integer sizes and non-negative length and gap');
  }
  const position = axis === 'rows' ? 'y' : 'x';
  let fixed = 0;
  let weight = 0;
  for (const size of sizes) {
    if (size < 0) weight -= size;
    else fixed += size;
  }
  const space = Math.max(0, length - fixed - gap * (sizes.length - 1));
  let offset = 0;
  let used = 0;
  let allocated = 0;
  return sizes.map(size => {
    if (size < 0) {
      used -= size;
      // Round cumulative boundaries so the last flexible part gets the remainder.
      const end = Math.round(space * used / weight);
      size = end - allocated;
      allocated = end;
    }
    const span = Math.min(size, length - offset);
    const part = { ...rect, [position]: rect[position] + offset, [axis]: span };
    offset = Math.min(length, offset + span + gap);
    return part;
  });
}

/** Shorten a single-cell label to fit, counting the ellipsis in the limit. */
export function truncate(value: string, columns: number): string {
  columns = Math.floor(columns);
  if (!(columns > 0)) return '';
  const chars = Array.from(value);
  return chars.length <= columns ? value : chars.slice(0, columns - 1).join('') + '…';
}
