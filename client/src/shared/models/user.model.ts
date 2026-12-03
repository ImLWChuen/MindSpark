export type UserRole = 'ADMIN' | 'EDUCATOR';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const CURRENT_TERMS_VERSION = '2026-12-03';
export const CURRENT_PRIVACY_VERSION = '2026-12-03';

export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  termsAcceptedVersion?: string | null;
  privacyAcceptedVersion?: string | null;
  legalAcceptedAt?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  username?: string;
  email: string;
  fullName: string;
  password: string;
  role: UserRole;
}

export interface UpdateUserInput {
  email?: string;
  fullName?: string;
  isActive?: boolean;
  approvalStatus?: ApprovalStatus;
  password?: string;
}
