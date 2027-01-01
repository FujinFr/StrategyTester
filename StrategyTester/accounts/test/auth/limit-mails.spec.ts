import type { IMail } from '../../src/integrations/smtp/send-mail';
import { limitMails, MAIL_WINDOW_MS, MAX_MAILS_PER_ADDRESS } from '../../src/modules/auth/utils/limit-mails';

const mail = (to: string, subject = 'Choose a new password'): IMail => ({ to, subject, text: '' });

describe('limitMails', () => {
  let time = 1_000;
  const send = jest.fn<Promise<void>, [IMail]>();
  const onDropped = jest.fn<void, []>();
  const limited = (): ((mail: IMail) => Promise<void>) => limitMails(send, onDropped, () => time);

  async function fill(to: string, sender: (mail: IMail) => Promise<void>): Promise<void> {
    for (let i = 0; i < MAX_MAILS_PER_ADDRESS; i++) await sender(mail(to));
  }

  beforeEach(() => {
    time = 1_000;
    send.mockReset().mockResolvedValue(undefined);
    onDropped.mockReset();
  });

  it('drops the mails over the limit, without an error', async () => {
    const sender = limited();
    await fill('a@example.com', sender);
    await expect(sender(mail('a@example.com'))).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(MAX_MAILS_PER_ADDRESS);
    expect(onDropped).toHaveBeenCalledTimes(1);
  });

  it('counts each address and each kind of mail apart', async () => {
    const sender = limited();
    await fill('a@example.com', sender);
    await sender(mail('b@example.com'));
    await sender(mail('a@example.com', 'Confirm your email address'));
    expect(onDropped).not.toHaveBeenCalled();
  });

  it('sees one mailbox behind two spellings of an address', async () => {
    const sender = limited();
    await fill('a@example.com', sender);
    await sender(mail(' A@Example.com'));
    expect(onDropped).toHaveBeenCalledTimes(1);
  });

  it('sends again once the window of the first mail is over', async () => {
    const sender = limited();
    await fill('a@example.com', sender);
    time += MAIL_WINDOW_MS - 1;
    await sender(mail('a@example.com'));
    expect(onDropped).toHaveBeenCalledTimes(1);
    time += 1;
    await sender(mail('a@example.com'));
    expect(send).toHaveBeenCalledTimes(MAX_MAILS_PER_ADDRESS + 1);
  });

  it('does not count a mail that could not leave', async () => {
    const sender = limited();
    send.mockRejectedValue(new Error('server down'));
    for (let i = 0; i < MAX_MAILS_PER_ADDRESS + 2; i++) await expect(sender(mail('a@example.com'))).rejects.toThrow('server down');
    send.mockResolvedValue(undefined);
    await sender(mail('a@example.com'));
    expect(onDropped).not.toHaveBeenCalled();
  });

  it('counts the mails still leaving: a burst does not go through', async () => {
    const sender = limited();
    await Promise.all(Array.from({ length: 20 }, () => sender(mail('a@example.com'))));
    expect(send).toHaveBeenCalledTimes(MAX_MAILS_PER_ADDRESS);
  });
});
