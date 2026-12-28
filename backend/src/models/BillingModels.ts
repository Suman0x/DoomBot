import mongoose, { Schema } from 'mongoose';

const PaymentOrderSchema = new Schema(
  {
    razorpayOrderId: { type: String, required: true, unique: true, index: true },
    razorpayPaymentId: { type: String, sparse: true, index: true },
    productType: { type: String, enum: ['pro_pass', 'apex_parts', 'support'], required: true },
    userId: { type: String, index: true },
    userEmail: { type: String },
    supporterName: { type: String },
    supporterMessage: { type: String },
    amountPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['created', 'paid', 'failed'], default: 'created', index: true },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

export const PaymentOrderModel = mongoose.model('PaymentOrder', PaymentOrderSchema);

const SubscriptionSchema = new Schema(
  {
    razorpaySubscriptionId: { type: String, required: true, unique: true, index: true },
    razorpayPlanId: { type: String, required: true },
    planId: { type: String, enum: ['pro_monthly', 'pro_yearly'], required: true },
    userId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired'],
      default: 'created',
      index: true,
    },
    currentStart: { type: Date },
    currentEnd: { type: Date },
    cancelAtPeriodEnd: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const SubscriptionModel = mongoose.model('Subscription', SubscriptionSchema);

const WebhookEventSchema = new Schema(
  {
    eventKey: { type: String, required: true, unique: true, index: true },
    eventType: { type: String, required: true },
    processedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const WebhookEventModel = mongoose.model('WebhookEvent', WebhookEventSchema);
