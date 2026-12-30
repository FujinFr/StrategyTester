import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadCsv, toCsv } from './csv';

describe('toCsv', () => {
  it('writes the header then one line per row, numbers in full', () => {
    expect(toCsv(['side', 'price'], [['LONG', 0.00001234], ['SHORT', -2.5]])).toBe('side,price\r\nLONG,0.00001234\r\nSHORT,-2.5\r\n');
  });

  it('quotes what would break a line, and leaves a missing number empty', () => {
    expect(toCsv(['a', 'b'], [['x,"y"\nz', NaN]])).toBe('a,b\r\n"x,""y""\nz",\r\n');
  });
});

describe('downloadCsv', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a link that carries the file name, then frees the file and the link', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: revoke }); // jsdom has neither
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(`${this.download} ${this.href}`);
    });
    downloadCsv('trades.csv', 'a\r\n');
    expect(clicked).toEqual(['trades.csv blob:x']);
    expect(document.querySelector('a')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
