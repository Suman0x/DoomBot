import { ObjectId } from 'mongodb';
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
  type BillingOrderRecord,
  type BillingPlansResponse,
  type BillingSubscriptionRecord,
  type BillingSubscriptionStatus,
  type UserEntitlements,
} from '@doombot/shared';
import { HttpError, jsonResponse, readJsonBody } from '../http';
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
} from '../razorpay';
import type { ApiContext } from '../types';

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

function isProSubActive(sub: BillingSubscriptionRecord | null): boolean {
  if (!sub) return false;
  if (sub.status === 'active' || sub.status === 'authenticated') return true;
  if (sub.status === 'cancelled' && sub.currentEnd) {
    return new Date(sub.currentEnd).getTime() > Date.now();
  }
  return false;
}

function defaultEntitlements(): UserEntitlements {
  return { proPass: false, supporter: false, totalSupportedInr: 0 };
}

function serializeOrder(doc: any): BillingOrderRecord {
  return {
    id: String(doc._id),
    razorpayOrderId: String(doc.razorpayOrderId),
    razorpayPaymentId: doc.razorpayPaymentId ? String(doc.razorpayPaymentId) : undefined,
    productType:
      doc.productType === 'pro_pass'
        ? 'pro_pass'
        : doc.productType === 'apex_parts'
          ? 'apex_parts'
          : 'support',
    userId: doc.userId ? String(doc.userId) : undefined,
    userEmail: doc.userEmail ? String(doc.userEmail) : undefined,
    supporterName: doc.supporterName ? String(doc.supporterName) : undefined,
    supporterMessage: doc.supporterMessage ? String(doc.supporterMessage) : undefined,
    amountPaise: Number(doc.amountPaise ?? doc.amountCents ?? 0),
    currency: 'INR',
    status: doc.status === 'paid' || doc.status === 'failed' ? doc.status : 'created',
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    paidAt: doc.paidAt ? new Date(doc.paidAt).toISOString() : undefined,
  };
}

function serializeSub(doc: any): BillingSubscriptionRecord {
  return {
    id: String(doc._id),
    razorpaySubscriptionId: String(doc.razorpaySubscriptionId),
    razorpayPlanId: String(doc.razorpayPlanId),
    planId: doc.planId === 'pro_yearly' ? 'pro_yearly' : 'pro_monthly',
    userId: String(doc.userId),
    status: normalizeSubStatus(doc.status),
    currentStart: doc.currentStart ? new Date(doc.currentStart).toISOString() : undefined,
    currentEnd: doc.currentEnd ? new Date(doc.currentEnd).toISOString() : undefined,
    cancelAtPeriodEnd: Boolean(doc.cancelAtPeriodEnd),
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function userQuery(userId: string) {
  return ObjectId.isValid(userId) ? { _id: new ObjectId(userId) } : { _id: userId as any };
}

async function getUserEntitlements(ctx: ApiContext, userId: string): Promise<UserEntitlements> {
  const user = await ctx.db.collection('users').findOne(userQuery(userId), { projection: { entitlements: 1 } });
  return { ...defaultEntitlements(), ...(user?.entitlements || {}) };
}

async function updateUserEntitlements(
  ctx: ApiContext,
  userId: string,
  patch: Partial<UserEntitlements>,
  addSupportInr = 0
): Promise<UserEntitlements> {
  const current = await getUserEntitlements(ctx, userId);
  const next: UserEntitlements = {
    ...current,
    ...patch,
    totalSupportedInr: Math.max(0, (current.totalSupportedInr || 0) + addSupportInr),
  };
  await ctx.db.collection('users').updateOne(userQuery(userId), { $set: { entitlements: next } });
  return next;
}

export async function handleBillingPlans(ctx: ApiContext): Promise<Response> {
  const configured = isRazorpayConfigured(ctx.env);
  const payload: BillingPlansResponse = {
    configured,
    subscriptionsConfigured: areSubscriptionsConfigured(ctx.env),
    keyId: configured ? ctx.env.RAZORPAY_KEY_ID!.trim() : null,
    currency: BILLING_CURRENCY,
    supportPresets: SUPPORT_TIER_PRESETS,
    proPass: PRO_PASS_PRODUCT,
    subscriptions: SUBSCRIPTION_PLANS.map((plan) => ({
      ...plan,
      available: configured && Boolean(getRazorpayPlanId(ctx.env, plan.id)),
    })),
  };
  return jsonResponse(payload, 200, { 'Cache-Control': 'public, max-age=60' });
}

export async function handleBillingStatus(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const [entitlements, orderDocs, subDocs] = await Promise.all([
    getUserEntitlements(ctx, ctx.userId),
    ctx.db.collection('paymentorders').find({ userId: ctx.userId }).sort({ createdAt: -1 }).limit(20).toArray(),
    ctx.db.collection('subscriptions').find({ userId: ctx.userId }).sort({ createdAt: -1 }).limit(10).toArray(),
  ]);
  const subs = subDocs.map(serializeSub);
  const activeSubscription = subs.find((s) => isProSubActive(s)) || null;
  const hasProAccess = Boolean(entitlements.proPass || isProSubActive(activeSubscription));
  return jsonResponse({
    entitlements,
    activeSubscription,
    recentOrders: orderDocs.map(serializeOrder),
    hasProAccess,
  });
}

export async function handleCreateBillingOrder(ctx: ApiContext): Promise<Response> {
  if (!isRazorpayConfigured(ctx.env)) {
    throw new HttpError(
      503,
      'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Cloudflare Pages secrets.'
    );
  }
  const body = await readJsonBody(ctx.request);
  const parsed = createBillingOrderSchema.parse(body);

  if (parsed.productType === 'apex_parts' && !ctx.userId) {
    throw new HttpError(401, 'Please log in to purchase the Apex Parts Pack.');
  }

  let user: any = null;
  if (ctx.userId) {
    user = await ctx.db.collection('users').findOne(userQuery(ctx.userId), {
      projection: { username: 1, email: 1 },
    });
  }

  // Server strictly enforces ₹99 (9900 paise) for apex_parts — client cannot tamper with price
  const isApex = parsed.productType === 'apex_parts';
  const amountPaise = isApex
    ? APEX_PARTS_PRODUCT.amountPaise
    : Math.round((parsed.amountInr ?? 49) * 100);
  const receipt = `${isApex ? 'db_apx' : 'db_sup'}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  const razorpayOrder = await createRazorpayOrder(ctx.env, {
    amountPaise,
    currency: BILLING_CURRENCY,
    receipt,
    notes: {
      productType: parsed.productType,
      userId: ctx.userId || 'guest',
    },
  });

  const now = new Date();
  const doc = {
    razorpayOrderId: razorpayOrder.id,
    productType: parsed.productType,
    userId: ctx.userId || undefined,
    userEmail: user?.email || parsed.supporterEmail || undefined,
    supporterName: parsed.supporterName || user?.username || 'Supporter',
    supporterMessage: parsed.supporterMessage || undefined,
    amountPaise: razorpayOrder.amount,
    currency: BILLING_CURRENCY,
    status: 'created',
    createdAt: now,
    updatedAt: now,
  };
  const insert = await ctx.db.collection('paymentorders').insertOne(doc);

  return jsonResponse(
    {
      keyId: ctx.env.RAZORPAY_KEY_ID!.trim(),
      orderId: razorpayOrder.id,
      amountPaise: razorpayOrder.amount,
      currency: BILLING_CURRENCY,
      productType: parsed.productType,
      description: isApex ? APEX_PARTS_PRODUCT.name : 'Support DoomBot Development',
      prefill: {
        name: user?.username || parsed.supporterName || '',
        email: user?.email || parsed.supporterEmail || '',
      },
      recordId: String(insert.insertedId),
    },
    201
  );
}

export async function handleVerifyBillingOrder(ctx: ApiContext): Promise<Response> {
  if (!isRazorpayConfigured(ctx.env)) {
    throw new HttpError(503, 'Razorpay is not configured on the server.');
  }
  const body = await readJsonBody(ctx.request);
  const parsed = verifyBillingOrderSchema.parse(body);

  const valid = await verifyOrderSignature(
    ctx.env,
    parsed.razorpay_order_id,
    parsed.razorpay_payment_id,
    parsed.razorpay_signature
  );
  if (!valid) throw new HttpError(400, 'Invalid payment signature verification failed.');

  const col = ctx.db.collection('paymentorders');
  const existing = await col.findOne({ razorpayOrderId: parsed.razorpay_order_id });
  if (!existing) throw new HttpError(404, 'Payment order not found.');

  if (existing.productType === 'pro_pass') {
    if (!ctx.userId) throw new HttpError(401, 'Authentication required to claim Pro Unlock Pass.');
    if (existing.userId && existing.userId !== ctx.userId) {
      throw new HttpError(403, 'This order belongs to a different account.');
    }
  }

  let newlyPaid = false;
  let finalDoc = existing;
  if (existing.status !== 'paid') {
    const res = await col.findOneAndUpdate(
      { razorpayOrderId: parsed.razorpay_order_id, status: { $ne: 'paid' } },
      { $set: { status: 'paid', razorpayPaymentId: parsed.razorpay_payment_id, paidAt: new Date(), updatedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (res) {
      finalDoc = res;
      newlyPaid = true;
    } else {
      finalDoc = (await col.findOne({ razorpayOrderId: parsed.razorpay_order_id })) || existing;
    }
  }

  let entitlements: UserEntitlements | null = null;
  if (finalDoc.userId && newlyPaid) {
    if (finalDoc.productType === 'pro_pass') {
      entitlements = await updateUserEntitlements(ctx, finalDoc.userId, {
        proPass: true,
        proPassPurchasedAt: new Date().toISOString(),
      });
    } else if (finalDoc.productType === 'apex_parts') {
      entitlements = await updateUserEntitlements(ctx, finalDoc.userId, {
        apexParts: true,
        apexPartsPurchasedAt: new Date().toISOString(),
      });
    } else {
      entitlements = await updateUserEntitlements(
        ctx,
        finalDoc.userId,
        { supporter: true },
        Math.round(Number(finalDoc.amountPaise ?? finalDoc.amountCents ?? 0) / 100)
      );
    }
  } else if (finalDoc.userId) {
    entitlements = await getUserEntitlements(ctx, finalDoc.userId);
  }

  return jsonResponse({
    verified: true,
    alreadyProcessed: !newlyPaid,
    order: serializeOrder(finalDoc),
    entitlements,
  });
}

export async function handleCreateSubscription(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  if (!isRazorpayConfigured(ctx.env)) {
    throw new HttpError(503, 'Razorpay is not configured yet.');
  }
  const body = await readJsonBody(ctx.request);
  const parsed = createSubscriptionSchema.parse(body);
  const planDef = getSubscriptionPlanById(parsed.planId);
  const razorpayPlanId = getRazorpayPlanId(ctx.env, parsed.planId);
  if (!planDef || !razorpayPlanId) {
    throw new HttpError(
      503,
      `Subscription plan "${parsed.planId}" is not configured. Set ${
        parsed.planId === 'pro_monthly' ? 'RAZORPAY_PLAN_MONTHLY_ID' : 'RAZORPAY_PLAN_YEARLY_ID'
      }.`
    );
  }

  const subDocs = await ctx.db
    .collection('subscriptions')
    .find({ userId: ctx.userId })
    .sort({ createdAt: -1 })
    .limit(10)
    .toArray();
  const active = subDocs.map(serializeSub).find((s) => isProSubActive(s));
  if (active && !active.cancelAtPeriodEnd) {
    throw new HttpError(409, 'You already have an active DoomBot Pro subscription.');
  }

  const user = await ctx.db.collection('users').findOne(userQuery(ctx.userId), { projection: { username: 1, email: 1 } });
  const rzSub = await createRazorpaySubscription(ctx.env, {
    planId: razorpayPlanId,
    totalCount: planDef.interval === 'yearly' ? 10 : 120,
    notes: { userId: ctx.userId, planId: planDef.id },
  });

  const now = new Date();
  const insert = await ctx.db.collection('subscriptions').insertOne({
    razorpaySubscriptionId: rzSub.id,
    razorpayPlanId,
    planId: planDef.id,
    userId: ctx.userId,
    status: normalizeSubStatus(rzSub.status),
    currentStart: rzSub.current_start ? new Date(rzSub.current_start * 1000) : undefined,
    currentEnd: rzSub.current_end ? new Date(rzSub.current_end * 1000) : undefined,
    cancelAtPeriodEnd: false,
    createdAt: now,
    updatedAt: now,
  });

  return jsonResponse(
    {
      keyId: ctx.env.RAZORPAY_KEY_ID!.trim(),
      subscriptionId: rzSub.id,
      planId: planDef.id,
      name: planDef.name,
      currency: BILLING_CURRENCY,
      amountPaise: planDef.amountPaise,
      prefill: { name: user?.username || '', email: user?.email || '' },
      recordId: String(insert.insertedId),
    },
    201
  );
}

export async function handleVerifySubscription(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  if (!isRazorpayConfigured(ctx.env)) throw new HttpError(503, 'Razorpay is not configured on the server.');
  const body = await readJsonBody(ctx.request);
  const parsed = verifySubscriptionSchema.parse(body);

  const valid = await verifySubscriptionSignature(
    ctx.env,
    parsed.razorpay_subscription_id,
    parsed.razorpay_payment_id,
    parsed.razorpay_signature
  );
  if (!valid) throw new HttpError(400, 'Invalid subscription signature.');

  const col = ctx.db.collection('subscriptions');
  const existing = await col.findOne({ razorpaySubscriptionId: parsed.razorpay_subscription_id });
  if (!existing) throw new HttpError(404, 'Subscription record not found.');
  if (existing.userId !== ctx.userId) throw new HttpError(403, 'This subscription belongs to a different account.');

  const updated = await col.findOneAndUpdate(
    { razorpaySubscriptionId: parsed.razorpay_subscription_id },
    { $set: { status: 'active', updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  const sub = serializeSub(updated || existing);
  const entitlements = await updateUserEntitlements(ctx, ctx.userId, {
    activeSubscriptionPlanId: sub.planId,
    activeSubscriptionStatus: 'active',
    subscriptionCurrentEnd: sub.currentEnd,
  });
  return jsonResponse({ verified: true, subscription: sub, entitlements });
}

export async function handleCancelSubscription(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  if (!isRazorpayConfigured(ctx.env)) throw new HttpError(503, 'Razorpay is not configured on the server.');
  const body = await readJsonBody(ctx.request).catch(() => ({}));
  const parsed = cancelSubscriptionSchema.parse(body || {});

  const col = ctx.db.collection('subscriptions');
  const targetDoc = parsed.razorpaySubscriptionId
    ? await col.findOne({ razorpaySubscriptionId: parsed.razorpaySubscriptionId })
    : (await col.find({ userId: ctx.userId }).sort({ createdAt: -1 }).limit(10).toArray()).find((d) =>
        isProSubActive(serializeSub(d))
      );

  if (!targetDoc) throw new HttpError(404, 'No active subscription found.');
  if (targetDoc.userId !== ctx.userId) throw new HttpError(403, 'You cannot cancel another user subscription.');

  const rzResp = await cancelRazorpaySubscription(ctx.env, targetDoc.razorpaySubscriptionId, parsed.cancelAtCycleEnd);
  const nextStatus = parsed.cancelAtCycleEnd ? normalizeSubStatus(rzResp.status) : 'cancelled';
  const currentEndIso = toIsoFromUnix(rzResp.current_end) || (targetDoc.currentEnd ? new Date(targetDoc.currentEnd).toISOString() : undefined);

  const updated = await col.findOneAndUpdate(
    { razorpaySubscriptionId: targetDoc.razorpaySubscriptionId },
    {
      $set: {
        status: nextStatus === 'active' ? 'active' : 'cancelled',
        cancelAtPeriodEnd: parsed.cancelAtCycleEnd,
        ...(currentEndIso ? { currentEnd: new Date(currentEndIso) } : {}),
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  );
  const sub = serializeSub(updated || targetDoc);
  const entitlements = await updateUserEntitlements(ctx, ctx.userId, {
    activeSubscriptionStatus: sub.status,
    subscriptionCurrentEnd: currentEndIso,
  });
  return jsonResponse({ cancelled: true, subscription: sub, entitlements });
}

export async function handleRazorpayWebhook(ctx: ApiContext): Promise<Response> {
  if (!ctx.env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
    throw new HttpError(503, 'RAZORPAY_WEBHOOK_SECRET is not configured.');
  }
  const signature = ctx.request.headers.get('X-Razorpay-Signature') || '';
  const rawBody = await ctx.request.text();
  const valid = await verifyWebhookSignature(ctx.env, rawBody, signature);
  if (!valid) throw new HttpError(400, 'Invalid webhook signature.');

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new HttpError(400, 'Invalid JSON body.');
  }

  const eventType = String(payload?.event || '');
  const headerEventId = ctx.request.headers.get('X-Razorpay-Event-Id') || '';
  const entityId =
    payload?.payload?.payment?.entity?.id ||
    payload?.payload?.subscription?.entity?.id ||
    payload?.payload?.order?.entity?.id ||
    '';
  const eventKey = headerEventId || `${eventType}:${entityId}:${payload?.created_at || ''}`;

  try {
    await ctx.db.collection('webhookevents').insertOne({ eventKey, eventType, processedAt: new Date() });
  } catch (err: any) {
    if (err?.code === 11000) return jsonResponse({ received: true, duplicate: true });
    throw err;
  }

  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderEntity = payload?.payload?.order?.entity;
    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
    const razorpayPaymentId = paymentEntity?.id || '';
    if (razorpayOrderId && razorpayPaymentId) {
      const col = ctx.db.collection('paymentorders');
      const existing = await col.findOne({ razorpayOrderId });
      if (existing && existing.status !== 'paid') {
        const updated = await col.findOneAndUpdate(
          { razorpayOrderId, status: { $ne: 'paid' } },
          { $set: { status: 'paid', razorpayPaymentId, paidAt: new Date(), updatedAt: new Date() } },
          { returnDocument: 'after' }
        );
        if (updated && updated.userId) {
          if (updated.productType === 'pro_pass') {
            await updateUserEntitlements(ctx, updated.userId, {
              proPass: true,
              proPassPurchasedAt: new Date().toISOString(),
            });
          } else if (updated.productType === 'apex_parts') {
            await updateUserEntitlements(ctx, updated.userId, {
              apexParts: true,
              apexPartsPurchasedAt: new Date().toISOString(),
            });
          } else {
            await updateUserEntitlements(
              ctx,
              updated.userId,
              { supporter: true },
              Math.round(Number(updated.amountPaise ?? updated.amountCents ?? 0) / 100)
            );
          }
        }
      }
    }
  }

  if (eventType.startsWith('subscription.')) {
    const subEntity = payload?.payload?.subscription?.entity;
    const razorpaySubId = subEntity?.id;
    if (razorpaySubId) {
      const col = ctx.db.collection('subscriptions');
      const existing = await col.findOne({ razorpaySubscriptionId: razorpaySubId });
      if (existing) {
        const nextStatus = normalizeSubStatus(subEntity.status);
        const currentEndIso = toIsoFromUnix(subEntity.current_end);
        await col.updateOne(
          { razorpaySubscriptionId: razorpaySubId },
          {
            $set: {
              status: nextStatus,
              ...(subEntity.current_start ? { currentStart: new Date(subEntity.current_start * 1000) } : {}),
              ...(currentEndIso ? { currentEnd: new Date(currentEndIso) } : {}),
              updatedAt: new Date(),
            },
          }
        );
        await updateUserEntitlements(ctx, existing.userId, {
          activeSubscriptionPlanId: existing.planId,
          activeSubscriptionStatus: nextStatus,
          subscriptionCurrentEnd: currentEndIso,
        });
      }
    }
  }

  return jsonResponse({ received: true });
}
