import dotenv from 'dotenv';
dotenv.config();

export const env = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl: process.env.DATABASE_URL || 'postgres://tomato:tomato_password@localhost:5432/tomato_live',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtSecret: process.env.JWT_SECRET || 'super_secret_jwt_change_me',
  webhookSecret: process.env.WEBHOOK_SECRET || 'whsec_aiopen_r2_test',
  enableEvalHooks: process.env.ENABLE_EVAL_HOOKS === 'true',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
};
