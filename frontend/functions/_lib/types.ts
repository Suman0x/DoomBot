import type { Db } from 'mongodb';

export interface PagesEnv {
  MONGODB_URI?: string;
  JWT_SECRET?: string;
  JWT_EXPIRES_IN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODELS?: string;
  GOOGLE_CLIENT_ID?: string;
  CLIENT_URL?: string;
  SEED_DEMO_ACCOUNTS?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  RAZORPAY_PLAN_MONTHLY_ID?: string;
  RAZORPAY_PLAN_YEARLY_ID?: string;
}

export interface ApiContext {
  request: Request;
  env: PagesEnv;
  db: Db;
  userId: string | null;
  params: Record<string, string | string[]>;
}
