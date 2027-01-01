import { loadEnv } from '../../src/config/env';

const REQUIRED = {
  ENGINE_LIB_PATH: 'lib.so', HYPERLIQUID_INFO_URL: 'https://hl.test/info', OLLAMA_URL: 'http://ollama.test', OLLAMA_MODEL: 'm', RULE_SCHEMA_PATH: 's.json',
};
const uriOf = (MONGODB_URI?: string): string | undefined => loadEnv({ ...REQUIRED, MONGODB_URI }).MONGODB_URI;

describe('MONGODB_URI', () => {
  it('is optional; empty means not set', () => {
    expect(loadEnv(REQUIRED).MONGODB_URI).toBeUndefined();
    expect(uriOf('')).toBeUndefined();
  });

  it.each(['mongodb://localhost:27017/marketdata', 'mongodb://a:27017,b:27017/marketdata?replicaSet=rs', 'mongodb+srv://u:p@host.test/marketdata'])('accepts %s', (uri) => {
    expect(uriOf(uri)).toBe(uri);
  });

  it.each(['mongodb://localhost:27017', 'mongodb://localhost:27017/', 'mongodb://localhost:27017/?retryWrites=true', 'http://localhost/marketdata'])(
    'refuses %s: MongoDB would write in its `test` database', (uri) => {
      expect(() => uriOf(uri)).toThrow(/names its database/);
    });
});
