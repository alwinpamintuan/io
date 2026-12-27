import { describe, expect, it } from 'vitest';
import { ChoiceSearch, nextOption } from './optionNavigation';

const cell = (offsetLeft: number, offsetTop = 0, offsetWidth = 10) => ({ offsetLeft, offsetTop, offsetWidth });

describe('option navigation', () => {
  it('wraps a single row and jumps to either end', () => {
    const first = cell(0), last = cell(20);
    const row = [first, cell(10), last];
    expect(nextOption(row, first, 'ArrowUp')).toBe(last);
    expect(nextOption(row, last, 'ArrowDown')).toBe(first);
    expect(nextOption(row, last, 'Home')).toBe(first);
    expect(nextOption(row, first, 'End')).toBe(last);
    expect(nextOption(row, first, 'Tab')).toBeUndefined();
  });

  it('moves to the nearest center in a staggered or incomplete row', () => {
    const top = cell(20), bottom = cell(0, 20, 30);
    const grid = [cell(0), cell(10), top, cell(0, 10), cell(10, 10, 30), bottom];
    expect(nextOption(grid, top, 'ArrowDown')).toBe(grid[4]);
    expect(nextOption(grid, top, 'ArrowUp')).toBe(bottom);
    expect(nextOption(grid, bottom, 'ArrowDown')).toBe(grid[1]);
    expect(nextOption(grid, top, 'ArrowRight')).toBe(grid[3]);
    expect(nextOption(grid, bottom, 'ArrowLeft')).toBe(grid[4]);
  });

  it('extends a case-insensitive prefix and cycles repeated letters', () => {
    const labels = ['Escape', 'KeyG', 'KeyH', 'Enter'];
    const search = new ChoiceSearch();
    expect(search.find(labels, 0, 'k', 10)).toBe(1);
    expect(search.find(labels, 1, 'K', 20)).toBe(2);
    expect(search.find(labels, 2, 'e', 30)).toBe(2);
    expect(search.find(labels, 2, 'y', 40)).toBe(2);
    expect(search.find(labels, 2, 'G', 50)).toBe(1);
    expect(search.find(labels, 1, 'e', 1000)).toBe(3);
    expect(search.find(labels, 3, 'e', 1100)).toBe(0);
    expect(search.find(labels, 0, 'z', 1200)).toBe(-1);
    expect(search.find(labels, 0, 'k', 1300)).toBe(1);
  });
});
