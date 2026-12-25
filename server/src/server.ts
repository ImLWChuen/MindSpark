import { config } from '@infra/configuration/index.js';
import { prisma } from '@data/database_adapter/index.js';
import { ensureDemoAccounts } from '@data/database_adapter/seedDemoUsers.js';
import { app } from './app.js';

export { app };
export default app;

if (config.NODE_ENV !== 'test' && process.env.VERCEL !== '1') {
  const startServer = async () => {
    if (config.NODE_ENV === 'development') {
      try {
        await ensureDemoAccounts(prisma);
      } catch (err) {
        console.warn('[server] Failed to ensure demo accounts on startup:', err);
      }
    }
    app.listen(config.PORT, () => {
      console.log(
        `[server] MindSpark Digital Learning Platform API listening on port ${config.PORT}`,
      );
    });
  };
  void startServer();
}
