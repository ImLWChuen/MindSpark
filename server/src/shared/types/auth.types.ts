import type { ApprovalStatus, User, UserRole } from '../models/user.model.js';

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  refreshToken: string;
  user: User;
}

export interface RegisterEducatorRequest {
  fullName: string;
  email: string;
  password: string;
  termsAccepted: boolean;
  privacyAccepted: boolean;
}

export interface RegisterEducatorResponse {
  message: string;
  status: ApprovalStatus;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface OAuthProvidersConfig {
  google: {
    configured: boolean;
    clientId?: string;
  };
  apple: {
    configured: boolean;
    clientId?: string;
    redirectUri?: string;
  };
}

export interface OAuthPendingResponse {
  status: 'PENDING';
  message: string;
}

export interface OAuthLinkRequiredResponse {
  code: 'LINK_REQUIRED';
  message: string;
  provider: 'google' | 'apple';
  email: string;
  linkToken: string;
}

export interface OAuthConsentRequiredResponse {
  code: 'CONSENT_REQUIRED';
  message: string;
  provider: 'google' | 'apple';
  email: string;
  fullName: string;
  consentToken: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface AuthTokenPayload {
  sub: string;
  username: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

export interface LearnerAuthTokenPayload {
  sub: string;
  role: 'LEARNER';
  tokenType: 'learner';
  iat?: number;
  exp?: number;
}
