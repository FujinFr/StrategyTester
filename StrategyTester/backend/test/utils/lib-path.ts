// Path of the native lib for the tests: ENGINE_LIB_PATH, or the local build of `make build-engine`.
import path from 'node:path';

export function libPath(): string {
  const ext = process.platform === 'darwin' ? 'dylib' : 'so';
  return process.env.ENGINE_LIB_PATH
    ?? path.resolve(__dirname, `../../../engine/build/libstrategytester.${ext}`);
}
