import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import {
  APEX_PARTS_PRODUCT,
  BILLING_CURRENCY,
  cancelSubscriptionSchema,
  createBillingOrderSchema,
  createSubscriptionSchema,
  getSubscriptionPlanById,
  PRO_PASS_PRODUCT,
  SUBSCRIPTION_PLANS,
  SUPPORT_TIER_PRESETS,
  verifyBillingOrderSchema,
  verifySubscriptionSchema,
  type BillingPlansResponse,
  type BillingSubscriptionStatus,
} from '@doombot/shared';
import { env } from '../config/env';
import { AuthRequest } from '../middleware/authMiddleware';
import { billingStore, isProSubscriptionActive } from '../services/billingStore';
import { dataStore } from '../services/dataStore';
import {
  areSubscriptionsConfigured,
  cancelRazorpaySubscription,
  createRazorpayOrder,
  createRazorpaySubscription,
  getRazorpayPlanId,
  isRazorpayConfigured,
  verifyOrderSignature,
  verifySubscriptionSignature,
  verifyWebhookSignature,
} from '../services/razorpayService';

function toIsoFromUnix(sec?: number | null): string | undefined {
  if (!sec || !Number.isFinite(sec)) return undefined;
  return new Date(sec * 1000).toISOString();
}

function normalizeSubStatus(raw?: string): BillingSubscriptionStatus {
  switch (raw) {
    case 'authenticated':
    case 'active':
    case 'pending':
    case 'halted':
    case 'cancelled':
    case 'completed':
    case 'expired':
      return raw;
    default:
      return 'created';
  }
}

export function getBillingPlans(_req: Request, res: Response) {
  const configured = isRazorpayConfigured();
  const payload: BillingPlansResponse = {
    configured,
    subscriptionsConfigured: areSubscriptionsConfigured(),
    keyId: configured ? env.RAZORPAY_KEY_ID : null,
    currency: BILLING_CURRENCY,
    supportPresets: SUPPORT_TIER_PRESETS,
    proPass: PRO_PASS_PRODUCT,
    subscriptions: SUBSCRIPTION_PLANS.map((plan) => ({
      ...plan,
      available: configured && Boolean(getRazorpayPlanId(plan.id)),
    })),
  };
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(payload);
}

export async function getBillingStatus(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const [entitlements, activeSubscription, recentOrders] = await Promise.all([
      billingStore.getUserEntitlements(userId),
      billingStore.getActiveSubscriptionForUser(userId),
      billingStore.listOrdersByUser(userId, 20),
    ]);

    const hasProAccess = Boolean(entitlements.proPass || isProSubscriptionActive(activeSubscription));
    res.json({
      entitlements,
      activeSubscription,
      recentOrders,
      hasProAccess,
    });
  } catch (err) {
    next(err);
  }
}

export async function createBillingOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({
        message: 'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to enable payments.',
      });
    }

    const parsed = createBillingOrderSchema.parse(req.body);
    const userId = req.userId || undefined;
    const user = userId ? await dataStore.findUserById(userId) : null;

    if (parsed.productType === 'apex_parts' && !userId) {
      return res.status(401).json({ message: 'Please log in to purchase the Apex Parts Pack.' });
    }

    // Server strictly enforces ₹99 (9900 paise) for apex_parts — client cannot tamper with price
    const isApex = parsed.productType === 'apex_parts';
    const amountPaise = isApex
      ? APEX_PARTS_PRODUCT.amountPaise
      : Math.round((parsed.amountInr ?? 49) * 100);
    const receipt = `${isApex ? 'db_apx' : 'db_sup'}_${crypto.randomBytes(6).toString('hex')}`;

    const razorpayOrder = await createRazorpayOrder({
      amountPaise,
      currency: BILLING_CURRENCY,
      receipt,
      notes: {
        productType: parsed.productType,
        userId: userId || 'guest',
        ...(parsed.supporterName ? { supporterName: parsed.supporterName.slice(0, 80) } : {}),
      },
    });

    const record = await billingStore.createOrder({
      razorpayOrderId: razorpayOrder.id,
      productType: parsed.productType,
      userId,
      userEmail: user?.email || parsed.supporterEmail || undefined,
      supporterName: parsed.supporterName || user?.username || 'Supporter',
      supporterMessage: parsed.supporterMessage || undefined,
      amountPaise: razorpayOrder.amount,
      currency: BILLING_CURRENCY,
    });

    res.status(201).json({
      keyId: env.RAZORPAY_KEY_ID,
      orderId: razorpayOrder.id,
      amountPaise: razorpayOrder.amount,
      currency: BILLING_CURRENCY,
      productType: parsed.productType,
      description: isApex ? APEX_PARTS_PRODUCT.name : 'Support DoomBot Development',
      prefill: {
        name: user?.username || parsed.supporterName || '',
        email: user?.email || parsed.supporterEmail || '',
      },
      recordId: record.id,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyBillingOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({ message: 'Razorpay is not configured on the server.' });
    }

    const parsed = verifyBillingOrderSchema.parse(req.body);
    const valid = verifyOrderSignature(
      parsed.razorpay_order_id,
      parsed.razorpay_payment_id,
      parsed.razorpay_signature
    );

    if (!valid) {
      return res.status(400).json({ message: 'Invalid payment signature verification failed.' });
    }

    const existing = await billingStore.findOrderByRazorpayId(parsed.razorpay_order_id);
    if (!existing) {
      return res.status(404).json({ message: 'Payment order not found.' });
    }

    if (existing.productType === 'pro_pass') {
      if (!req.userId) {
        return res.status(401).json({ message: 'Authentication required to claim Pro Unlock Pass.' });
      }
      if (existing.userId && existing.userId !== req.userId) {
        return res.status(403).json({ message: 'This order belongs to a different account.' });
      }
    }

    const { order, newlyPaid } = await billingStore.markOrderPaid(
      parsed.razorpay_order_id,
      parsed.razorpay_payment_id
    );

    let entitlements = null;
    if (order && order.userId && newlyPaid) {
      if (order.productType === 'pro_pass') {
        entitlements = await billingStore.grantEntitlementPatch(order.userId, {
          proPass: true,
          proPassPurchasedAt: new Date().toISOString(),
        });
      } else if (order.productType === 'apex_parts') {
        entitlements = await billingStore.grantEntitlementPatch(order.userId, {
          apexParts: true,
          apexPartsPurchasedAt: new Date().toISOString(),
        });
      } else {
        entitlements = await billingStore.grantEntitlementPatch(
          order.userId,
          { supporter: true },
          Math.round(order.amountPaise / 100)
        );
      }
    } else if (order?.userId) {
      entitlements = await billingStore.getUserEntitlements(order.userId);
    }

    res.json({
      verified: true,
      alreadyProcessed: !newlyPaid,
      order,
      entitlements,
    });
  } catch (err) {
    next(err);
  }
}

export async function createBillingSubscription(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({
        message: 'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to enable subscriptions.',
      });
    }

    const userId = req.userId!;
    const parsed = createSubscriptionSchema.parse(req.body);
    const planDef = getSubscriptionPlanById(parsed.planId);
    const razorpayPlanId = getRazorpayPlanId(parsed.planId);

    if (!planDef || !razorpayPlanId) {
      return res.status(503).json({
        message: `Subscription plan "${parsed.planId}" is not configured. Set ${
          parsed.planId === 'pro_monthly' ? 'RAZORPAY_PLAN_MONTHLY_ID' : 'RAZORPAY_PLAN_YEARLY_ID'
        } in server environment variables.`,
      });
    }

    const existingActive = await billingStore.getActiveSubscriptionForUser(userId);
    if (existingActive && !existingActive.cancelAtPeriodEnd) {
      return res.status(409).json({
        message: 'You already have an active DoomBot Pro subscription.',
      });
    }

    const user = await dataStore.findUserById(userId);
    const razorpaySub = await createRazorpaySubscription({
      planId: razorpayPlanId,
      totalCount: planDef.interval === 'yearly' ? 10 : 120,
      customerNotify: 1,
      notes: {
        userId,
        planId: planDef.id,
      },
    });

    const record = await billingStore.createSubscription({
      razorpaySubscriptionId: razorpaySub.id,
      razorpayPlanId,
      planId: planDef.id,
      userId,
      status: normalizeSubStatus(razorpaySub.status),
      currentStart: toIsoFromUnix(razorpaySub.current_start),
      currentEnd: toIsoFromUnix(razorpaySub.current_end),
      cancelAtPeriodEnd: false,
    });

    res.status(201).json({
      keyId: env.RAZORPAY_KEY_ID,
      subscriptionId: razorpaySub.id,
      planId: planDef.id,
      name: planDef.name,
      currency: BILLING_CURRENCY,
      amountPaise: planDef.amountPaise,
      prefill: {
        name: user?.username || '',
        email: user?.email || '',
      },
      recordId: record.id,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyBillingSubscription(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({ message: 'Razorpay is not configured on the server.' });
    }

    const userId = req.userId!;
    const parsed = verifySubscriptionSchema.parse(req.body);
    const valid = verifySubscriptionSignature(
      parsed.razorpay_subscription_id,
      parsed.razorpay_payment_id,
      parsed.razorpay_signature
    );

    if (!valid) {
      return res.status(400).json({ message: 'Invalid subscription signature.' });
    }

    const existing = await billingStore.findSubscriptionByRazorpayId(parsed.razorpay_subscription_id);
    if (!existing) {
      return res.status(404).json({ message: 'Subscription record not found.' });
    }
    if (existing.userId !== userId) {
      return res.status(403).json({ message: 'This subscription belongs to a different account.' });
    }

    const updated = await billingStore.updateSubscription(parsed.razorpay_subscription_id, {
      status: 'active',
    });

    const entitlements = await billingStore.grantEntitlementPatch(userId, {
      activeSubscriptionPlanId: existing.planId,
      activeSubscriptionStatus: 'active',
      subscriptionCurrentEnd: updated?.currentEnd,
    });

    res.json({
      verified: true,
      subscription: updated,
      entitlements,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelBillingSubscription(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({ message: 'Razorpay is not configured on the server.' });
    }

    const userId = req.userId!;
    const parsed = cancelSubscriptionSchema.parse(req.body || {});
    const targetSub = parsed.razorpaySubscriptionId
      ? await billingStore.findSubscriptionByRazorpayId(parsed.razorpaySubscriptionId)
      : await billingStore.getActiveSubscriptionForUser(userId);

    if (!targetSub) {
      return res.status(404).json({ message: 'No active subscription found.' });
    }
    if (targetSub.userId !== userId) {
      return res.status(403).json({ message: 'You cannot cancel another user subscription.' });
    }

    const rzResp = await cancelRazorpaySubscription(targetSub.razorpaySubscriptionId, parsed.cancelAtCycleEnd);
    const nextStatus = parsed.cancelAtCycleEnd ? normalizeSubStatus(rzResp.status) : 'cancelled';
    const currentEnd = toIsoFromUnix(rzResp.current_end) || targetSub.currentEnd;

    const updated = await billingStore.updateSubscription(targetSub.razorpaySubscriptionId, {
      status: nextStatus === 'active' ? 'active' : 'cancelled',
      cancelAtPeriodEnd: parsed.cancelAtCycleEnd,
      currentEnd,
    });

    const entitlements = await billingStore.grantEntitlementPatch(userId, {
      activeSubscriptionStatus: updated?.status,
      subscriptionCurrentEnd: currentEnd,
    });

    res.json({
      cancelled: true,
      subscription: updated,
      entitlements,
    });
  } catch (err) {
    next(err);
  }
}

export async function handleRazorpayWebhook(req: Request & { rawBody?: string }, res: Response, next: NextFunction) {
  try {
    if (!env.RAZORPAY_WEBHOOK_SECRET) {
      return res.status(503).json({ message: 'RAZORPAY_WEBHOOK_SECRET is not configured.' });
    }

    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    if (!verifyWebhookSignature(rawBody, signature)) {
      return res.status(400).json({ message: 'Invalid webhook signature.' });
    }

    const eventType = String(req.body?.event || '');
    const headerEventId = String(req.headers['x-razorpay-event-id'] || '');
    const entityId =
      req.body?.payload?.payment?.entity?.id ||
      req.body?.payload?.subscription?.entity?.id ||
      req.body?.payload?.order?.entity?.id ||
      '';
    const eventKey = headerEventId || `${eventType}:${entityId}:${req.body?.created_at || ''}`;

    const isFirstTime = await billingStore.recordWebhookEventOnce(eventKey, eventType);
    if (!isFirstTime) {
      return res.json({ received: true, duplicate: true });
    }

    // Handle one-time payment events
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = req.body?.payload?.payment?.entity;
      const orderEntity = req.body?.payload?.order?.entity;
      const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
      const razorpayPaymentId = paymentEntity?.id || '';

      if (razorpayOrderId && razorpayPaymentId) {
        const { order, newlyPaid } = await billingStore.markOrderPaid(razorpayOrderId, razorpayPaymentId);
        if (order && order.userId && newlyPaid) {
          if (order.productType === 'pro_pass') {
            await billingStore.grantEntitlementPatch(order.userId, {
              proPass: true,
              proPassPurchasedAt: new Date().toISOString(),
            });
          } else {
            await billingStore.grantEntitlementPatch(
              order.userId,
              { supporter: true },
              Math.round(order.amountPaise / 100)
            );
          }
        }
      }
    }

    // Handle subscription lifecycle events
    if (eventType.startsWith('subscription.')) {
      const subEntity = req.body?.payload?.subscription?.entity;
      const razorpaySubId = subEntity?.id;
      if (razorpaySubId) {
        const existing = await billingStore.findSubscriptionByRazorpayId(razorpaySubId);
        if (existing) {
          const nextStatus = normalizeSubStatus(subEntity.status);
          const currentStart = toIsoFromUnix(subEntity.current_start);
          const currentEnd = toIsoFromUnix(subEntity.current_end);
          await billingStore.updateSubscription(razorpaySubId, {
            status: nextStatus,
            currentStart,
            currentEnd,
            cancelAtPeriodEnd: nextStatus === 'cancelled' ? false : existing.cancelAtPeriodEnd,
          });
          await billingStore.grantEntitlementPatch(existing.userId, {
            activeSubscriptionPlanId: existing.planId,
            activeSubscriptionStatus: nextStatus,
            subscriptionCurrentEnd: currentEnd || existing.currentEnd,
          });
        }
      }
    }

    res.json({ received: true });
  } catch (err) {
    next(err);
  }
}
