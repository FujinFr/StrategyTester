// One e-mail through the SMTP server of SMTP_URL. Doc: https://nodemailer.com/smtp/
import { createTransport, type Transporter } from 'nodemailer';

export interface IMail {
  to: string;
  subject: string;
  text: string;
}

export type SendMail = (mail: IMail) => Promise<void>;

const SMTP_TIMEOUT_MS = 10_000;

/** A sender bound to one SMTP server; the connection is only opened when a mail leaves. */
export function createMailSender(smtpUrl: string, from: string): SendMail {
  const transport: Transporter = createTransport({
    url: smtpUrl, connectionTimeout: SMTP_TIMEOUT_MS, greetingTimeout: SMTP_TIMEOUT_MS, socketTimeout: SMTP_TIMEOUT_MS,
  });
  return async (mail) => {
    await transport.sendMail({ from, ...mail });
  };
}
