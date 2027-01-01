// The strategies the user named and kept in this browser. Pure, except the two functions that read and write storage.
import type { Rule } from '../types';
import { readList, writeList } from './browser-list';
import { isObject, isRule } from './rule-text';

export interface SavedStrategy {
  /** Unique in the list, and also the name of its rule. */
  name: string;
  rule: Rule;
}

export const MAX_SAVED = 50;
/** `name` of schema/strategy-rule.schema.json. */
export const MAX_NAME_LENGTH = 120;

export type SaveOutcome = 'saved' | 'full' | 'refused';
/** What to tell the user when it was not saved. */
export const SAVE_PROBLEMS: Record<Exclude<SaveOutcome, 'saved'>, string> = {
  full: `You already have ${MAX_SAVED} strategies. Delete one first.`,
  refused: 'This browser refused to keep it: storage is blocked or full.',
};

/** One list per user: a browser may be shared. */
export function savedKey(userId: string): string {
  return `st.strategies.${userId}`;
}

export function readSaved(key: string): SavedStrategy[] {
  return readList(key, isSaved, MAX_SAVED);
}

export function writeSaved(key: string, saved: readonly SavedStrategy[]): boolean {
  return writeList(key, saved);
}

/** The same name is replaced in place. Null when the list is full: a strategy is never dropped to make room. */
export function withStrategy(saved: readonly SavedStrategy[], name: string, rule: Rule): SavedStrategy[] | null {
  const strategy: SavedStrategy = { name, rule: { ...rule, name } };
  if (saved.some((other) => other.name === name)) return saved.map((other) => (other.name === name ? strategy : other));
  return saved.length < MAX_SAVED ? [...saved, strategy] : null;
}

function isSaved(value: unknown): value is SavedStrategy {
  return isObject(value) && typeof value.name === 'string' && value.name !== '' && isRule(value.rule) && value.rule.name === value.name;
}
