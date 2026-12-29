// The memory of the valid sessions is bounded: past 1,000 cookies, the oldest one is asked again.
import type { Env } from '../../src/config/env';
import * as accounts from '../../src/integrations/accounts/GET/session';
import { SessionService } from '../../src/session/services/session.service';

describe('SessionService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('forgets the oldest session beyond 1,000, not the latest ones', async () => {
    const hasSession = jest.spyOn(accounts, 'hasSession').mockResolvedValue(true);
    jest.spyOn(performance, 'now').mockReturnValue(1_000); // nothing expires during the test
    const service = new SessionService({ ACCOUNTS_URL: 'http://accounts.test' } as Env);
    for (let k = 0; k <= 1_000; k++) await service.isSignedIn(`s=${k}`);
    hasSession.mockClear();

    await service.isSignedIn('s=1000');
    await service.isSignedIn('s=1');
    expect(hasSession).not.toHaveBeenCalled();
    await service.isSignedIn('s=0');
    expect(hasSession).toHaveBeenCalledTimes(1);
  });
});
