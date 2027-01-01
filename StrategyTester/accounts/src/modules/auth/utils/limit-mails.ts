// Protects a mailbox: Better Auth limits requests by IP, so many IPs could fill the mailbox of one person.
import type { IMail, SendMail } from '../../../integrations/smtp/send-mail';

export const MAX_MAILS_PER_ADDRESS = 5;
/** As long as the links in the mails are valid: whoever is refused one already holds links that work. */
export const MAIL_WINDOW_MS = 3_600_000;

/**
 * Sends at most MAX_MAILS_PER_ADDRESS mails of one kind (its subject) to one address per window; the next ones are
 * dropped, after a call to `onDropped`. Kept in memory: one process sends the mails, and a restart only opens a new window.
 */
export function limitMails(send: SendMail, onDropped: () => void, now: () => number = Date.now): SendMail {
  const sentAt = new Map<string, number[]>();

  return async (mail) => {
    const time: number = now();
    forgetOldMails(sentAt, time);
    const key: string = keyOf(mail);
    const recent: number[] = sentAt.get(key) ?? [];
    if (recent.length >= MAX_MAILS_PER_ADDRESS) {
      onDropped();
      return;
    }
    sentAt.set(key, [...recent, time]);
    try {
      await send(mail);
    } catch (error) {
      // it never left: trying again must stay possible once the mail server is back
      removeOne(sentAt, key, time);
      throw error;
    }
  };
}

function keyOf({ to, subject }: IMail): string {
  return `${subject}\n${to.trim().toLowerCase()}`; // two spellings, one mailbox
}

/** Over all addresses, so that the map only holds those of the last window. */
function forgetOldMails(sentAt: Map<string, number[]>, time: number): void {
  for (const [key, times] of sentAt) {
    const recent: number[] = times.filter((sent) => time - sent < MAIL_WINDOW_MS);
    if (recent.length === 0) sentAt.delete(key);
    else sentAt.set(key, recent);
  }
}

function removeOne(sentAt: Map<string, number[]>, key: string, time: number): void {
  const times: number[] = sentAt.get(key) ?? [];
  const index: number = times.indexOf(time);
  if (index >= 0) sentAt.set(key, times.filter((_, i) => i !== index));
}
