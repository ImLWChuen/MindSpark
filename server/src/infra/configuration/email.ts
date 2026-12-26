import nodemailer from 'nodemailer';
import { config } from './index.js';
import { CircuitBreaker } from '@infra/resilience/index.js';
import { logger } from '@infra/logging_audit/index.js';

export const DEFAULT_SUPPORT_EMAIL = 'mindspark.usm.support@gmail.com';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildMindSparkEmailHtml(params: {
  recipientName?: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const greeting = params.recipientName ? `Hi ${escapeHtml(params.recipientName)},` : 'Hello,';
  const safeTitle = escapeHtml(params.title);
  const safeBody = escapeHtml(params.body).replace(/\n/g, '<br />');
  const safeFooter = escapeHtml(
    params.footerNote ??
      'You received this email because email notifications are enabled in your MindSpark Profile settings.',
  );
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<p style="margin:24px 0 8px;"><a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px;font-size:14px;">${escapeHtml(params.ctaLabel)}</a></p>`
      : '';

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<body style="margin:0;padding:24px;background:#f4f7fb;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">',
    '<div style="background:#1e3a8a;color:#ffffff;padding:18px 24px;">',
    '<div style="font-size:18px;font-weight:700;letter-spacing:0.2px;">MindSpark · PPDK USM</div>',
    '</div>',
    '<div style="padding:24px;">',
    `<p style="margin:0 0 12px;font-size:14px;color:#475569;">${greeting}</p>`,
    `<h1 style="margin:0 0 12px;font-size:18px;line-height:1.35;color:#0f172a;">${safeTitle}</h1>`,
    `<p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">${safeBody}</p>`,
    ctaBlock,
    '</div>',
    '<div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b;">',
    `<p style="margin:0 0 4px;">${safeFooter}</p>`,
    `<p style="margin:0;">MindSpark Support · ${escapeHtml(DEFAULT_SUPPORT_EMAIL)}</p>`,
    '</div>',
    '</div>',
    '</body>',
    '</html>',
  ].join('');
}

export async function sendEmail(message: EmailMessage): Promise<EmailDeliveryResult> {
  const sender = getEmailSenderAddress();
  if (customEmailSender) {
    await customEmailSender(message);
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
    await transporter.sendMail({
      from: sender,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    smtpCircuitBreaker.recordSuccess();
    return { delivered: true, sender };
  } catch (err) {
    smtpCircuitBreaker.recordFailure();
    throw err;
  }
}
