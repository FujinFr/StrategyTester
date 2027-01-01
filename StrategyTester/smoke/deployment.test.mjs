// Is a deployment wired correctly? Asks the public address only, as a browser would: pages, files, each API behind the proxy.
// Read only: no account created, nothing stored. Needs Node 22, no package.
//   SMOKE_URL=http://localhost:5173 node --test smoke/deployment.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const BASE_URL = new URL(process.env.SMOKE_URL || 'http://localhost:5173');
/** A service that has just started may be slow to answer its first request. */
const TIMEOUT_MS = 10_000;

const PAGES = ['/', '/sign-in', '/backtest', '/backtest/rule', '/memecoin', '/memecoin/portfolio'];

const HEALTH_ROUTES = ['/api/accounts/health', '/api/memecoin/health'];

/** One route per prefix the proxy must send to a service. All ask for a session. */
const PROTECTED_ROUTES = [
  { service: 'backend', method: 'GET', path: '/api/market-data/coins' },
  { service: 'backend', method: 'POST', path: '/api/backtest' },
  { service: 'backend', method: 'POST', path: '/api/strategy/parse' },
  { service: 'memecoin-api', method: 'GET', path: '/api/memecoin/tokens' },
  { service: 'accounts', method: 'GET', path: '/api/accounts/session' },
];

/** Nobody's session: a service refuses a request without a cookie by itself, and has to ask `accounts` about this one. */
const UNKNOWN_SESSION = { cookie: 'better-auth.session_token=smoke-test' };

for (const path of PAGES) {
  test(`page ${path} opens when its address is typed`, async () => {
    const response = await ask(path);
    assert.equal(response.status, 200, 'the proxy must answer index.html for the addresses of the app');
    assert.match(await response.text(), /<div id="root">/, 'this is not the page of the app');
  });
}

test('the files of the page load with the right type', async () => {
  const files = filesOf(await (await ask('/')).text());
  assert.ok(files.some((file) => file.endsWith('.js')), 'index.html names no script');
  for (const file of files) {
    const response = await ask(file);
    assert.equal(response.status, 200, file);
    // a missing file is answered with index.html by the fallback of the app: status 200, but HTML
    assert.match(typeOf(response), file.endsWith('.js') ? /javascript/ : /css/, `${file} is missing from the image`);
  }
});

test('index.html is checked again at each visit', async () => {
  const response = await ask('/');
  assert.match(response.headers.get('cache-control') ?? '', /no-cache|no-store|max-age=0/, 'visitors would keep the old version after a deployment');
});

for (const path of HEALTH_ROUTES) {
  test(`${path} says its database answers`, async () => {
    const response = await ask(path);
    assertFromApi(response, path);
    assert.equal(response.status, 200, 'the service does not answer, or (503) its database does not');
  });
}

for (const { service, method, path } of PROTECTED_ROUTES) {
  test(`${method} ${path} reaches ${service} and refuses an unknown session`, async () => {
    const response = await ask(path, { method, headers: UNKNOWN_SESSION });
    assertFromApi(response, path);
    assert.equal(response.status, 401, explain(response.status, service));
  });
}

test('the proxy does not serve the measures for Prometheus', async () => {
  for (const path of ['/metrics', '/api/metrics']) {
    const text = await (await ask(path)).text();
    assert.doesNotMatch(text, /^# (HELP|TYPE) /m, `${path} is readable by anybody`);
  }
});

async function ask(path, init = {}) {
  // `manual`: a redirect to a sign-in page or to another host must not pass for the answer
  const response = await fetch(new URL(path, BASE_URL), { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  const target = response.headers.get('location');
  assert.equal(target, null, `${path} is redirected to ${target}: give SMOKE_URL the final address (https?)`);
  return response;
}

/** The scripts and styles index.html asks for, on this site. */
function filesOf(html) {
  return [...html.matchAll(/(?:src|href)="(\/[^/"][^"]*\.(?:js|css))"/g)].map(([, file]) => file);
}

function typeOf(response) {
  return response.headers.get('content-type') ?? '';
}

function assertFromApi(response, path) {
  assert.doesNotMatch(typeOf(response), /html/, `${path} is answered by the proxy or the front (status ${response.status}), not by the service: check its route and that the service runs`);
}

function explain(status, service) {
  if (status === 503) return `${service} runs but cannot reach the accounts service: check its ACCOUNTS_URL`;
  if (status === 404) return `${service} does not know this route: the proxy must keep the whole path, /api included`;
  if (status === 429) return 'rate limit reached: wait a minute. If it lasts, every visitor shares the address of the proxy (trust proxy)';
  if (status >= 500) return `${service} does not answer, or fails`;
  return `${service} should refuse an unknown session`;
}
