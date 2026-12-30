/**
 * server/src/infra/configuration/emailTemplates.ts
 * Responsibility: Centralized, table-based, email-client-safe transactional email
 * design system for MindSpark (PPDK USM Digital Learning Platform).
 */

export const MINDSPARK_SUPPORT_EMAIL = 'mindspark.usm.support@gmail.com';

export const EMAIL_DESIGN_TOKENS = {
  outerBg: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  inkPrimary: '#0F172A',
  inkBody: '#334155',
  inkSecondary: '#64748B',
  brandBlue: '#2563EB',
  brandBlueDark: '#1D4ED8',
  brandNavy: '#1E3A8A',
  infoBg: '#EFF6FF',
  infoBorder: '#BFDBFE',
  infoLabel: '#1D4ED8',
  successBg: '#ECFDF5',
  successBorder: '#A7F3D0',
  successLabel: '#15803D',
  warningBg: '#FFFBEB',
  warningBorder: '#FDE68A',
  warningLabel: '#B45309',
  border: '#E2E8F0',
  fontStack: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif",
  monoStack: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Courier New', monospace",
  maxWidthPx: 600,
} as const;

export type EmailCalloutTone = 'info' | 'success' | 'warning';
export type EmailCalloutIcon = 'timer' | 'approved' | 'notification';

export interface EmailCallout {
  label: string;
  value: string;
  detail?: string;
  tone?: EmailCalloutTone;
  icon?: EmailCalloutIcon;
}

export interface EmailSecurityNote {
  heading: string;
  body: string;
}

export interface TransactionalEmailOptions {
  /** Short hidden inbox preview text shown beside the subject line. */
  preheader?: string;
  /** Uppercase contextual label above the main heading (e.g. ACCOUNT SECURITY). */
  eyebrow?: string;
  /** Main email heading (26px bold on desktop). */
  title: string;
  /** Recipient's display name; omitted or empty produces a neutral greeting. */
  recipientName?: string;
  /** One or more paragraphs of body copy (plain text; escaped safely). */
  body: string | string[];
  /** Optional structured info box (e.g. link expiration policy). */
  callout?: EmailCallout;
  /** Primary action button label. */
  ctaLabel?: string;
  /** Primary action destination URL. */
  ctaUrl?: string;
  /** When true and ctaUrl is set, renders a secondary copy-and-paste fallback link box. */
  showCtaFallbackUrl?: boolean;
  /** Optional reassurance block below the CTA (e.g. "Didn't request a password reset?"). */
  securityNote?: EmailSecurityNote;
  /** Contextual footer reason explaining why the user received this email. */
  footerNote?: string;
  /** Public HTTPS origin for hosted brand assets (defaults to MindSpark production origin). */
  appOrigin?: string;
  /** Year for copyright footer (defaults to current UTC year). */
  currentYear?: number;
}

export interface RenderedTransactionalEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeEmailHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeOrigin(raw?: string): string {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  if (trimmed && /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return 'https://mindspark-teal.vercel.app';
}

function resolveGreeting(recipientName?: string): string {
  const cleaned = recipientName?.trim();
  if (!cleaned) return 'Hello,';
  return `Hello ${cleaned},`;
}

function resolveCalloutPalette(tone: EmailCalloutTone = 'info'): {
  bg: string;
  border: string;
  accent: string;
  label: string;
} {
  if (tone === 'success') {
    return {
      bg: EMAIL_DESIGN_TOKENS.successBg,
      border: EMAIL_DESIGN_TOKENS.successBorder,
      accent: EMAIL_DESIGN_TOKENS.successLabel,
      label: EMAIL_DESIGN_TOKENS.successLabel,
    };
  }
  if (tone === 'warning') {
    return {
      bg: EMAIL_DESIGN_TOKENS.warningBg,
      border: EMAIL_DESIGN_TOKENS.warningBorder,
      accent: EMAIL_DESIGN_TOKENS.warningLabel,
      label: EMAIL_DESIGN_TOKENS.warningLabel,
    };
  }
  return {
    bg: EMAIL_DESIGN_TOKENS.infoBg,
    border: EMAIL_DESIGN_TOKENS.infoBorder,
    accent: EMAIL_DESIGN_TOKENS.brandBlue,
    label: EMAIL_DESIGN_TOKENS.infoLabel,
  };
}

function normalizeParagraphs(body: string | string[]): string[] {
  const rawList = Array.isArray(body) ? body : body.split(/\n{2,}/);
  return rawList.map((p) => p.trim()).filter(Boolean);
}

/**
 * Renders the shared table-based MindSpark transactional email HTML.
 * Compatible with Gmail (desktop/iOS/Android), Outlook (desktop/web), and Apple Mail.
 */
export function renderTransactionalEmailHtml(options: TransactionalEmailOptions): string {
  const T = EMAIL_DESIGN_TOKENS;
  const origin = normalizeOrigin(options.appOrigin);
  const logoUrl = `${origin}/assets/email/mindspark-logo-email.png`;
  const year = options.currentYear ?? new Date().getUTCFullYear();
  const greeting = resolveGreeting(options.recipientName);
  const paragraphs = normalizeParagraphs(options.body);
  const preheaderText = options.preheader?.trim() || options.title;
  const footerNote =
    options.footerNote?.trim() ||
    'You received this email because email notifications are enabled in your MindSpark Profile settings.';

  const preheaderHtml = [
    `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${T.outerBg};opacity:0;">`,
    escapeEmailHtml(preheaderText),
    '&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;',
    '</div>',
  ].join('');

  const eyebrowHtml = options.eyebrow
    ? `<p style="margin:0 0 8px 0;font-family:${T.fontStack};font-size:11px;font-weight:700;line-height:1.4;letter-spacing:1.1px;text-transform:uppercase;color:${T.brandBlue};">${escapeEmailHtml(options.eyebrow)}</p>`
    : '';

  const paragraphsHtml = paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px 0;font-family:${T.fontStack};font-size:15px;font-weight:400;line-height:1.6;color:${T.inkBody};">${escapeEmailHtml(paragraph).replace(/\n/g, '<br />')}</p>`,
    )
    .join('');

  let calloutHtml = '';
  if (options.callout) {
    const palette = resolveCalloutPalette(options.callout.tone);
    const detailHtml = options.callout.detail
      ? `<p style="margin:6px 0 0 0;font-family:${T.fontStack};font-size:13px;line-height:1.55;color:${T.inkBody};">${escapeEmailHtml(options.callout.detail)}</p>`
      : '';
    const iconCellHtml = options.callout.icon
      ? `<td width="48" valign="top" style="padding-right:12px;"><img src="${escapeEmailHtml(`${origin}/assets/email/icon-${options.callout.icon}.png`)}" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border-radius:8px;" /></td>`
      : '';
    const calloutInnerHtml = [
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">`,
      `<tr>`,
      iconCellHtml,
      `<td valign="top">`,
      `<p style="margin:0 0 4px 0;font-family:${T.fontStack};font-size:11px;font-weight:700;line-height:1.4;letter-spacing:0.9px;text-transform:uppercase;color:${palette.label};">${escapeEmailHtml(options.callout.label)}</p>`,
      `<p style="margin:0;font-family:${T.fontStack};font-size:16px;font-weight:700;line-height:1.35;color:${T.inkPrimary};">${escapeEmailHtml(options.callout.value)}</p>`,
      detailHtml,
      `</td>`,
      `</tr>`,
      `</table>`,
    ].join('');
    calloutHtml = [
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 22px 0;border-collapse:separate;">`,
      `<tr>`,
      `<td style="background-color:${palette.bg};border:1px solid ${palette.border};border-left:3px solid ${palette.accent};border-radius:10px;padding:14px 16px;">`,
      calloutInnerHtml,
      `</td>`,
      `</tr>`,
      `</table>`,
    ].join('');
  }

  let ctaHtml = '';
  if (options.ctaLabel && options.ctaUrl) {
    const safeUrl = escapeEmailHtml(options.ctaUrl);
    const safeLabel = escapeEmailHtml(options.ctaLabel);
    ctaHtml = [
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="ms-cta-wrap" style="margin:24px 0 8px 0;">`,
      `<tr>`,
      `<td align="center" bgcolor="${T.brandBlue}" style="border-radius:10px;background-color:${T.brandBlue};">`,
      `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="ms-cta-btn" style="display:inline-block;padding:14px 28px;font-family:${T.fontStack};font-size:15px;font-weight:600;line-height:20px;color:#FFFFFF;text-decoration:none;border-radius:10px;mso-padding-alt:0;">`,
      `<!--[if mso]><i style="letter-spacing:28px;mso-font-width:-100%;mso-text-raise:26pt">&nbsp;</i><![endif]-->`,
      `<span style="mso-text-raise:13pt;color:#FFFFFF;">${safeLabel}</span>`,
      `<!--[if mso]><i style="letter-spacing:28px;mso-font-width:-100%">&nbsp;</i><![endif]-->`,
      `</a>`,
      `</td>`,
      `</tr>`,
      `</table>`,
    ].join('');
  }

  let fallbackUrlHtml = '';
  if (options.showCtaFallbackUrl && options.ctaUrl) {
    const safeUrl = escapeEmailHtml(options.ctaUrl);
    fallbackUrlHtml = [
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0 0;border-collapse:separate;">`,
      `<tr>`,
      `<td style="background-color:${T.surfaceMuted};border:1px solid ${T.border};border-radius:8px;padding:14px 16px;">`,
      `<p style="margin:0 0 4px 0;font-family:${T.fontStack};font-size:13px;font-weight:600;line-height:1.45;color:${T.inkPrimary};">Having trouble with the button?</p>`,
      `<p style="margin:0 0 8px 0;font-family:${T.fontStack};font-size:13px;line-height:1.5;color:${T.inkSecondary};">Copy and paste the secure link below into your browser:</p>`,
      `<p style="margin:0;font-family:${T.monoStack};font-size:12px;line-height:1.55;word-break:break-all;overflow-wrap:anywhere;color:${T.brandNavy};"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:${T.brandNavy};text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">${safeUrl}</a></p>`,
      `</td>`,
      `</tr>`,
      `</table>`,
    ].join('');
  }

  let securityNoteHtml = '';
  if (options.securityNote) {
    securityNoteHtml = [
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0 0;">`,
      `<tr>`,
      `<td style="border-top:1px solid ${T.border};padding-top:18px;">`,
      `<p style="margin:0 0 4px 0;font-family:${T.fontStack};font-size:13px;font-weight:600;line-height:1.45;color:${T.inkPrimary};">${escapeEmailHtml(options.securityNote.heading)}</p>`,
      `<p style="margin:0;font-family:${T.fontStack};font-size:13px;line-height:1.55;color:${T.inkSecondary};">${escapeEmailHtml(options.securityNote.body)}</p>`,
      `</td>`,
      `</tr>`,
      `</table>`,
    ].join('');
  }

  return [
    '<!doctype html>',
    '<html lang="en" xmlns="http://www.w3.org/1999/xhtml">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '<meta http-equiv="X-UA-Compatible" content="IE=edge" />',
    '<meta name="x-apple-disable-message-reformatting" />',
    '<meta name="color-scheme" content="light" />',
    '<meta name="supported-color-schemes" content="light" />',
    `<title>${escapeEmailHtml(options.title)}</title>`,
    '<style type="text/css">',
    `body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }`,
    `table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }`,
    `img { border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }`,
    `body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: ${T.outerBg}; }`,
    `@media only screen and (max-width: 600px) {`,
    `  .ms-outer-pad { padding: 16px 12px !important; }`,
    `  .ms-card-pad { padding: 24px 20px !important; }`,
    `  .ms-header-pad { padding: 20px 20px 18px 20px !important; }`,
    `  .ms-footer-pad { padding: 20px !important; }`,
    `  .ms-h1 { font-size: 22px !important; line-height: 1.3 !important; }`,
    `  .ms-cta-wrap { width: 100% !important; }`,
    `  .ms-cta-btn { display: block !important; width: 100% !important; box-sizing: border-box !important; text-align: center !important; }`,
    `}`,
    '</style>',
    '</head>',
    `<body style="margin:0;padding:0;background-color:${T.outerBg};font-family:${T.fontStack};color:${T.inkPrimary};">`,
    preheaderHtml,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${T.outerBg};width:100%;">`,
    '<tr>',
    `<td align="center" class="ms-outer-pad" style="padding:32px 16px;">`,
    `<!--[if mso]><table role="presentation" width="${T.maxWidthPx}" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:${T.maxWidthPx}px;width:100%;background-color:${T.surface};border:1px solid ${T.border};border-radius:12px;overflow:hidden;border-collapse:separate;">`,
    // Subtle top brand accent stripe
    '<tr>',
    `<td style="height:4px;line-height:4px;font-size:4px;background-color:${T.brandBlue};">&nbsp;</td>`,
    '</tr>',
    // Brand Header
    '<tr>',
    `<td class="ms-header-pad" style="padding:24px 36px 20px 36px;border-bottom:1px solid ${T.border};background-color:${T.surface};">`,
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">',
    '<tr>',
    `<td width="52" valign="middle" style="padding-right:12px;">`,
    `<img src="${escapeEmailHtml(logoUrl)}" width="40" height="40" alt="MindSpark" style="display:block;width:40px;height:40px;border-radius:10px;border:1px solid ${T.border};" />`,
    '</td>',
    '<td valign="middle">',
    `<div style="font-family:${T.fontStack};font-size:17px;font-weight:700;line-height:1.25;letter-spacing:-0.2px;color:${T.inkPrimary};">MindSpark</div>`,
    `<div style="font-family:${T.fontStack};font-size:10px;font-weight:600;line-height:1.35;letter-spacing:0.9px;text-transform:uppercase;color:${T.inkSecondary};margin-top:2px;">PPDK USM Digital Learning Platform</div>`,
    '</td>',
    '</tr>',
    '</table>',
    '</td>',
    '</tr>',
    // Main Content Body
    '<tr>',
    `<td class="ms-card-pad" style="padding:32px 36px 32px 36px;background-color:${T.surface};">`,
    eyebrowHtml,
    `<h1 class="ms-h1" style="margin:0 0 18px 0;font-family:${T.fontStack};font-size:26px;font-weight:700;line-height:1.28;letter-spacing:-0.3px;color:${T.inkPrimary};">${escapeEmailHtml(options.title)}</h1>`,
    `<p style="margin:0 0 12px 0;font-family:${T.fontStack};font-size:15px;font-weight:600;line-height:1.5;color:${T.inkPrimary};">${escapeEmailHtml(greeting)}</p>`,
    paragraphsHtml,
    calloutHtml,
    ctaHtml,
    fallbackUrlHtml,
    securityNoteHtml,
    '</td>',
    '</tr>',
    // Branded Support Footer
    '<tr>',
    `<td class="ms-footer-pad" style="padding:22px 36px 24px 36px;background-color:${T.surfaceMuted};border-top:1px solid ${T.border};">`,
    `<p style="margin:0 0 4px 0;font-family:${T.fontStack};font-size:12px;font-weight:600;line-height:1.5;color:${T.inkPrimary};">Need assistance?</p>`,
    `<p style="margin:0 0 14px 0;font-family:${T.fontStack};font-size:12px;line-height:1.55;color:${T.inkSecondary};">Contact MindSpark Support at <a href="mailto:${escapeEmailHtml(MINDSPARK_SUPPORT_EMAIL)}" style="color:${T.brandBlue};text-decoration:underline;">${escapeEmailHtml(MINDSPARK_SUPPORT_EMAIL)}</a> if you need help accessing your account.</p>`,
    `<p style="margin:0 0 6px 0;font-family:${T.fontStack};font-size:12px;line-height:1.5;color:${T.inkSecondary};">${escapeEmailHtml(footerNote)}</p>`,
    `<p style="margin:0;font-family:${T.fontStack};font-size:12px;line-height:1.5;color:${T.inkSecondary};">MindSpark · PPDK USM Digital Learning Platform &nbsp;&middot;&nbsp; &copy; ${year} MindSpark. All rights reserved.</p>`,
    '</td>',
    '</tr>',
    '</table>',
    '<!--[if mso]></td></tr></table><![endif]-->',
    '</td>',
    '</tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('');
}

/**
 * Generates the matching plain-text alternative with identical essential instructions,
 * callout details, dynamic links, and support contact.
 */
export function renderTransactionalEmailText(options: TransactionalEmailOptions): string {
  const year = options.currentYear ?? new Date().getUTCFullYear();
  const lines: string[] = [];

  lines.push('MindSpark - PPDK USM Digital Learning Platform');
  if (options.eyebrow) {
    lines.push(options.eyebrow.toUpperCase());
  }
  lines.push('');
  lines.push(options.title);
  lines.push('');
  lines.push(resolveGreeting(options.recipientName));
  lines.push('');

  for (const paragraph of normalizeParagraphs(options.body)) {
    lines.push(paragraph);
    lines.push('');
  }

  if (options.callout) {
    lines.push(`${options.callout.label}: ${options.callout.value}`);
    if (options.callout.detail) {
      lines.push(options.callout.detail);
    }
    lines.push('');
  }

  if (options.ctaUrl) {
    const label = options.ctaLabel ? `${options.ctaLabel}: ` : '';
    lines.push(`${label}${options.ctaUrl}`);
    lines.push('');
  }

  if (options.securityNote) {
    lines.push(options.securityNote.heading);
    lines.push(options.securityNote.body);
    lines.push('');
  }

  lines.push('---');
  lines.push(`Need assistance? Contact MindSpark Support at ${MINDSPARK_SUPPORT_EMAIL}.`);
  lines.push(
    options.footerNote?.trim() ||
      'You received this email because email notifications are enabled in your MindSpark Profile settings.',
  );
  lines.push(`(c) ${year} MindSpark - PPDK USM. All rights reserved.`);

  return lines.join('\n');
}

export function buildPasswordResetEmail(params: {
  recipientName?: string;
  resetUrl: string;
  expiresMinutes: number;
  appOrigin?: string;
  currentYear?: number;
}): RenderedTransactionalEmail {
  const options: TransactionalEmailOptions = {
    preheader: `Choose a new password for your MindSpark account. This secure link expires in ${params.expiresMinutes} minutes.`,
    eyebrow: 'Account Security',
    title: 'Reset your password',
    recipientName: params.recipientName,
    body: [
      'We received a request to reset the password associated with your MindSpark account.',
      'If you made this request, use the button below to choose a new password.',
    ],
    callout: {
      label: 'Link expiration',
      value: `${params.expiresMinutes} minutes`,
      detail:
        'This secure link can only be used once. For your protection, please complete the reset process before it expires.',
      tone: 'info',
      icon: 'timer',
    },
    ctaLabel: 'Reset my password',
    ctaUrl: params.resetUrl,
    showCtaFallbackUrl: true,
    securityNote: {
      heading: "Didn't request a password reset?",
      body: 'You can safely ignore this email. Your password will remain unchanged unless you complete the password reset process.',
    },
    footerNote: 'This is an automated security email from PPDK USM MindSpark.',
    appOrigin: params.appOrigin,
    currentYear: params.currentYear,
  };

  return {
    subject: 'Reset your MindSpark password',
    html: renderTransactionalEmailHtml(options),
    text: renderTransactionalEmailText(options),
  };
}

export function buildEducatorApprovedEmail(params: {
  recipientName?: string;
  appUrl: string;
  appOrigin?: string;
  currentYear?: number;
}): RenderedTransactionalEmail {
  const options: TransactionalEmailOptions = {
    preheader:
      'Your MindSpark educator account has been approved. Sign in to access your assigned learners.',
    eyebrow: 'Account Approved',
    title: 'Welcome to MindSpark',
    recipientName: params.recipientName,
    body: [
      'A PPDK USM centre administrator has approved your MindSpark educator account.',
      'You can now sign in with your email, password, or linked Google account to manage assigned learners, review sensory preferences, and launch supervised sessions.',
    ],
    callout: {
      label: 'Account status',
      value: 'Approved and active',
      detail: 'Your workspace is ready at PPDK USM MindSpark.',
      tone: 'success',
      icon: 'approved',
    },
    ctaLabel: 'Sign in to MindSpark',
    ctaUrl: params.appUrl,
    showCtaFallbackUrl: true,
    footerNote: 'This is an account status notification from PPDK USM MindSpark.',
    appOrigin: params.appOrigin ?? params.appUrl,
    currentYear: params.currentYear,
  };

  return {
    subject: 'Your MindSpark educator account is approved',
    html: renderTransactionalEmailHtml(options),
    text: renderTransactionalEmailText(options),
  };
}

export function buildTestNotificationEmail(params: {
  recipientName?: string;
  appUrl: string;
  senderAddress: string;
  appOrigin?: string;
  currentYear?: number;
}): RenderedTransactionalEmail {
  const options: TransactionalEmailOptions = {
    preheader: `Your MindSpark email notifications are configured and delivering properly from ${params.senderAddress}.`,
    eyebrow: 'Notification Settings',
    title: 'Email notifications are active',
    recipientName: params.recipientName,
    body: [
      'This test message confirms that your MindSpark educator email notifications are configured and delivering properly.',
      'You can choose which workspace updates send email copies anytime from Profile & Settings.',
    ],
    callout: {
      label: 'Verified sender',
      value: params.senderAddress,
      detail: 'Automated notifications and security alerts are sent from this address.',
      tone: 'success',
      icon: 'approved',
    },
    ctaLabel: 'Open MindSpark',
    ctaUrl: params.appUrl,
    appOrigin: params.appOrigin ?? params.appUrl,
    currentYear: params.currentYear,
  };

  return {
    subject: 'Test email notification from MindSpark',
    html: renderTransactionalEmailHtml(options),
    text: renderTransactionalEmailText(options),
  };
}

const NOTIFICATION_EYEBROW_LABELS: Record<string, string> = {
  SESSION_COMPLETED: 'Session Completed',
  REWARD_UNLOCKED: 'Learner Milestone',
  OBSERVATION_ADDED: 'Educator Observation',
  ASSIGNMENT_UPDATED: 'Learner Assignment',
  WEEKLY_REPORT_READY: 'Progress Report',
};

export function buildNotificationEventEmail(params: {
  recipientName?: string;
  type: string;
  title: string;
  body: string;
  ctaLabel?: string;
  appUrl: string;
  appOrigin?: string;
  currentYear?: number;
}): RenderedTransactionalEmail {
  const eyebrow = NOTIFICATION_EYEBROW_LABELS[params.type] ?? 'Workspace Update';
  const options: TransactionalEmailOptions = {
    preheader: params.body.slice(0, 140),
    eyebrow,
    title: params.title,
    recipientName: params.recipientName,
    body: params.body,
    callout: {
      label: 'Workspace notification',
      value: eyebrow,
      detail: 'You can customize email alert categories anytime in Profile & Settings.',
      tone: 'info',
      icon: 'notification',
    },
    ctaLabel: params.ctaLabel ?? 'Open MindSpark',
    ctaUrl: params.appUrl,
    footerNote:
      'You received this email because email notifications are enabled in your MindSpark Profile settings.',
    appOrigin: params.appOrigin ?? params.appUrl,
    currentYear: params.currentYear,
  };

  return {
    subject: `MindSpark: ${params.title}`,
    html: renderTransactionalEmailHtml(options),
    text: renderTransactionalEmailText(options),
  };
}
