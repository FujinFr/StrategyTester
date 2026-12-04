// Rule AST → one line of readable text, for the preview the user confirms. Pure, no React.
// Generic on purpose: an indicator the schema adds later reads as TYPE(params) without a code change.
import type { Rule, RuleNode } from '../types';

const COMPARE: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤', eq: '=', neq: '≠' };
const ARITH: Record<string, string> = { add: '+', sub: '−', mul: '×', div: '÷' };
const CROSS: Record<string, string> = { crosses_above: 'crosses above', crosses_below: 'crosses below' };

export function describeRule(rule: Rule): { long: string; short?: string } {
  return { long: describeNode(rule.long), short: rule.short ? describeNode(rule.short) : undefined };
}

export function describeNode(node: RuleNode): string {
  const { type } = node;
  if (type === 'const') return String(node.value);
  if (type === 'field') return String(node.name);
  if (has(COMPARE, type)) return `${child(node.left)} ${COMPARE[type]} ${child(node.right)}`;
  if (has(ARITH, type)) return `(${child(node.left)} ${ARITH[type]} ${child(node.right)})`;
  if (has(CROSS, type)) return `${child(node.left)} ${CROSS[type]} ${child(node.right)}`;
  if (type === 'between') return `${child(node.value)} between ${child(node.low)} and ${child(node.high)}`;
  if (type === 'rising' || type === 'falling') {
    const over = node.lookback === undefined ? '' : ` over ${String(node.lookback)} bars`;
    return `${child(node.source)} ${type}${over}`;
  }
  if (type === 'and' || type === 'or') {
    return `(${(node.operands as RuleNode[]).map(describeNode).join(` ${type.toUpperCase()} `)})`;
  }
  if (type === 'not') return `NOT (${child(node.operand)})`;
  return describeIndicator(node);
}

/** TYPE(source, other params…).output — `source` first, the rest in the order received. */
function describeIndicator({ type, source, output, ...params }: RuleNode): string {
  const args: string[] = [
    ...(source === undefined ? [] : [child(source)]),
    ...Object.values(params).map(String),
  ];
  const call = args.length > 0 ? `${type.toUpperCase()}(${args.join(', ')})` : type.toUpperCase();
  return output === undefined ? call : `${call}.${String(output)}`;
}

function child(node: unknown): string {
  return describeNode(node as RuleNode);
}

/** Own keys only: `'constructor' in {}` is true, and an unknown type must fall back to TYPE(params). */
function has(map: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key);
}
