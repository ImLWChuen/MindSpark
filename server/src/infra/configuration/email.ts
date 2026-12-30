import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type Mail from 'nodemailer/lib/mailer/index.js';
import { config } from './index.js';
import { CircuitBreaker } from '@infra/resilience/index.js';
import { logger } from '@infra/logging_audit/index.js';
import {
  buildEducatorApprovedEmail,
  buildNotificationEventEmail,
  buildPasswordResetEmail,
  buildTestNotificationEmail,
  EMAIL_DESIGN_TOKENS,
  MINDSPARK_SUPPORT_EMAIL,
  renderTransactionalEmailHtml,
  renderTransactionalEmailText,
  type EmailCallout,
  type EmailSecurityNote,
  type RenderedTransactionalEmail,
  type TransactionalEmailOptions,
} from './emailTemplates.js';

export const DEFAULT_SUPPORT_EMAIL = MINDSPARK_SUPPORT_EMAIL;

export {
  buildEducatorApprovedEmail,
  buildNotificationEventEmail,
  buildPasswordResetEmail,
  buildTestNotificationEmail,
  EMAIL_DESIGN_TOKENS,
  renderTransactionalEmailHtml,
  renderTransactionalEmailText,
  type EmailCallout,
  type EmailSecurityNote,
  type RenderedTransactionalEmail,
  type TransactionalEmailOptions,
};

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  sender: string;
  reason?: 'SMTP_NOT_CONFIGURED' | 'SMTP_CIRCUIT_OPEN';
}

export type EmailSender = (message: EmailMessage) => Promise<void>;

let customEmailSender: EmailSender | null = null;

const smtpCircuitBreaker = new CircuitBreaker({
  failureThreshold: config.SMTP_CIRCUIT_FAILURE_THRESHOLD,
  cooldownMs: config.SMTP_CIRCUIT_COOLDOWN_MS,
});

export function resetEmailCircuitBreaker(): void {
  smtpCircuitBreaker.reset();
}

export function registerEmailSender(sender: EmailSender | null): void {
  customEmailSender = sender;
}

export function getEmailSenderAddress(): string {
  return config.SMTP_FROM?.trim() || `MindSpark <${DEFAULT_SUPPORT_EMAIL}>`;
}

export function isEmailDeliveryConfigured(): boolean {
  if (customEmailSender) return true;
  if (!config.SMTP_HOST?.trim()) return false;
  // When an authenticated SMTP user (e.g. Gmail) is configured, require SMTP_PASS so we
  // never attempt unauthenticated Gmail relays that fail noisily.
  if (config.SMTP_USER?.trim() && !config.SMTP_PASS?.trim()) {
    return false;
  }
  return true;
}

export function extractSenderDomain(sender: string): string {
  const angleMatch = /<([^<>]+)>/.exec(sender);
  const address = (angleMatch ? angleMatch[1] : sender).trim();
  const atIdx = address.lastIndexOf('@');
  if (atIdx !== -1) {
    const domain = address
      .slice(atIdx + 1)
      .trim()
      .toLowerCase();
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      return domain;
    }
  }
  return 'gmail.com';
}

export function buildMessageId(sender: string, now: Date = new Date()): string {
  const domain = extractSenderDomain(sender);
  const uniquePart = `${now.getTime()}.${crypto.randomBytes(12).toString('hex')}`;
  return `<${uniquePart}@${domain}>`;
}

export function formatRfc5322Date(now: Date = new Date()): string {
  return now.toUTCString();
}

export function buildEmailHeaders(customHeaders?: Record<string, string>): Record<string, string> {
  const merged: Record<string, string> = {};
  let hasAutoSubmitted = false;

  if (customHeaders) {
    for (const [key, value] of Object.entries(customHeaders)) {
      if (key.toLowerCase() === 'auto-submitted') {
        hasAutoSubmitted = true;
      }
      merged[key] = value;
    }
  }

  if (!hasAutoSubmitted) {
    merged['Auto-Submitted'] = 'auto-generated';
  }

  return merged;
}

export function buildTransportMailOptions(
  message: EmailMessage,
  sender: string,
  now: Date = new Date(),
): Mail.Options {
  return {
    from: sender,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    date: formatRfc5322Date(now),
    messageId: buildMessageId(sender, now),
    headers: buildEmailHeaders(message.headers),
  };
}

export function buildMindSparkEmailHtml(params: {
  recipientName?: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  showCtaFallbackUrl?: boolean;
  eyebrow?: string;
  preheader?: string;
  callout?: EmailCallout;
  securityNote?: EmailSecurityNote;
  footerNote?: string;
  appOrigin?: string;
}): string {
  return renderTransactionalEmailHtml({
    ...params,
    appOrigin: params.appOrigin ?? config.CLIENT_ORIGIN,
  });
}

export async function sendEmail(message: EmailMessage): Promise<EmailDeliveryResult> {
  const sender = getEmailSenderAddress();
  const normalizedHeaders = buildEmailHeaders(message.headers);
  if (customEmailSender) {
    await customEmailSender({ ...message, headers: normalizedHeaders });
    return { delivered: true, sender };
  }

  if (!isEmailDeliveryConfigured()) {
    // Unconfigured SMTP: do not throw during local dev/test, and never log reset tokens.
    return { delivered: false, sender, reason: 'SMTP_NOT_CONFIGURED' };
  }

  if (!smtpCircuitBreaker.canExecute()) {
    logger.warn('smtp_circuit_open', { host: config.SMTP_HOST });
    return { delivered: false, sender, reason: 'SMTP_CIRCUIT_OPEN' };
  }

  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    connectionTimeout: config.SMTP_TIMEOUT_MS,
    greetingTimeout: config.SMTP_TIMEOUT_MS,
    socketTimeout: config.SMTP_TIMEOUT_MS,
    auth: config.SMTP_USER
      ? {
          user: config.SMTP_USER,
          pass: config.SMTP_PASS,
        }
      : undefined,
  });

  try {
    await transporter.sendMail(buildTransportMailOptions(message, sender));
    smtpCircuitBreaker.recordSuccess();
    return { delivered: true, sender };
  } catch (err) {
    smtpCircuitBreaker.recordFailure();
    throw err;
  }
}
