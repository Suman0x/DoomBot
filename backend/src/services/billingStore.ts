import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  BillingOrderRecord,
  BillingSubscriptionRecord,
  BillingSubscriptionStatus,
  UserEntitlements,
} from '@doombot/shared';
import { getMongoStatus } from '../config/db';
import { PaymentOrderModel, SubscriptionModel, WebhookEventModel } from '../models/BillingModels';
import { UserModel } from '../models/User';
import { dataStore } from './dataStore';

interface LocalBillingDb {
  orders: BillingOrderRecord[];
  subscriptions: BillingSubscriptionRecord[];
  webhookEvents: string[];
  entitlementsByUser: Record<string, UserEntitlements>;
}

const BILLING_FILE = path.resolve(__dirname, '../../data/billing.json');
const BILLING_DIR = path.dirname(BILLING_FILE);

function genId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function defaultEntitlements(): UserEntitlements {
  return {
    proPass: false,
    supporter: false,
    totalSupportedInr: 0,
  };
}

function readLocalBilling(): LocalBillingDb {
  if (!fs.existsSync(BILLING_FILE)) {
    return { orders: [], subscriptions: [], webhookEvents: [], entitlementsByUser: {} };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(BILLING_FILE, 'utf-8')) as Partial<LocalBillingDb>;
    return {
      orders: Array.isArray(raw.orders) ? raw.orders : [],
      subscriptions: Array.isArray(raw.subscriptions) ? raw.subscriptions : [],
      webhookEvents: Array.isArray(raw.webhookEvents) ? raw.webhookEvents : [],
      entitlementsByUser: raw.entitlementsByUser && typeof raw.entitlementsByUser === 'object' ? raw.entitlementsByUser : {},
    };
  } catch {
    return { orders: [], subscriptions: [], webhookEvents: [], entitlementsByUser: {} };
  }
}

function writeLocalBilling(db: LocalBillingDb): void {
  if (!fs.existsSync(BILLING_DIR)) {
    fs.mkdirSync(BILLING_DIR, { recursive: true });
  }
  fs.writeFileSync(BILLING_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

function serializeOrder(doc: any): BillingOrderRecord {
  return {
    id: String(doc._id || doc.id),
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

function serializeSubscription(doc: any): BillingSubscriptionRecord {
  return {
    id: String(doc._id || doc.id),
    razorpaySubscriptionId: String(doc.razorpaySubscriptionId),
    razorpayPlanId: String(doc.razorpayPlanId),
    planId: doc.planId === 'pro_yearly' ? 'pro_yearly' : 'pro_monthly',
    userId: String(doc.userId),
    status: doc.status as BillingSubscriptionStatus,
    currentStart: doc.currentStart ? new Date(doc.currentStart).toISOString() : undefined,
    currentEnd: doc.currentEnd ? new Date(doc.currentEnd).toISOString() : undefined,
    cancelAtPeriodEnd: Boolean(doc.cancelAtPeriodEnd),
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export function isProSubscriptionActive(sub: BillingSubscriptionRecord | null): boolean {
  if (!sub) return false;
  if (sub.status === 'active' || sub.status === 'authenticated') return true;
  if (sub.status === 'cancelled' && sub.currentEnd) {
    return new Date(sub.currentEnd).getTime() > Date.now();
  }
  return false;
}

export const billingStore = {
  async createOrder(input: Omit<BillingOrderRecord, 'id' | 'createdAt' | 'status'>): Promise<BillingOrderRecord> {
    if (getMongoStatus()) {
      const doc = await PaymentOrderModel.create({
        ...input,
        currency: 'INR',
        status: 'created',
      });
      return serializeOrder(doc);
    }
    const db = readLocalBilling();
    const record: BillingOrderRecord = {
      ...input,
      id: genId(),
      currency: 'INR',
      status: 'created',
      createdAt: new Date().toISOString(),
    };
    db.orders.unshift(record);
    writeLocalBilling(db);
    return record;
  },

  async findOrderByRazorpayId(razorpayOrderId: string): Promise<BillingOrderRecord | null> {
    if (getMongoStatus()) {
      const doc = await PaymentOrderModel.findOne({ razorpayOrderId }).lean();
      return doc ? serializeOrder(doc) : null;
    }
    const db = readLocalBilling();
    return db.orders.find((o) => o.razorpayOrderId === razorpayOrderId) || null;
  },

  async markOrderPaid(
    razorpayOrderId: string,
    razorpayPaymentId: string
  ): Promise<{ order: BillingOrderRecord | null; newlyPaid: boolean }> {
    const paidAt = new Date();
    if (getMongoStatus()) {
      const existing = await PaymentOrderModel.findOne({ razorpayOrderId }).lean();
      if (!existing) return { order: null, newlyPaid: false };
      if (existing.status === 'paid') {
        return { order: serializeOrder(existing), newlyPaid: false };
      }
      const updated = await PaymentOrderModel.findOneAndUpdate(
        { razorpayOrderId, status: { $ne: 'paid' } },
        { $set: { status: 'paid', razorpayPaymentId, paidAt } },
        { new: true }
      ).lean();
      if (!updated) {
        const latest = await PaymentOrderModel.findOne({ razorpayOrderId }).lean();
        return { order: latest ? serializeOrder(latest) : null, newlyPaid: false };
      }
      return { order: serializeOrder(updated), newlyPaid: true };
    }

    const db = readLocalBilling();
    const idx = db.orders.findIndex((o) => o.razorpayOrderId === razorpayOrderId);
    if (idx === -1) return { order: null, newlyPaid: false };
    if (db.orders[idx].status === 'paid') {
      return { order: db.orders[idx], newlyPaid: false };
    }
    db.orders[idx] = {
      ...db.orders[idx],
      status: 'paid',
      razorpayPaymentId,
      paidAt: paidAt.toISOString(),
    };
    writeLocalBilling(db);
    return { order: db.orders[idx], newlyPaid: true };
  },

  async listOrdersByUser(userId: string, limit = 20): Promise<BillingOrderRecord[]> {
    if (getMongoStatus()) {
      const docs = await PaymentOrderModel.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
      return docs.map(serializeOrder);
    }
    const db = readLocalBilling();
    return db.orders.filter((o) => o.userId === userId).slice(0, limit);
  },

  async createSubscription(
    input: Omit<BillingSubscriptionRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<BillingSubscriptionRecord> {
    if (getMongoStatus()) {
      const doc = await SubscriptionModel.create({
        razorpaySubscriptionId: input.razorpaySubscriptionId,
        razorpayPlanId: input.razorpayPlanId,
        planId: input.planId,
        userId: input.userId,
        status: input.status,
        currentStart: input.currentStart ? new Date(input.currentStart) : undefined,
        currentEnd: input.currentEnd ? new Date(input.currentEnd) : undefined,
        cancelAtPeriodEnd: Boolean(input.cancelAtPeriodEnd),
      });
      return serializeSubscription(doc);
    }
    const db = readLocalBilling();
    const now = new Date().toISOString();
    const record: BillingSubscriptionRecord = {
      ...input,
      id: genId(),
      createdAt: now,
      updatedAt: now,
    };
    db.subscriptions.unshift(record);
    writeLocalBilling(db);
    return record;
  },

  async findSubscriptionByRazorpayId(razorpaySubscriptionId: string): Promise<BillingSubscriptionRecord | null> {
    if (getMongoStatus()) {
      const doc = await SubscriptionModel.findOne({ razorpaySubscriptionId }).lean();
      return doc ? serializeSubscription(doc) : null;
    }
    const db = readLocalBilling();
    return db.subscriptions.find((s) => s.razorpaySubscriptionId === razorpaySubscriptionId) || null;
  },

  async getActiveSubscriptionForUser(userId: string): Promise<BillingSubscriptionRecord | null> {
    if (getMongoStatus()) {
      const docs = await SubscriptionModel.find({ userId }).sort({ createdAt: -1 }).limit(10).lean();
      const subs = docs.map(serializeSubscription);
      return subs.find((s) => isProSubscriptionActive(s)) || null;
    }
    const db = readLocalBilling();
    const subs = db.subscriptions.filter((s) => s.userId === userId);
    return subs.find((s) => isProSubscriptionActive(s)) || null;
  },

  async updateSubscription(
    razorpaySubscriptionId: string,
    patch: {
      status?: BillingSubscriptionStatus;
      currentStart?: string;
      currentEnd?: string;
      cancelAtPeriodEnd?: boolean;
    }
  ): Promise<BillingSubscriptionRecord | null> {
    if (getMongoStatus()) {
      const $set: Record<string, unknown> = {};
      if (patch.status !== undefined) $set.status = patch.status;
      if (patch.currentStart !== undefined) $set.currentStart = new Date(patch.currentStart);
      if (patch.currentEnd !== undefined) $set.currentEnd = new Date(patch.currentEnd);
      if (patch.cancelAtPeriodEnd !== undefined) $set.cancelAtPeriodEnd = patch.cancelAtPeriodEnd;
      const doc = await SubscriptionModel.findOneAndUpdate(
        { razorpaySubscriptionId },
        { $set },
        { new: true }
      ).lean();
      return doc ? serializeSubscription(doc) : null;
    }

    const db = readLocalBilling();
    const idx = db.subscriptions.findIndex((s) => s.razorpaySubscriptionId === razorpaySubscriptionId);
    if (idx === -1) return null;
    db.subscriptions[idx] = {
      ...db.subscriptions[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    writeLocalBilling(db);
    return db.subscriptions[idx];
  },

  async getUserEntitlements(userId: string): Promise<UserEntitlements> {
    if (getMongoStatus()) {
      const user = await UserModel.findById(userId).select('entitlements').lean();
      return {
        ...defaultEntitlements(),
        ...(user?.entitlements || {}),
      };
    }
    const db = readLocalBilling();
    return {
      ...defaultEntitlements(),
      ...(db.entitlementsByUser[userId] || {}),
    };
  },

  async grantEntitlementPatch(userId: string, patch: Partial<UserEntitlements>, addSupportInr = 0): Promise<UserEntitlements> {
    const current = await this.getUserEntitlements(userId);
    const next: UserEntitlements = {
      ...current,
      ...patch,
      totalSupportedInr: Math.max(0, (current.totalSupportedInr || 0) + addSupportInr),
    };

    if (getMongoStatus()) {
      await UserModel.findByIdAndUpdate(userId, { $set: { entitlements: next } });
    } else {
      const db = readLocalBilling();
      db.entitlementsByUser[userId] = next;
      writeLocalBilling(db);
      // Best-effort sync into local dataStore user if present
      const existing = await dataStore.findUserById(userId);
      if (existing) {
        await dataStore.updateUser(userId, { entitlements: next } as any);
      }
    }
    return next;
  },

  async recordWebhookEventOnce(eventKey: string, eventType: string): Promise<boolean> {
    if (getMongoStatus()) {
      try {
        await WebhookEventModel.create({ eventKey, eventType });
        return true;
      } catch (err: any) {
        if (err?.code === 11000) return false;
        throw err;
      }
    }
    const db = readLocalBilling();
    if (db.webhookEvents.includes(eventKey)) return false;
    db.webhookEvents.push(eventKey);
    if (db.webhookEvents.length > 500) {
      db.webhookEvents = db.webhookEvents.slice(-500);
    }
    writeLocalBilling(db);
    return true;
  },
};
