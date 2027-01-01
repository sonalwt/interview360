import type { AppConfig } from '@interview360/config';
import { createTransport } from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}
export type SendMail = (mail: Mail) => Promise<void>;

export function createMailer(config: AppConfig): SendMail {
  const transport = createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    requireTLS: config.NODE_ENV === 'production',
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return async (mail) => {
    await transport.sendMail({ from: config.MAIL_FROM, ...mail });
  };
}
