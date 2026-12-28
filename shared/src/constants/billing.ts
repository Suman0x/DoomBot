export type BillingCurrency = 'INR';

export type OneTimeBillingProductId = 'pro_pass' | 'support';
export type SubscriptionPlanId = 'pro_monthly' | 'pro_yearly';
export type BillingItemId = OneTimeBillingProductId | SubscriptionPlanId;

export interface SupportTierPreset {
  id: string;
  label: string;
  amountInr: number;
  amountPaise: number;
  description: string;
}

export interface BillingProductDefinition {
  id: 'pro_pass';
  name: string;
  tagline: string;
  amountInr: number;
  amountPaise: number;
  currency: BillingCurrency;
  billingType: 'one_time';
  features: string[];
}

export interface SubscriptionPlanDefinition {
  id: SubscriptionPlanId;
  name: string;
  interval: 'monthly' | 'yearly';
  amountInr: number;
  amountPaise: number;
  currency: BillingCurrency;
  billingType: 'subscription';
  badge?: string;
  features: string[];
}

export const BILLING_CURRENCY: BillingCurrency = 'INR';

export const SUPPORT_MIN_AMOUNT_INR = 49;
export const SUPPORT_MAX_AMOUNT_INR = 500000;

export const SUPPORT_TIER_PRESETS: SupportTierPreset[] = [
  {
    id: 'supporter_coffee',
    label: 'Fuel the Arena',
    amountInr: 1857,
    amountPaise: 185700,
    description: 'Helps cover multiplayer server and hosting costs (~$20).',
  },
  {
    id: 'supporter_lab',
    label: 'Lab Patron',
    amountInr: 4548,
    amountPaise: 454800,
    description: 'Supports new 3D weapons, arenas, and AI features (~$49).',
  },
  {
    id: 'supporter_sponsor',
    label: 'Event Sponsor',
    amountInr: 9190,
    amountPaise: 919000,
    description: 'Sponsor community robot tournaments and STEM builds (~$99).',
  },
];

export const APEX_PARTS_PRODUCT = {
  id: 'apex_parts' as const,
  name: 'Apex Parts Pack (10 Parts)',
  tagline: 'One-time unlock · 10 animated premium robot parts',
  amountInr: 99,
  amountPaise: 9900,
  currency: BILLING_CURRENCY,
  billingType: 'one_time' as const,
  features: [
    '2 Dreadnought Chassis: Apex Sovereign & Void Phantom',
    '2 Drivetrains: Quantum Treads & Warp Thrusters',
    '2 Sensors: Quantum Eye & Chronos LiDAR',
    '2 Apex Weapons: Singularity Cannon & Nova Lance',
    '2 Cores: Aegis Core & Infinity Reactor',
  ],
};

export const PRO_PASS_PRODUCT: BillingProductDefinition = {
  id: 'pro_pass',
  name: 'DoomBot Pro Pass (Lifetime)',
  tagline: 'One-time purchase · All-time unlock (~$299)',
  amountInr: 27755,
  amountPaise: 2775500,
  currency: BILLING_CURRENCY,
  billingType: 'one_time',
  features: [
    'Permanent unlock for all premium robot skins & visual effects',
    'Priority access to experimental chassis & weapon blueprints',
    'Pro Engineer badge displayed on your profile & leaderboard',
    'No recurring charges — pay once, keep forever',
  ],
};

export const SUBSCRIPTION_PLANS: SubscriptionPlanDefinition[] = [
  {
    id: 'pro_monthly',
    name: 'Pro Monthly',
    interval: 'monthly',
    amountInr: 1763.67,
    amountPaise: 176367,
    currency: BILLING_CURRENCY,
    billingType: 'subscription',
    features: [
      'Everything in DoomBot Pro Pass while active (~$19/mo)',
      'Higher AI Assistant & Studio block synthesis limits',
      'Priority matchmaking queue in 1v1 Battle Arena',
      'Cancel anytime from your Billing dashboard',
    ],
  },
  {
    id: 'pro_yearly',
    name: 'Pro Yearly',
    interval: 'yearly',
    amountInr: 9189.78,
    amountPaise: 918978,
    currency: BILLING_CURRENCY,
    billingType: 'subscription',
    badge: 'Save 57%',
    features: [
      'Everything in Pro Monthly for 12 full months (~$99/yr)',
      'Best value compared to monthly billing',
      'Early access to seasonal arenas & tournament brackets',
      'Cancel anytime — keeps access until period end',
    ],
  },
];

export const PRO_EXCLUSIVE_SKINS = ['cyber_grid', 'stealth_alloy', 'hazard_stripe'] as const;

export function getSubscriptionPlanById(planId: string): SubscriptionPlanDefinition | undefined {
  return SUBSCRIPTION_PLANS.find((plan) => plan.id === planId);
}

export function formatInrFromPaise(amountPaise: number): string {
  const inr = amountPaise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: inr % 1 === 0 ? 0 : 2,
  }).format(inr);
}
