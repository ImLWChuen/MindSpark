# MindSpark Transactional Email Design System

MindSpark uses a centralized, table-based transactional email system built for Gmail (desktop, iOS, Android), Outlook (desktop and web), and Apple Mail (macOS and iOS).

## Architecture

- **Design tokens & templates:** `server/src/infra/configuration/emailTemplates.ts`
- **SMTP transport & RFC 5322 headers:** `server/src/infra/configuration/email.ts`
- **Active templates in use:**
  1. `buildPasswordResetEmail` — triggered by `POST /api/auth/forgot-password` (`server/src/api/auth.routes.ts`)
  2. `buildEducatorApprovedEmail` — triggered when an administrator approves an educator (`NotificationService.notifyEducatorApproved`)
  3. `buildTestNotificationEmail` — triggered from Profile & Settings (`NotificationService.sendTestEmail`)
  4. `buildNotificationEventEmail` — triggered for opt-in educator workspace alerts (`NotificationService.dispatchEventEmails`)

All templates generate both responsive HTML (`renderTransactionalEmailHtml`) and a matching plain-text alternative (`renderTransactionalEmailText`), and `sendEmail()` automatically attaches RFC 5322 `Date` (UTC), sender-domain-matched `Message-ID`, and `Auto-Submitted: auto-generated` headers (respecting caller overrides).

## Design Tokens

Centralized in `EMAIL_DESIGN_TOKENS`:

| Token | Hex / Value | Usage |
| --- | --- | --- |
| `outerBg` | `#F1F5F9` | Outer email canvas |
| `surface` | `#FFFFFF` | Main 600px card container |
| `surfaceMuted` | `#F8FAFC` | Secondary fallback link box and footer |
| `inkPrimary` | `#0F172A` | Brand header, headings, greeting, callout values |
| `inkBody` | `#334155` | Primary body copy (15px, line-height 1.6) |
| `inkSecondary` | `#64748B` | Subtitles, supporting labels, footer text |
| `brandBlue` | `#2563EB` | Top accent bar, eyebrow labels, primary CTA (`>= 48px` tap target, WCAG AA white contrast) |
| `infoBg` / `infoBorder` | `#EFF6FF` / `#BFDBFE` | Expiration / security callout panel |
| `successBg` / `successBorder` | `#ECFDF5` / `#A7F3D0` | Approval and verification confirmation panels |
| `warningBg` / `warningBorder` | `#FFFBEB` / `#FDE68A` | Security warning panels |
| `border` | `#E2E8F0` | Hairline dividers and container borders |

## Adding a New Transactional Email

1. Add a typed builder function in `server/src/infra/configuration/emailTemplates.ts` that constructs a `TransactionalEmailOptions` object and returns `{ subject, html, text }` via `renderTransactionalEmailHtml` and `renderTransactionalEmailText`.
2. Re-export the builder from `server/src/infra/configuration/email.ts`.
3. Call `sendEmail({ to, subject, text, html })` from the route or service.
4. Guidelines:
   - Always supply a concise `preheader` and clear `eyebrow` label.
   - Keep `recipientName` optional; the renderer automatically falls back to `Hello,`.
   - Use `showCtaFallbackUrl: true` for security-critical links (such as password reset or verification links) so users can copy and paste the URL when buttons are blocked.
   - Never hardcode URLs or tokens; pass `config.CLIENT_ORIGIN` for `appOrigin` so the hosted MindSpark logo (`/assets/email/mindspark-logo-email.png`) and callout icons (`/assets/email/icon-timer.png`, `/assets/email/icon-approved.png`, `/assets/email/icon-notification.png`) resolve cleanly.
   - Add unit tests in `server/tests/emailNotifications.test.ts` verifying both HTML and plain-text output.

## Verification & Rendering Test Procedure

1. **Automated checks:**
   ```bash
   npm test --workspace=server -- tests/emailNotifications.test.ts
   ```
   Verifies RFC 5322 `Date` and `Message-ID` headers, `Auto-Submitted` default and override handling, table-based 600px layout, fallback greeting when name is missing, password reset callout and visible copy-paste URL, and plain-text parity.
2. **End-to-end password reset verification:**
   - Open MindSpark Login → click **Forgot password?** and submit a test educator email.
   - Confirm the email arrives in Gmail (desktop + iOS/Android) and Outlook/Apple Mail with the MindSpark logo header, `ACCOUNT SECURITY` eyebrow, `30 minutes` expiration callout, full-width tappable **Reset my password** button, wrapped fallback link, security reassurance note, and support footer (`mindspark.usm.support@gmail.com`).
   - Click **Reset my password** (and separately test copying the fallback link) to confirm `/#/reset-password?token=...` opens cleanly.
   - Complete the password change, verify the new password signs in, verify the old password fails, and confirm reusing the same reset link is rejected as single-use.
   - Never share screenshots containing live password reset tokens.
