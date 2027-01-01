// The rule as typed by the user: enough checks to show it safely. The engine keeps the last word, with the path of each error. Pure.
import type { Rule } from '../types';
import { describeRule } from './describe-rule';

export type RuleTextResult = { ok: true; rule: Rule } | { ok: false; error: string };

export function parseRuleText(text: string): RuleTextResult {
  try {
    return checkRule(JSON.parse(text));
  } catch (error) {
    return { ok: false, error: `This is not valid JSON: ${(error as Error).message}` };
  }
}

/** For what comes from storage, possibly edited by hand. */
export function isRule(value: unknown): value is Rule {
  return parseRuleText(JSON.stringify(value) ?? '').ok;
}

/** `{...}` as text, ready to be edited. */
export function ruleToText(rule: Rule): string {
  return JSON.stringify(rule, null, 2);
}

/** Same signals, whatever their names. */
export function isSameRule(a: Rule, b: Rule): boolean {
  return JSON.stringify([a.long, a.short]) === JSON.stringify([b.long, b.short]);
}

function checkRule(value: unknown): RuleTextResult {
  if (!isObject(value)) return { ok: false, error: 'A rule is a JSON object: { "version": 1, "long": { … } }.' };
  if (!isObject(value.long)) return { ok: false, error: '"long" is missing: the condition to be long.' };
  if (value.name !== undefined && typeof value.name !== 'string') return { ok: false, error: '"name" must be text.' };
  const untyped: string | null = findUntyped(value.long, 'long') ?? findUntyped(value.short, 'short');
  if (untyped !== null) return { ok: false, error: `${untyped}: every { … } needs a "type".` };
  const rule = value as unknown as Rule;
  return isReadable(rule) ? { ok: true, rule } : { ok: false, error: 'A condition cannot be read: a part of it is missing or of the wrong kind.' };
}

/** Path of the first object without a type, null when they all have one. */
function findUntyped(value: unknown, path: string): string | null {
  if (Array.isArray(value)) return firstFound(value.map((item, index) => [`${path}[${index}]`, item]));
  if (!isObject(value)) return null;
  if (typeof value.type !== 'string') return path;
  return firstFound(Object.entries(value).map(([key, item]) => [`${path}.${key}`, item]));
}

function firstFound(entries: [path: string, value: unknown][]): string | null {
  for (const [path, value] of entries) {
    const found: string | null = findUntyped(value, path);
    if (found !== null) return found;
  }
  return null;
}

/** The preview must be able to put it in words: `describeRule` fails on a missing side. */
function isReadable(rule: Rule): boolean {
  try {
    describeRule(rule);
    return true;
  } catch {
    return false;
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
