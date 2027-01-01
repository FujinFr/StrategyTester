import { describe, expect, it } from 'vitest';
import type { AssessmentDto, ScoreDto } from '../types';
import { REJECTED, SCORED } from './assessment.fixtures';
import { readToken } from './read-token';

const NOW = Date.parse('2026-12-24T10:05:10.000Z');
const labels = (assessment: AssessmentDto | null) => readToken(assessment, NOW).map(({ tone, label }) => `${tone}: ${label}`);

describe('readToken', () => {
  it('says the verdict, the critical risks, then selling back, activity and holders', () => {
    expect(labels(SCORED)).toEqual([
      'neutral: Watched', 'down: Critical risk', 'warn: Selling back may cost', 'warn: Traded a little', 'warn: Partly concentrated',
    ]);
    const texts = readToken(SCORED, NOW).map(({ text }) => text);
    expect(texts[0]).toMatch(/Judged 2 min ago, provisional/);
    expect(texts[1]).toBe('The creator sold 60% of their tokens.');
    expect(texts[2]).toContain('12.50 SOL');
    expect(texts[3]).toBe('64 buyers and 12 sellers in 5 minutes.');
    expect(texts[4]).toContain('28.00%, the creator 2.50%');
  });

  it('the colour follows the points: good from 70%, bad under 40%', () => {
    const score: ScoreDto = { ...SCORED.score!, risks: [], exit: { points: 14, max: 20 }, activity: { points: 7, max: 20 }, distribution: { points: 8, max: 20 } };
    expect(labels({ ...SCORED, score }).slice(1)).toEqual(['up: Easy to sell back', 'down: Hardly traded', 'warn: Partly concentrated']);
  });

  it('a part switched off in the score (0 points at most) is never called good', () => {
    const score: ScoreDto = { ...SCORED.score!, exit: { points: 0, max: 0 } };
    expect(labels({ ...SCORED, score })[2]).toMatch(/^neutral/);
  });

  it('a figure that was not measured is unknown, never bad', () => {
    const measures = { ...SCORED.measures, realSolLamports: null, distinctSellers: null, top10ShareBps: null };
    expect(labels({ ...SCORED, measures }).slice(2)).toEqual(['warn: Selling back: unknown', 'warn: Activity: unknown', 'warn: Holders: unknown']);
  });

  it('a rejected token has its verdict alone, a token without analysis says so', () => {
    expect(labels(REJECTED)).toEqual(['down: Rejected']);
    expect(readToken(REJECTED, NOW)[0]!.text).not.toMatch(/provisional/);
    expect(labels(null)).toEqual(['neutral: Not analysed']);
  });
});
