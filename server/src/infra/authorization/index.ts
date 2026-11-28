/**
 * server/src/infra/authorization
 * Responsibility: Role-based access control (ADMIN / EDUCATOR) and assigned-student guards.
 */
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@shared/models/user.model.js';
import { ForbiddenError, UnauthorizedError } from '../error_handling/index.js';

type StudentAccessChecker = (educatorId: string, studentId: string) => Promise<boolean>;

let studentAccessChecker: StudentAccessChecker | null = null;

export function registerStudentAccessChecker(checker: StudentAccessChecker): void {
  studentAccessChecker = checker;
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError(`Role ${req.user.role} is not permitted to access this resource`));
      return;
    }
    next();
  };
}

export function requireAssignedStudent(paramName = 'studentId') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (req.user.role === 'ADMIN') {
      next();
      return;
    }

    const rawParam = req.params[paramName];
    const studentId = Array.isArray(rawParam) ? rawParam[0] : (rawParam ?? req.body?.studentId);
    if (!studentId) {
      next(new ForbiddenError('Missing student identifier for access check'));
      return;
    }

    if (!studentAccessChecker) {
      next(new ForbiddenError('Student access checker not configured'));
      return;
    }

    try {
      const allowed = await studentAccessChecker(req.user.sub, studentId);
      if (!allowed) {
        next(new ForbiddenError('Educator is not assigned to this student'));
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
