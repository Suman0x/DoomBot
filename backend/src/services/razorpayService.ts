import crypto from 'crypto';
import { env } from '../config/env';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

export function isRazorpayConfigured(): boolean {
  return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

export function getRazorpayPlanId(planId: 'pro_monthly' | 'pro_yearly'): string {
  if (planId === 'pro_monthly') return env.RAZORPAY_PLAN_MONTHLY_ID;
  return env.RAZORPAY_PLAN_YEARLY_ID;
}

export function areSubscriptionsConfigured(): boolean {
  return isRazorpayConfigured() && Boolean(env.RAZORPAY_PLAN_MONTHLY_ID || env.RAZORPAY_PLAN_YEARLY_ID);
}

function getAuthHeader(): string {
  const credentials = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  return `Basic ${credentials}`;
}

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
  notes?: Record<string, string>;
}

export interface RazorpaySubscriptionResponse {
  id: string;
  plan_id: string;
  status: string;
  current_start?: number | null;
  current_end?: number | null;
  short_url?: string;
  notes?: Record<string, string>;
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResponse> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }

  const res = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: 'POST',
    headers: {
      Authorization: getAuthHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: params.currency || 'INR',
      receipt: params.receipt.slice(0, 40),
      notes: params.notes || {},
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  return (await res.json()) as RazorpayOrderResponse;
}

export async function createRazorpaySubscription(params: {
  planId: string;
  totalCount?: number;
  customerNotify?: 0 | 1;
  notes?: Record<string, string>;
}): Promise<RazorpaySubscriptionResponse> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }

  const res = await fetch(`${RAZORPAY_API_BASE}/subscriptions`, {
    method: 'POST',
    headers: {
      Authorization: getAuthHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      plan_id: params.planId,
      total_count: params.totalCount ?? 120,
      customer_notify: params.customerNotify ?? 1,
      notes: params.notes || {},
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Razorpay subscription creation failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  return (await res.json()) as RazorpaySubscriptionResponse;
}

export async function cancelRazorpaySubscription(
  subscriptionId: string,
  cancelAtCycleEnd = true
): Promise<RazorpaySubscriptionResponse> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }

  const res = await fetch(`${RAZORPAY_API_BASE}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: getAuthHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Razorpay subscription cancel failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  return (await res.json()) as RazorpaySubscriptionResponse;
}

export function safeHmacEquals(payload: string, signatureHex: string, secret: string): boolean {
  if (!payload || !signatureHex || !secret) return false;
  const expectedHex = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(signatureHex.trim(), 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyOrderSignature(orderId: string, paymentId: string, signature: string): boolean {
  return safeHmacEquals(`${orderId}|${paymentId}`, signature, env.RAZORPAY_KEY_SECRET);
}

export function verifySubscriptionSignature(subscriptionId: string, paymentId: string, signature: string): boolean {
  return safeHmacEquals(`${paymentId}|${subscriptionId}`, signature, env.RAZORPAY_KEY_SECRET);
}

export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return false;
  return safeHmacEquals(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET);
}
