import nodemailer from 'nodemailer';
import { config } from './index.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export type EmailSender = (message: EmailMessage) => Promise<void>;

let customEmailSender: EmailSender | null = null;

export function registerEmailSender(sender: EmailSender | null): void {
  customEmailSender = sender;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (customEmailSender) {
    await customEmailSender(message);
    return;
  }

  if (!config.SMTP_HOST) {
    // Unconfigured SMTP: do not throw during local dev/test, and never log reset tokens.
    return;
  }

  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: config.SMTP_USER
      ? {
          user: config.SMTP_USER,
          pass: config.SMTP_PASS,
        }
      : undefined,
  });

  await transporter.sendMail({
    from: config.SMTP_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
}
