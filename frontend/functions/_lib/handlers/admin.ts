import { computeLevelFromXp, isAdminEmail, MAX_STORY_LEVEL } from '@doombot/shared';
import { HttpError, jsonResponse, readJsonBody } from '../http';
import { mapMongoRobot, mapMongoUser, sanitizeUser, toObjectId } from '../mongo';
import type { ApiContext } from '../types';

export interface PlatformSettingsDoc {
  announcementText: string;
  announcementTone: 'info' | 'warning' | 'success';
  maintenanceMode: boolean;
  pvpEnabled: boolean;
  apexCheckoutEnabled: boolean;
  aiCoachEnabled: boolean;
  updatedAt: string;
}

const DEFAULT_SETTINGS: PlatformSettingsDoc = {
  announcementText: '',
  announcementTone: 'info',
  maintenanceMode: false,
  pvpEnabled: true,
  apexCheckoutEnabled: true,
  aiCoachEnabled: true,
  updatedAt: new Date(0).toISOString(),
};

async function requireAdmin(ctx: ApiContext) {
  if (!ctx.userId) {
    throw new HttpError(401, 'Unauthorized');
  }
  const oid = toObjectId(ctx.userId);
  if (!oid) {
    throw new HttpError(401, 'Invalid session');
  }
  const doc = await ctx.db.collection('users').findOne({ _id: oid });
  if (!doc || !isAdminEmail(doc.email)) {
    throw new HttpError(403, 'Admin access required.');
  }
  return mapMongoUser(doc);
}

async function writeAudit(
  ctx: ApiContext,
  actorEmail: string,
  action: string,
  targetType: 'user' | 'robot' | 'order' | 'settings',
  targetLabel: string,
  details?: string
) {
  try {
    await ctx.db.collection('admin_audit_logs').insertOne({
      actorEmail,
      action,
      targetType,
      targetLabel,
      details: details || '',
      createdAt: new Date(),
    });
  } catch {
    // never block primary admin action on audit insert failure
  }
}

export async function handleGetPlatformConfig(ctx: ApiContext): Promise<Response> {
  const doc = await ctx.db.collection('platformsettings').findOne({ _id: 'global' as any });
  const settings: PlatformSettingsDoc = doc
    ? {
        announcementText: String(doc.announcementText || ''),
        announcementTone:
          doc.announcementTone === 'warning' || doc.announcementTone === 'success'
            ? doc.announcementTone
            : 'info',
        maintenanceMode: Boolean(doc.maintenanceMode),
        pvpEnabled: doc.pvpEnabled !== false,
        apexCheckoutEnabled: doc.apexCheckoutEnabled !== false,
        aiCoachEnabled: doc.aiCoachEnabled !== false,
        updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
      }
    : DEFAULT_SETTINGS;
  return jsonResponse({ settings }, 200, { 'Cache-Control': 'public, max-age=15' });
}

export async function handleAdminOverview(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);

  const pingStart = Date.now();
  await ctx.db.command({ ping: 1 });
  const dbLatencyMs = Date.now() - pingStart;

  const since14d = new Date();
  since14d.setUTCHours(0, 0, 0, 0);
  since14d.setUTCDate(since14d.getUTCDate() - 13);

  const [
    totalUsers,
    suspendedUsers,
    totalRobots,
    publishedRobots,
    totalBattles,
    totalChallenges,
    apexOwners,
    xpAgg,
    paidOrdersAgg,
    allUsersForAnalytics,
    recentBattles14d,
    allRobotsForAnalytics,
    recentUsersRaw,
    recentBattlesRaw,
  ] = await Promise.all([
    ctx.db.collection('users').countDocuments(),
    ctx.db.collection('users').countDocuments({ isSuspended: true }),
    ctx.db.collection('robots').countDocuments(),
    ctx.db.collection('robots').countDocuments({ isPublished: true }),
    ctx.db.collection('battles').countDocuments(),
    ctx.db.collection('challengeresults').countDocuments(),
    ctx.db.collection('users').countDocuments({ 'entitlements.apexParts': true }),
    ctx.db
      .collection('users')
      .aggregate([{ $group: { _id: null, totalXp: { $sum: { $ifNull: ['$xp', 0] } } } }])
      .toArray(),
    ctx.db
      .collection('paymentorders')
      .aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: null, totalPaise: { $sum: { $ifNull: ['$amount', 0] } }, count: { $sum: 1 } } },
      ])
      .toArray(),
    ctx.db
      .collection('users')
      .find({}, { projection: { createdAt: 1, storyProgress: 1 } })
      .toArray(),
    ctx.db
      .collection('battles')
      .find({ createdAt: { $gte: since14d } }, { projection: { createdAt: 1 } })
      .toArray(),
    ctx.db
      .collection('robots')
      .find({}, { projection: { chassisType: 1, components: 1 } })
      .limit(500)
      .toArray(),
    ctx.db.collection('users').find({}).sort({ createdAt: -1 }).limit(6).toArray(),
    ctx.db.collection('battles').find({}).sort({ createdAt: -1 }).limit(8).toArray(),
  ]);

  // 14-day daily trend buckets
  const dayBuckets = new Map<string, { date: string; signups: number; battles: number }>();
  for (let i = 0; i < 14; i++) {
    const d = new Date(since14d);
    d.setUTCDate(since14d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    dayBuckets.set(key, { date: key, signups: 0, battles: 0 });
  }
  for (const u of allUsersForAnalytics) {
    if (!u.createdAt) continue;
    const key = new Date(u.createdAt).toISOString().slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (bucket) bucket.signups += 1;
  }
  for (const b of recentBattles14d) {
    if (!b.createdAt) continue;
    const key = new Date(b.createdAt).toISOString().slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (bucket) bucket.battles += 1;
  }

  // Story Mode funnel (levels 1..11)
  const storyFunnel = Array.from({ length: MAX_STORY_LEVEL }, (_, i) => ({
    level: i + 1,
    cleared: 0,
  }));
  for (const u of allUsersForAnalytics) {
    const completed = u.storyProgress?.completedLevels;
    if (Array.isArray(completed)) {
      for (const lvl of completed) {
        const idx = Number(lvl) - 1;
        if (idx >= 0 && idx < MAX_STORY_LEVEL) storyFunnel[idx].cleared += 1;
      }
    }
  }

  // Popular chassis & weapons
  const chassisMap = new Map<string, number>();
  const weaponMap = new Map<string, number>();
  for (const r of allRobotsForAnalytics) {
    const ch = String(r.chassisType || 'unknown');
    chassisMap.set(ch, (chassisMap.get(ch) || 0) + 1);
    if (Array.isArray(r.components)) {
      for (const c of r.components) {
        const cid = String(c?.componentId || '');
        if (cid.startsWith('weapon_')) {
          weaponMap.set(cid, (weaponMap.get(cid) || 0) + 1);
        }
      }
    }
  }
  const topChassis = Array.from(chassisMap.entries())
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const topWeapons = Array.from(weaponMap.entries())
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const totalRevenueInr = Math.round(Number(paidOrdersAgg[0]?.totalPaise || 0) / 100);
  const paidOrderCount = Number(paidOrdersAgg[0]?.count || 0);
  const apexConversionPct = totalUsers > 0 ? Math.round((apexOwners / totalUsers) * 1000) / 10 : 0;

  return jsonResponse({
    stats: {
      totalUsers,
      suspendedUsers,
      totalRobots,
      publishedRobots,
      totalBattles,
      totalChallenges,
      apexOwners,
      apexConversionPct,
      totalRevenueInr,
      paidOrderCount,
      totalXp: Number(xpAgg[0]?.totalXp || 0),
    },
    dailyTrend: Array.from(dayBuckets.values()),
    storyFunnel,
    topChassis,
    topWeapons,
    health: {
      database: 'ok',
      dbLatencyMs,
      aiProvider: ctx.env.GEMINI_API_KEY ? 'gemini' : 'engineering-engine',
      razorpayConfigured: Boolean(ctx.env.RAZORPAY_KEY_ID && ctx.env.RAZORPAY_KEY_SECRET),
    },
    recentUsers: recentUsersRaw.map((doc) => ({
      ...sanitizeUser(mapMongoUser(doc)),
      isSuspended: Boolean(doc.isSuspended),
    })),
    recentBattles: recentBattlesRaw.map((b: any) => ({
      id: String(b._id),
      playerUserId: b.playerUserId || b.userId || '',
      playerName: b.playerName || b.playerRobotName || 'Player',
      opponentName: b.opponentName || 'AI',
      mode: b.mode || 'arena',
      winner: b.winner || 'draw',
      playerScore: b.playerScore ?? 0,
      opponentScore: b.opponentScore ?? 0,
      xpEarned: b.xpEarned ?? 0,
      isMultiplayer: Boolean(b.isMultiplayer),
      createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : new Date().toISOString(),
    })),
  });
}

export async function handleAdminListUsers(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);

  const [usersRaw, robotCountsRaw] = await Promise.all([
    ctx.db.collection('users').find({}).sort({ createdAt: -1 }).toArray(),
    ctx.db
      .collection('robots')
      .aggregate([{ $group: { _id: '$ownerId', count: { $sum: 1 } } }])
      .toArray(),
  ]);

  const countMap = new Map<string, number>();
  for (const row of robotCountsRaw) {
    countMap.set(String(row._id), Number(row.count || 0));
  }

  const users = usersRaw.map((doc) => {
    const u = sanitizeUser(mapMongoUser(doc));
    return {
      ...u,
      robotCount: countMap.get(u.id) ?? 0,
      isAdmin: isAdminEmail(u.email),
      isSuspended: Boolean(doc.isSuspended),
    };
  });

  return jsonResponse({ users });
}

export async function handleAdminUpdateUser(ctx: ApiContext, targetId: string): Promise<Response> {
  const admin = await requireAdmin(ctx);

  const oid = toObjectId(targetId);
  if (!oid) throw new HttpError(400, 'Invalid user ID');

  const body = await readJsonBody(ctx.request);
  const existing = await ctx.db.collection('users').findOne({ _id: oid });
  if (!existing) throw new HttpError(404, 'User not found');

  const update: Record<string, any> = { updatedAt: new Date() };
  const changes: string[] = [];

  if (typeof body.xp === 'number' && Number.isFinite(body.xp) && body.xp >= 0) {
    const nextXp = Math.floor(body.xp);
    const lvlInfo = computeLevelFromXp(nextXp);
    update.xp = nextXp;
    update.level = lvlInfo.level;
    update.rank = lvlInfo.rank;
    changes.push(`XP ${existing.xp ?? 0} -> ${nextXp}`);
  }

  if (typeof body.elo === 'number' && Number.isFinite(body.elo) && body.elo >= 0) {
    const nextElo = Math.floor(body.elo);
    update.elo = nextElo;
    changes.push(`ELO ${existing.elo ?? 1000} -> ${nextElo}`);
  }

  if (typeof body.apexParts === 'boolean') {
    update['entitlements.apexParts'] = body.apexParts;
    update['entitlements.apexPartsPurchasedAt'] = body.apexParts ? new Date().toISOString() : null;
    changes.push(`Apex ${body.apexParts ? 'granted' : 'revoked'}`);
  }

  if (typeof body.isSuspended === 'boolean') {
    if (isAdminEmail(existing.email) && body.isSuspended) {
      throw new HttpError(400, 'Cannot suspend an admin account.');
    }
    update.isSuspended = body.isSuspended;
    changes.push(body.isSuspended ? 'Suspended' : 'Unsuspended');
  }

  if (body.resetStory === true) {
    update.storyProgress = { highestUnlockedLevel: 1, completedLevels: [], bestStars: {} };
    changes.push('Story progress reset');
  }

  if (typeof body.bio === 'string') {
    update.bio = body.bio.slice(0, 240);
    changes.push('Bio updated');
  }

  await ctx.db.collection('users').updateOne({ _id: oid }, { $set: update });
  const updated = await ctx.db.collection('users').findOne({ _id: oid });
  if (!updated) throw new HttpError(404, 'User not found after update');

  await writeAudit(
    ctx,
    admin.email,
    'user.update',
    'user',
    `@${existing.username}`,
    changes.join(', ') || 'Updated profile'
  );

  return jsonResponse({
    user: {
      ...sanitizeUser(mapMongoUser(updated)),
      isSuspended: Boolean(updated.isSuspended),
    },
  });
}

export async function handleAdminDeleteUser(ctx: ApiContext, targetId: string): Promise<Response> {
  const admin = await requireAdmin(ctx);
  if (targetId === admin.id) {
    throw new HttpError(400, 'Cannot delete your own admin account.');
  }

  const oid = toObjectId(targetId);
  if (!oid) throw new HttpError(400, 'Invalid user ID');

  const existing = await ctx.db.collection('users').findOne({ _id: oid });
  if (!existing) throw new HttpError(404, 'User not found');
  if (isAdminEmail(existing.email)) {
    throw new HttpError(400, 'Cannot delete an admin account.');
  }

  const [delRobots, delBattles, delChallenges] = await Promise.all([
    ctx.db.collection('robots').deleteMany({ ownerId: targetId }),
    ctx.db.collection('battles').deleteMany({
      $or: [{ playerUserId: targetId }, { userId: targetId }],
    }),
    ctx.db.collection('challengeresults').deleteMany({ userId: targetId }),
    ctx.db.collection('users').deleteOne({ _id: oid }),
  ]);

  await writeAudit(
    ctx,
    admin.email,
    'user.delete',
    'user',
    `@${existing.username}`,
    `Removed ${delRobots.deletedCount} robots, ${delBattles.deletedCount} battles`
  );

  return jsonResponse({
    deleted: true,
    removed: {
      robots: delRobots.deletedCount,
      battles: delBattles.deletedCount,
      challenges: delChallenges.deletedCount,
    },
  });
}

export async function handleAdminListRobots(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);

  const raw = await ctx.db.collection('robots').find({}).sort({ updatedAt: -1 }).limit(300).toArray();
  const robots = raw.map((doc) => ({
    ...mapMongoRobot(doc),
    isFeatured: Boolean(doc.isFeatured),
  }));
  return jsonResponse({ robots });
}

export async function handleAdminUpdateRobot(ctx: ApiContext, robotId: string): Promise<Response> {
  const admin = await requireAdmin(ctx);

  const oid = toObjectId(robotId);
  if (!oid) throw new HttpError(400, 'Invalid robot ID');

  const body = await readJsonBody(ctx.request);
  const update: Record<string, any> = { updatedAt: new Date() };
  const changes: string[] = [];
  if (typeof body.isPublished === 'boolean') {
    update.isPublished = body.isPublished;
    changes.push(body.isPublished ? 'Published' : 'Unpublished');
  }
  if (typeof body.isFeatured === 'boolean') {
    update.isFeatured = body.isFeatured;
    changes.push(body.isFeatured ? 'Staff Pick ON' : 'Staff Pick OFF');
  }

  const res = await ctx.db.collection('robots').findOneAndUpdate(
    { _id: oid },
    { $set: update },
    { returnDocument: 'after' }
  );
  if (!res) throw new HttpError(404, 'Robot not found');

  await writeAudit(
    ctx,
    admin.email,
    'robot.update',
    'robot',
    String(res.name || robotId),
    changes.join(', ')
  );

  return jsonResponse({ robot: { ...mapMongoRobot(res), isFeatured: Boolean(res.isFeatured) } });
}

export async function handleAdminDeleteRobot(ctx: ApiContext, robotId: string): Promise<Response> {
  const admin = await requireAdmin(ctx);

  const oid = toObjectId(robotId);
  if (!oid) throw new HttpError(400, 'Invalid robot ID');

  const existing = await ctx.db.collection('robots').findOne({ _id: oid });
  if (!existing) throw new HttpError(404, 'Robot not found');

  await ctx.db.collection('robots').deleteOne({ _id: oid });
  await writeAudit(ctx, admin.email, 'robot.delete', 'robot', String(existing.name || robotId), `Owner: @${existing.ownerUsername || 'unknown'}`);
  return jsonResponse({ deleted: true });
}

export async function handleAdminListBattles(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);

  const raw = await ctx.db.collection('battles').find({}).sort({ createdAt: -1 }).limit(120).toArray();
  const battles = raw.map((b: any) => ({
    id: String(b._id),
    playerUserId: b.playerUserId || b.userId || '',
    playerName: b.playerName || b.playerRobotName || 'Player',
    opponentName: b.opponentName || 'AI',
    mode: b.mode || 'arena',
    winner: b.winner || 'draw',
    playerScore: b.playerScore ?? 0,
    opponentScore: b.opponentScore ?? 0,
    xpEarned: b.xpEarned ?? 0,
    isMultiplayer: Boolean(b.isMultiplayer),
    createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : new Date().toISOString(),
  }));

  return jsonResponse({ battles });
}

export async function handleAdminListBilling(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);

  const ordersRaw = await ctx.db
    .collection('paymentorders')
    .find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const orders = ordersRaw.map((o: any) => ({
    id: String(o._id),
    userId: String(o.userId || ''),
    userEmail: o.userEmail || o.notes?.email || '',
    username: o.username || o.notes?.username || '',
    productType: o.productType || 'apex_parts',
    amountInr: Math.round(Number(o.amount || 0) / 100),
    currency: o.currency || 'INR',
    status: o.status || 'created',
    razorpayOrderId: o.razorpayOrderId || '',
    razorpayPaymentId: o.razorpayPaymentId || '',
    createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString(),
  }));

  const summary = orders.reduce(
    (acc, o) => {
      if (o.status === 'paid') {
        acc.paidCount += 1;
        acc.totalRevenueInr += o.amountInr;
      } else if (o.status === 'failed') {
        acc.failedCount += 1;
      } else {
        acc.pendingCount += 1;
      }
      return acc;
    },
    { paidCount: 0, pendingCount: 0, failedCount: 0, totalRevenueInr: 0 }
  );

  return jsonResponse({ orders, summary });
}

export async function handleAdminGrantOrder(ctx: ApiContext, orderId: string): Promise<Response> {
  const admin = await requireAdmin(ctx);
  const oid = toObjectId(orderId);
  if (!oid) throw new HttpError(400, 'Invalid order ID');

  const order = await ctx.db.collection('paymentorders').findOne({ _id: oid });
  if (!order) throw new HttpError(404, 'Order not found');

  await ctx.db
    .collection('paymentorders')
    .updateOne({ _id: oid }, { $set: { status: 'paid', updatedAt: new Date() } });

  if (order.userId) {
    const uoid = toObjectId(String(order.userId));
    if (uoid) {
      await ctx.db.collection('users').updateOne(
        { _id: uoid },
        {
          $set: {
            'entitlements.apexParts': true,
            'entitlements.apexPartsPurchasedAt': new Date().toISOString(),
            updatedAt: new Date(),
          },
        }
      );
    }
  }

  await writeAudit(
    ctx,
    admin.email,
    'billing.grant',
    'order',
    order.razorpayOrderId || orderId,
    `Manually granted Apex Parts to ${order.userEmail || order.userId}`
  );

  return jsonResponse({ granted: true });
}

export async function handleAdminGetSettings(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);
  return handleGetPlatformConfig(ctx);
}

export async function handleAdminUpdateSettings(ctx: ApiContext): Promise<Response> {
  const admin = await requireAdmin(ctx);
  const body = await readJsonBody(ctx.request);

  const next: PlatformSettingsDoc = {
    announcementText:
      typeof body.announcementText === 'string' ? body.announcementText.trim().slice(0, 220) : '',
    announcementTone:
      body.announcementTone === 'warning' || body.announcementTone === 'success'
        ? body.announcementTone
        : 'info',
    maintenanceMode: Boolean(body.maintenanceMode),
    pvpEnabled: body.pvpEnabled !== false,
    apexCheckoutEnabled: body.apexCheckoutEnabled !== false,
    aiCoachEnabled: body.aiCoachEnabled !== false,
    updatedAt: new Date().toISOString(),
  };

  await ctx.db
    .collection('platformsettings')
    .updateOne({ _id: 'global' as any }, { $set: next }, { upsert: true });

  await writeAudit(
    ctx,
    admin.email,
    'settings.update',
    'settings',
    'Global Platform Config',
    next.maintenanceMode ? 'Maintenance ON' : next.announcementText ? 'Announcement updated' : 'Flags updated'
  );

  return jsonResponse({ settings: next });
}

export async function handleAdminListAudit(ctx: ApiContext): Promise<Response> {
  await requireAdmin(ctx);
  const raw = await ctx.db
    .collection('admin_audit_logs')
    .find({})
    .sort({ createdAt: -1 })
    .limit(80)
    .toArray();

  const logs = raw.map((l: any) => ({
    id: String(l._id),
    actorEmail: l.actorEmail || '',
    action: l.action || '',
    targetType: l.targetType || 'user',
    targetLabel: l.targetLabel || '',
    details: l.details || '',
    createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : new Date().toISOString(),
  }));

  return jsonResponse({ logs });
}
