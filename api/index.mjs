/**
 * Vercel Serverless Function entrypoint for MindSpark Express API.
 * Imports the compiled Express `app` (without calling `app.listen()`).
 */
import app from '../server/dist/app.js';

export default app;
