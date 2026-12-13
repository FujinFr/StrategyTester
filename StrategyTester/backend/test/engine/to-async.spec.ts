// toAsync adapts koffi's callback style (`fn.async(...args, (err, rc) => …)`) to a Promise: what a rejection
// carries must always be an Error, and the original reason must not be lost.
import { toAsync } from '../../src/engine/providers/native-engine.provider';

type KoffiFn = Parameters<typeof toAsync>[0];
type Callback = (err: unknown, rc: number) => void;

/** A stand-in for a koffi function whose `.async` answers with the given outcome. */
const koffiFn = (answer: (callback: Callback, args: unknown[]) => void): KoffiFn =>
  ({ async: (...args: unknown[]) => answer(args.pop() as Callback, args) }) as unknown as KoffiFn;

describe('toAsync', () => {
  it('resolves with the return code and forwards the arguments untouched', async () => {
    let received: unknown[] = [];
    const call = toAsync<(a: number, b: string) => Promise<number>>(koffiFn((callback, args) => { received = args; callback(null, 0); }));
    await expect(call(7, 'x')).resolves.toBe(0);
    expect(received).toEqual([7, 'x']);
  });

  it('resolves a non-zero code too (an engine error code is a result, not a rejection)', async () => {
    const call = toAsync<() => Promise<number>>(koffiFn((callback) => callback(undefined, 5)));
    await expect(call()).resolves.toBe(5);
  });

  it('rejects with the very same Error when koffi reports an Error', async () => {
    const failure = new Error('native crash');
    const call = toAsync<() => Promise<number>>(koffiFn((callback) => callback(failure, 0)));
    await expect(call()).rejects.toBe(failure);
  });

  it.each([['a string', 'boom'], ['an object', { code: 'E_BAD' }], ['a falsy number', 0], ['an empty string', '']])(
    'wraps %s in an Error and keeps it as the cause',
    async (_label, reason) => {
      const call = toAsync<() => Promise<number>>(koffiFn((callback) => callback(reason, 0)));
      const error: unknown = await call().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('koffi async call failed');
      expect((error as Error).cause).toBe(reason);
    },
  );
});
