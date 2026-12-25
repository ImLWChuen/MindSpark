# MindSpark — Sign in with Google & Sign in with Apple Setup Guide

MindSpark uses its existing Express JWT + OIDC verification layer (`server/src/api/auth.routes.ts`, `server/src/infra/authentication/index.ts`) and stores linked external identities in the `AuthIdentity` table (`@@unique([provider, providerAccountId])`).

## Security & Account-Linking Policy Built Into MindSpark

- **Email verification enforced:** Unverified Google or Apple emails are rejected before lookup or linking.
- **No silent account takeover:** If an OAuth sign-in email matches an existing password-based account, MindSpark returns `409 LINK_REQUIRED` and requires the user to verify their MindSpark password (`POST /api/auth/link-provider`) while verifying account eligibility (`approvalStatus === 'APPROVED' && isActive`) before writing the external identity.
- **Explicit PDPA/legal consent:** New OAuth users must accept MindSpark's Terms of Service & Privacy Policy (`428 CONSENT_REQUIRED` → `POST /api/auth/complete-oauth-registration`) before an account is created.
- **Safe default role:** Self-registered OAuth accounts are ALWAYS created as `role = 'EDUCATOR'` with `approvalStatus = 'PENDING'` and `isActive = false` until a Centre Administrator approves them. Admin privileges are never granted automatically.
- **Graceful unconfigured mode:** When `GOOGLE_CLIENT_ID` or `APPLE_CLIENT_ID` are unset, the corresponding buttons on Login and Registration screens are automatically disabled with a clear notice, and the API returns `503 PROVIDER_NOT_CONFIGURED`.

---

## 1. Google Cloud Console Setup (Continue with Google)

1. Go to **Google Cloud Console → APIs & Services → OAuth consent screen**:
   - User Type: **External** (or **Internal** if restricting strictly to a single Google Workspace domain).
   - App name: `MindSpark — PPDK USM`
   - Authorized domains: add your Vercel production domain (e.g. `mindspark.vercel.app` or your custom domain).
   - Scopes: `openid`, `email`, `profile`.
2. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `MindSpark Web Client`
   - **Authorized JavaScript origins:**
     - `http://localhost:5173` (local development)
     - `https://<your-production-domain>` (Vercel production)
   - **Authorized redirect URIs:**
     - `http://localhost:5173`
     - `https://<your-production-domain>`
3. Copy the **Client ID** (`xxxx.apps.googleusercontent.com`) and set it in Vercel & local `.env`:
   ```env
   GOOGLE_CLIENT_ID="xxxx.apps.googleusercontent.com"
   ```

---

## 2. Apple Developer Console Setup (Sign in with Apple)

Sign in with Apple requires an active **Apple Developer Program** account.

### Step 2.1 — Register an App ID & Services ID
1. Open **Apple Developer Portal → Certificates, Identifiers & Profiles → Identifiers**.
2. Create (or select) your primary **App ID** and enable the **Sign in with Apple** capability.
3. Click **+** → select **Services IDs**:
   - Description: `MindSpark Web`
   - Identifier (this is your `APPLE_CLIENT_ID`): e.g. `my.usm.ppdk.mindspark.web`
4. Select the new Services ID → enable **Sign in with Apple** → click **Configure**:
   - Primary App ID: select the App ID from step 2.
   - **Domains and Subdomains:** `<your-production-domain>` (e.g. `mindspark.vercel.app`; Apple does NOT accept `localhost` for web Sign in with Apple).
   - **Return URLs:**
     - `https://<your-production-domain>/api/auth/apple/callback` (handles `response_mode=form_post`!)
     - `https://<your-production-domain>` (for popup flow `usePopup: true`)
5. Click **Save** and **Continue**.

### Step 2.2 — Create a Sign in with Apple Private Key (`.p8`)
1. Go to **Certificates, Identifiers & Profiles → Keys** → click **+**.
2. Key Name: `MindSpark Sign in with Apple Key`
3. Check **Sign in with Apple** → click **Configure** → select your Primary App ID.
4. Click **Continue** → **Register** → **Download** the `AuthKey_<KEY_ID>.p8` file once (Apple does not let you re-download it).
5. Note your:
   - **Team ID** (top-right of Apple Developer Portal, 10 characters) → `APPLE_TEAM_ID`
   - **Key ID** (from the key details page) → `APPLE_KEY_ID`
   - **Private Key contents** (replace newlines with `\n` for Vercel env var) → `APPLE_PRIVATE_KEY`

### Step 2.3 — Environment Variables
```env
APPLE_CLIENT_ID="my.usm.ppdk.mindspark.web"
APPLE_TEAM_ID="ABCDE12345"
APPLE_KEY_ID="XYZ9876543"
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIGTAgEA...\n-----END PRIVATE KEY-----"
APPLE_REDIRECT_URI="https://<your-production-domain>/api/auth/apple/callback"
```

### Step 2.4 — Apple-Specific Implementation Notes
- **First-authorization name capture:** Apple only sends `user.name.firstName` / `user.name.lastName` in the very first sign-in response (popup or `form_post` body). MindSpark captures this immediately in `POST /api/auth/apple` and `POST /api/auth/apple/callback` and embeds it inside the signed `consentToken` so it is persisted into `User.fullName` and `AuthIdentity.displayName`.
- **Hide My Email (Private Relay):** MindSpark accepts `@privaterelay.appleid.com` addresses and flags `AuthIdentity.isPrivateEmail = true`. If you send transactional emails (password reset / weekly reports) to Private Relay addresses, register your outbound sending domain (`SMTP_FROM` domain) under **Apple Developer Portal → Services → Sign in with Apple for Email Communication** and configure SPF + DKIM.
- **Client-Secret JWT Rotation Schedule:** Apple requires client-secret JWTs signed with ES256 (`generateAppleClientSecret()` in `server/src/infra/authentication/index.ts`) to expire in **at most 180 days (6 months)**. MindSpark generates short-lived client secrets dynamically on demand from `APPLE_PRIVATE_KEY`, eliminating manual 180-day static JWT expiry. Still, rotate the `.p8` key annually in Apple Developer Portal and update `APPLE_KEY_ID` / `APPLE_PRIVATE_KEY` in Vercel.
