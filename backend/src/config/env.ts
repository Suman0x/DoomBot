import path from 'path';
import dotenv from 'dotenv';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEV_JWT_SECRET = 'doombot-dev-secret-change-in-production';
const DEFAULT_GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = process.env.JWT_SECRET || '';

if (nodeEnv === 'production') {
  if (!rawJwtSecret || rawJwtSecret === DEV_JWT_SECRET || rawJwtSecret.length < 32) {
    throw new Error(
      '[Config] FATAL: JWT_SECRET must be set to a strong secret (>= 32 characters) and not the dev default in production.'
    );
  }
}

const rawGeminiModels = (process.env.GEMINI_MODELS || '').trim();
const geminiModels = rawGeminiModels
  ? rawGeminiModels
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
  : DEFAULT_GEMINI_MODELS;

const rawSeedDemo = process.env.SEED_DEMO_ACCOUNTS?.trim().toLowerCase();
const seedDemoAccounts =
  rawSeedDemo === 'true' ? true : rawSeedDemo === 'false' ? false : nodeEnv !== 'production';

export const env = {
  PORT: Number(process.env.PORT || 4000),
  NODE_ENV: nodeEnv,
  MONGODB_URI: process.env.MONGODB_URI || '',
  JWT_SECRET: rawJwtSecret || DEV_JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODELS: geminiModels.join(','),
  geminiModels,
  SEED_DEMO_ACCOUNTS: seedDemoAccounts,
  seedDemoAccounts,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  RAZORPAY_KEY_ID: (process.env.RAZORPAY_KEY_ID || '').trim(),
  RAZORPAY_KEY_SECRET: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  RAZORPAY_WEBHOOK_SECRET: (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim(),
  RAZORPAY_PLAN_MONTHLY_ID: (process.env.RAZORPAY_PLAN_MONTHLY_ID || '').trim(),
  RAZORPAY_PLAN_YEARLY_ID: (process.env.RAZORPAY_PLAN_YEARLY_ID || '').trim(),
};
