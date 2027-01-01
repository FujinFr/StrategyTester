import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Rule } from '../types';
import { toPreset } from './preset-strategies';
import { MAX_SAVED, readSaved, savedKey, withStrategy, writeSaved, type SavedStrategy } from './saved-strategies';

const KEY = savedKey('u1');
const rule = (value: number): Rule => ({ version: 1, name: 'From the AI', long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value } } });

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it('keeps a strategy under its own name, one list per user', () => {
  const list = withStrategy([], 'Mine', rule(1))!;
  expect(list).toEqual([{ name: 'Mine', rule: { ...rule(1), name: 'Mine' } }]);
  expect(writeSaved(KEY, list)).toBe(true);
  expect(readSaved(KEY)).toEqual(list);
  expect(readSaved(savedKey('u2'))).toEqual([]);
});

it('replaces the same name in place, and refuses one more when full instead of dropping one', () => {
  const full: SavedStrategy[] = Array.from({ length: MAX_SAVED }, (_, i) => ({ name: `S${i}`, rule: rule(i) }));
  expect(withStrategy(full, 'One more', rule(1))).toBeNull();
  const replaced = withStrategy(full, 'S3', rule(99))!;
  expect(replaced).toHaveLength(MAX_SAVED);
  expect(replaced[3]).toEqual({ name: 'S3', rule: { ...rule(99), name: 'S3' } });
});

it('drops what was edited by hand into something unusable, keeps the rest', () => {
  const good = { name: 'Good', rule: { ...rule(1), name: 'Good' } };
  localStorage.setItem(KEY, JSON.stringify([null, { name: 'No rule' }, { name: '', rule: rule(1) }, { name: 'Broken', rule: { long: {} } }, good]));
  expect(readSaved(KEY)).toEqual([good]);
});

it('a browser that refuses to store says so and never throws', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  expect(writeSaved(KEY, [])).toBe(false);
});

it('is offered with its conditions as description', () => {
  expect(toPreset({ name: 'Mine', rule: rule(5) }).description).toMatch(/^Long when .*5\.$/);
  expect(toPreset({ name: 'Mine', rule: { ...rule(5), short: rule(3).long } }).description).toMatch(/Short when .*3\.$/);
});
