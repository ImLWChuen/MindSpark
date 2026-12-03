import type { OAuthProvidersConfig } from '@shared/types/auth.types.js';
import { profileService, type OAuthOutcome } from '@service/profile_service/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          prompt: (
            cb?: (notification: {
              isNotDisplayed: () => boolean;
              isSkippedMoment: () => boolean;
            }) => void,
          ) => void;
        };
      };
    };
    AppleID?: {
      auth?: {
        init: (cfg: {
          clientId: string;
          scope: string;
          redirectURI: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<{
          authorization?: { id_token?: string };
          user?: { name?: { firstName?: string; lastName?: string } };
        }>;
      };
    };
  }
}

function loadExternalScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load sign-in provider. Please try again.'));
    document.head.appendChild(script);
  });
}

export async function startGoogleProviderFlow(
  providers: OAuthProvidersConfig | null,
  consent?: { termsAccepted?: boolean; privacyAccepted?: boolean },
): Promise<OAuthOutcome> {
  if (!providers?.google.configured || !providers.google.clientId) {
    clientLogger.warn('Google sign-in requested but GOOGLE_CLIENT_ID is not configured.');
    throw new Error(
      'Google sign-in is not available right now. Please continue with your email or username.',
    );
  }

  await loadExternalScript('https://accounts.google.com/gsi/client');
  const googleId = window.google?.accounts?.id;
  if (!googleId) {
    throw new Error('Google sign-in could not start. Please try again.');
  }

  return new Promise<OAuthOutcome>((resolve, reject) => {
    googleId.initialize({
      client_id: providers.google.clientId!,
      callback: async (resp) => {
        try {
          if (!resp.credential) {
            reject(new Error('Google sign-in was cancelled.'));
            return;
          }
          const outcome = await profileService.signInWithGoogle(resp.credential, consent);
          resolve(outcome);
        } catch (err) {
          reject(err);
        }
      },
    });
    googleId.prompt((notification) => {
      if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
        reject(new Error('Google sign-in was cancelled or blocked by the browser.'));
      }
    });
  });
}

export async function startAppleProviderFlow(
  providers: OAuthProvidersConfig | null,
  consent?: { termsAccepted?: boolean; privacyAccepted?: boolean },
): Promise<OAuthOutcome> {
  if (!providers?.apple.configured || !providers.apple.clientId) {
    clientLogger.warn('Apple sign-in requested but APPLE_CLIENT_ID is not configured.');
    throw new Error(
      'Apple sign-in is not available right now. Please continue with your email or username.',
    );
  }

  await loadExternalScript(
    'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
  );
  const appleAuth = window.AppleID?.auth;
  if (!appleAuth) {
    throw new Error('Apple sign-in could not start. Please try again.');
  }

  appleAuth.init({
    clientId: providers.apple.clientId,
    scope: 'name email',
    redirectURI: providers.apple.redirectUri ?? window.location.origin,
    usePopup: true,
  });

  const response = await appleAuth.signIn();
  const idToken = response.authorization?.id_token;
  if (!idToken) {
    throw new Error('Apple sign-in was cancelled.');
  }

  const firstName = response.user?.name?.firstName ?? '';
  const lastName = response.user?.name?.lastName ?? '';
  const fullName = `${firstName} ${lastName}`.trim() || undefined;
  return profileService.signInWithApple(idToken, fullName, consent);
}
