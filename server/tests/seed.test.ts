import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/data/database_adapter/index.js';
import {
  DEMO_STAFF_ACCOUNTS,
  ensureDemoAccounts,
} from '../src/data/database_adapter/seedDemoUsers.js';
import { app } from '../src/server.js';

describe('Demo Account Seeding & Login Availability', () => {
  it('idempotently seeds all demo educator and admin accounts so every teammate can log in', async () => {
    await ensureDemoAccounts(prisma);
    await ensureDemoAccounts(prisma);

    for (const account of DEMO_STAFF_ACCOUNTS) {
      const identifier = account.role === 'ADMIN' ? account.username : account.email;
      const res = await request(app).post('/api/auth/login').send({
        username: identifier,
        password: account.password,
      });
      expect(res.status, `Expected 200 login for ${identifier}`).toBe(200);
      expect(res.body.token).toBeTruthy();
      expect(res.body.user.email).toBe(account.email);
      expect(res.body.user.role).toBe(account.role);
    }
  });
});
