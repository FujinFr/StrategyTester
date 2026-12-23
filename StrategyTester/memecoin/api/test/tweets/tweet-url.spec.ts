// Same cases as memecoin/crates/core/src/tweets/tests.rs: both sides must read a link the same way.
import { InvalidTweetUrlError } from '../../src/modules/tweets/errors/tweets.errors';
import { parseTweetUrl } from '../../src/modules/tweets/utils/tweet-url.utils';

describe('parseTweetUrl', () => {
  it.each([
    ['https://x.com/Jack/status/20', 'jack'],
    ['http://twitter.com/jack/status/20?s=20&t=abc', 'jack'],
    ['https://mobile.twitter.com/jack/statuses/20#x', 'jack'],
    ['https://WWW.X.COM/jack/status/20/photo/1', 'jack'],
    ['  https://x.com//jack/status/0020/  ', 'jack'],
    ['https://x.com/i/status/20', null],
    ['https://x.com/i/web/status/20', null],
    ['https://x.com/I/web/statuses/20', null],
    ['https://x.com/i/statuses/20', null],
    ['https://x.com/a-name-that-cannot-exist/status/20', null],
  ])('reads %s', (url, account) => {
    expect(parseTweetUrl(url)).toEqual({ tweetId: '20', account });
  });

  it.each([
    'https://x.com.evil.io/jack/status/20', 'https://x.com@evil.io/jack/status/20', 'https://evil.io/x.com/jack/status/20',
    'https://x.com:443/jack/status/20', 'https://bob@x.com/jack/status/20', 'https://x.com\\jack/status/20',
    'https://x.com/jack/status/2\t0', 'https://x.com:8080/jack/status/20', 'https://\u0445.com/jack/status/20', 'https://x.com\\evil.io/jack/status/20',
    'ftp://x.com/jack/status/20', 'javascript://x.com/jack/status/20', 'x.com/jack/status/20', '',
    'https://x.com', 'https://x.com/jack', 'https://x.com/i/communities/20', 'https://x.com/jack/status',
    ...['0', '-1', '+20', '20a', '9223372036854775808', '%32%30'].map((id) => `https://x.com/jack/status/${id}`),
  ])('refuses %s', (url) => {
    expect(() => parseTweetUrl(url)).toThrow(InvalidTweetUrlError);
  });
});
