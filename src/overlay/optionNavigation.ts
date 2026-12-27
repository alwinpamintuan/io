// Follow the rendered grid, including incomplete rows and disabled cells.
export function nextOption<T extends Pick<HTMLElement, 'offsetLeft' | 'offsetTop' | 'offsetWidth'>>(
  items: readonly T[], current: T, key: string,
): T | undefined {
  if (key === 'Home') return items[0];
  if (key === 'End') return items.at(-1);
  const vertical = key === 'ArrowDown' || key === 'ArrowUp';
  if (!vertical && key !== 'ArrowLeft' && key !== 'ArrowRight') return;
  const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
  if (vertical) {
    const rows = [...new Set(items.map(item => item.offsetTop))];
    if (rows.length > 1) {
      const row = rows[(rows.indexOf(current.offsetTop) + step + rows.length) % rows.length];
      const center = (item: T) => item.offsetLeft + item.offsetWidth / 2;
      const distance = (item: T) => Math.abs(center(item) - center(current));
      return items.filter(item => item.offsetTop === row)
        .reduce((a, b) => distance(a) <= distance(b) ? a : b);
    }
  }
  return items[(items.indexOf(current) + step + items.length) % items.length];
}

export class ChoiceSearch {
  private length = 0;
  private last = 0;

  reset() { this.length = 0; }

  find(labels: string[], current: number, key: string, now: number): number {
    // Derive the prefix from the focused label without storing typed characters.
    const letter = key.toLowerCase();
    const prefix = now - this.last > 700 ? '' : labels[current]!.slice(0, this.length).toLowerCase();
    // Repeating a letter cycles matches. Extending a prefix includes the current match.
    const query = prefix === letter ? letter : prefix + letter;
    this.last = now;
    const start = current + (query === letter ? 1 : 0);
    for (let i = 0; i < labels.length; i++) {
      const index = (start + i) % labels.length;
      if (labels[index]!.toLowerCase().startsWith(query)) {
        this.length = query.length;
        return index;
      }
    }
    this.reset();
    return -1;
  }
}
