import { expect, it } from 'vitest';
import { decodeCsv } from './csv-file';

it('reads UTF-8 and drops its byte order mark', () => {
  expect(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x40, 0xc3, 0xa9]).buffer)).toBe('@é');
});

it('reads the Windows encoding of Excel', () => {
  expect(decodeCsv(new Uint8Array([0x40, 0xe9]).buffer)).toBe('@é');
});

it('reads the "Unicode text" of Excel', () => {
  expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x40, 0x00, 0xe9, 0x00]).buffer)).toBe('@é');
});
