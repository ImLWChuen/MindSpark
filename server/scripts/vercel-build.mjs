/**
 * Vercel server build script.
 *
 * - Always generates the Prisma client and compiles TypeScript (`npm run build`).
 * - On Vercel production deployments (`VERCEL_ENV === 'production'`) or when
 *   `RUN_PRISMA_MIGRATE_ON_BUILD === 'true'`, automatically runs
 *   `prisma migrate deploy` before building so the production database schema
 *   never drifts behind newly merged server code.
 * - Preview/PR builds intentionally skip `migrate deploy` so unmerged feature
 *   branches do not mutate the shared production database.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

function run(command, args) {
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', command, ...args], {
        stdio: 'inherit',
        env: process.env,
      })
    : spawnSync(command, args, {
        stdio: 'inherit',
        env: process.env,
      });
  if (result.error) {
    console.error(`[vercel-build] Failed to run ${command} ${args.join(' ')}:`, result.error);
    process.exit(1);
  }
  if (typeof result.status === 'number' && result.status !== 0) {
    process.exit(result.status);
  }
}

const shouldDeployMigrations =
  process.env.VERCEL_ENV === 'production' || process.env.RUN_PRISMA_MIGRATE_ON_BUILD === 'true';

if (shouldDeployMigrations) {
  if (!process.env.DIRECT_URL && !process.env.DATABASE_URL && !fs.existsSync('.env')) {
    console.error(
      '[vercel-build] Production build requires DIRECT_URL or DATABASE_URL to run prisma migrate deploy.',
    );
    process.exit(1);
  }
  console.log('[vercel-build] Running prisma migrate deploy for production environment...');
  run('npx', ['prisma', 'migrate', 'deploy']);
} else {
  console.log(
    `[vercel-build] Skipping prisma migrate deploy (VERCEL_ENV=${process.env.VERCEL_ENV ?? 'local'}).`,
  );
}

run('npm', ['run', 'db:generate']);
run('npm', ['run', 'build']);
