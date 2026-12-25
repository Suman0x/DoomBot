import type { PagesEnv } from './types';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

export function isRazorpayConfigured(env: PagesEnv): boolean {
  return Boolean(env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim());
}

export function getRazorpayPlanId(env: PagesEnv, planId: 'pro_monthly' | 'pro_yearly'): string {
  if (planId === 'pro_monthly') return (env.RAZORPAY_PLAN_MONTHLY_ID || '').trim();
  return (env.RAZORPAY_PLAN_YEARLY_ID || '').trim();
}

export function areSubscriptionsConfigured(env: PagesEnv): boolean {
  return (
    isRazorpayConfigured(env) &&
    Boolean(env.RAZORPAY_PLAN_MONTHLY_ID?.trim() || env.RAZORPAY_PLAN_YEARLY_ID?.trim())
  );
}

function getAuthHeader(env: PagesEnv): string {
  const raw = `${(env.RAZORPAY_KEY_ID || '').trim()}:${(env.RAZORPAY_KEY_SECRET || '').trim()}`;
  return `Basic ${btoa(raw)}`;
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = aHex.trim().toLowerCase();
  const b = bHex.trim().toLowerCase();
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSha256Hex(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyOrderSignature(
  env: PagesEnv,
  orderId: string,
  paymentId: string,
  signature: string
): Promise<boolean> {
  const secret = (env.RAZORPAY_KEY_SECRET || '').trim();
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = await hmacSha256Hex(`${orderId}|${paymentId}`, secret);
  return timingSafeHexEqual(expected, signature);
}

export async function verifySubscriptionSignature(
  env: PagesEnv,
  subscriptionId: string,
  paymentId: string,
  signature: string
): Promise<boolean> {
  const secret = (env.RAZORPAY_KEY_SECRET || '').trim();
  if (!secret || !subscriptionId || !paymentId || !signature) return false;
  const expected = await hmacSha256Hex(`${paymentId}|${subscriptionId}`, secret);
  return timingSafeHexEqual(expected, signature);
}

export async function verifyWebhookSignature(
  env: PagesEnv,
  rawBody: string,
  signature: string
): Promise<boolean> {
  const secret = (env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!secret || !rawBody || !signature) return false;
  const expected = await hmacSha256Hex(rawBody, secret);
  return timingSafeHexEqual(expected, signature);
}

export interface RazorpayOrderResp {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export interface RazorpaySubResp {
  id: string;
  plan_id: string;
  status: string;
  current_start?: number | null;
  current_end?: number | null;
}

export async function createRazorpayOrder(
  env: PagesEnv,
  params: { amountPaise: number; currency?: string; receipt: string; notes?: Record<string, string> }
): Promise<RazorpayOrderResp> {
  const res = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: 'POST',
    headers: {
      Authorization: getAuthHeader(env),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: params.currency || 'INR',
      receipt: params.receipt.slice(0, 40),
      notes: params.notes || {},
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (${res.status}): ${errText.slice(0, 240)}`);
  }
  return (await res.json()) as RazorpayOrderResp;
}

export async function createRazorpaySubscription(
  env: PagesEnv,
  params: { planId: string; totalCount?: number; notes?: Record<string, string> }
): Promise<RazorpaySubResp> {
  const res = await fetch(`${RAZORPAY_API_BASE}/subscriptions`, {
    method: 'POST',
    headers: {
      Authorization: getAuthHeader(env),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      plan_id: params.planId,
      total_count: params.totalCount ?? 120,
      customer_notify: 1,
      notes: params.notes || {},
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Razorpay subscription creation failed (${res.status}): ${errText.slice(0, 240)}`);
  }
  return (await res.json()) as RazorpaySubResp;
}

export async function cancelRazorpaySubscription(
  env: PagesEnv,
  subscriptionId: string,
  cancelAtCycleEnd = true
): Promise<RazorpaySubResp> {
  const res = await fetch(`${RAZORPAY_API_BASE}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: getAuthHeader(env),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Razorpay subscription cancel failed (${res.status}): ${errText.slice(0, 240)}`);
  }
  return (await res.json()) as RazorpaySubResp;
}
