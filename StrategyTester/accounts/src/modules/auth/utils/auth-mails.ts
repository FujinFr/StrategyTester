// The e-mails of the account life cycle, in English like the front. Plain text: nothing to escape, no tracking.
import type { IMail } from '../../../integrations/smtp/send-mail';

export function verificationMail(to: string, url: string): IMail {
  return {
    to,
    subject: 'Confirm your email address',
    text: `Welcome to StrategyTester.\n\nOpen this link to confirm your address:\n${url}\n\nDid not create an account? Ignore this message.`,
  };
}

export function existingAccountMail(to: string, publicUrl: string): IMail {
  return {
    to,
    subject: 'You already have an account',
    text: `Someone tried to create a StrategyTester account with this address, which already has one.\n\nSign in, or choose a new password:\n${publicUrl}/sign-in\n${publicUrl}/forgot-password\n\nIt was not you? Ignore this message: nothing has changed.`,
  };
}

export function resetPasswordMail(to: string, url: string): IMail {
  return {
    to,
    subject: 'Choose a new password',
    text: `Open this link to choose a new password (valid for one hour):\n${url}\n\nDid not ask for it? Ignore this message: your password stays the same.`,
  };
}
