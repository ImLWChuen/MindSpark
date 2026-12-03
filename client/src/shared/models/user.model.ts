export type UserRole = 'ADMIN' | 'EDUCATOR';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  username: string;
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
