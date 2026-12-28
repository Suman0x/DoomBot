import { Response } from 'express';
import { computeLevelFromXp, isAdminEmail } from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { getMongoStatus } from '../config/db';
import { UserModel } from '../models/User';
import { RobotModel } from '../models/Robot';
import { BattleModel, ChallengeResultModel } from '../models/DomainModels';

async function verifyAdmin(req: AuthRequest, res: Response): Promise<any | null> {
  const userId = req.userId;
  if (!userId) {
    res.status(401).json({ message: 'Unauthorized' });
    return null;
  }
  if (!getMongoStatus()) {
    res.status(503).json({ message: 'Admin dashboard requires MongoDB connection.' });
    return null;
  }
  const user = await UserModel.findById(userId).lean();
  if (!user || !isAdminEmail(user.email)) {
    res.status(403).json({ message: 'Admin access required.' });
    return null;
  }
  return user;
}

function serializeUserDoc(doc: any) {
  return {
    id: String(doc._id),
    username: doc.username,
    email: doc.email,
    avatarColor: doc.avatarColor || '#648CFF',
    avatarIcon: doc.avatarIcon || 'initials',
    bio: doc.bio || '',
    xp: doc.xp ?? 0,
    level: doc.level ?? 1,
    rank: doc.rank || 'Rookie Engineer',
    elo: doc.elo ?? 1000,
    entitlements: doc.entitlements || {},
    stats: doc.stats || {
      totalRobots: 0,
      challengesCompleted: 0,
      battleVictories: 0,
      simulationMinutes: 0,
      bestEfficiency: 0,
    },
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

export async function getAdminOverview(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;

  const [
    totalUsers,
    totalRobots,
    publishedRobots,
    totalBattles,
    totalChallenges,
    apexOwners,
    xpAgg,
    recentUsersRaw,
    recentBattlesRaw,
  ] = await Promise.all([
    UserModel.countDocuments(),
    RobotModel.countDocuments(),
    RobotModel.countDocuments({ isPublished: true }),
    BattleModel.countDocuments(),
    ChallengeResultModel.countDocuments(),
    UserModel.countDocuments({ 'entitlements.apexParts': true }),
    UserModel.aggregate([{ $group: { _id: null, totalXp: { $sum: { $ifNull: ['$xp', 0] } } } }]),
    UserModel.find({}).sort({ createdAt: -1 }).limit(6).lean(),
    BattleModel.find({}).sort({ createdAt: -1 }).limit(8).lean(),
  ]);

  res.json({
    stats: {
      totalUsers,
      totalRobots,
      publishedRobots,
      totalBattles,
      totalChallenges,
      apexOwners,
      totalXp: Number(xpAgg[0]?.totalXp || 0),
    },
    recentUsers: recentUsersRaw.map(serializeUserDoc),
    recentBattles: recentBattlesRaw.map((b: any) => ({
      id: String(b._id),
      playerUserId: b.playerUserId || '',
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

export async function listAdminUsers(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;

  const [usersRaw, countsRaw] = await Promise.all([
    UserModel.find({}).sort({ createdAt: -1 }).lean(),
    RobotModel.aggregate([{ $group: { _id: '$ownerId', count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map<string, number>();
  for (const row of countsRaw) countMap.set(String(row._id), Number(row.count || 0));

  const users = usersRaw.map((doc: any) => {
    const u = serializeUserDoc(doc);
    return { ...u, robotCount: countMap.get(u.id) ?? 0, isAdmin: isAdminEmail(u.email) };
  });

  res.json({ users });
}

export async function updateAdminUser(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;

  const targetId = req.params.id;
  const update: Record<string, any> = {};

  if (typeof req.body?.xp === 'number' && Number.isFinite(req.body.xp) && req.body.xp >= 0) {
    const nextXp = Math.floor(req.body.xp);
    const lvlInfo = computeLevelFromXp(nextXp);
    update.xp = nextXp;
    update.level = lvlInfo.level;
    update.rank = lvlInfo.rank;
  }
  if (typeof req.body?.elo === 'number' && Number.isFinite(req.body.elo) && req.body.elo >= 0) {
    update.elo = Math.floor(req.body.elo);
  }
  if (typeof req.body?.apexParts === 'boolean') {
    update['entitlements.apexParts'] = req.body.apexParts;
    update['entitlements.apexPartsPurchasedAt'] = req.body.apexParts ? new Date().toISOString() : null;
  }
  if (typeof req.body?.bio === 'string') {
    update.bio = req.body.bio.slice(0, 240);
  }

  const updated = await UserModel.findByIdAndUpdate(targetId, { $set: update }, { new: true }).lean();
  if (!updated) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  res.json({ user: serializeUserDoc(updated) });
}

export async function deleteAdminUser(req: AuthRequest, res: Response) {
  const admin = await verifyAdmin(req, res);
  if (!admin) return;

  const targetId = req.params.id;
  if (String(admin._id) === targetId) {
    res.status(400).json({ message: 'Cannot delete your own admin account.' });
    return;
  }

  const target = await UserModel.findById(targetId).lean();
  if (!target) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  if (isAdminEmail(target.email)) {
    res.status(400).json({ message: 'Cannot delete an admin account.' });
    return;
  }

  const [delRobots, delBattles, delChallenges] = await Promise.all([
    RobotModel.deleteMany({ ownerId: targetId }),
    BattleModel.deleteMany({ playerUserId: targetId }),
    ChallengeResultModel.deleteMany({ userId: targetId }),
    UserModel.deleteOne({ _id: targetId }),
  ]);

  res.json({
    deleted: true,
    removed: {
      robots: delRobots.deletedCount,
      battles: delBattles.deletedCount,
      challenges: delChallenges.deletedCount,
    },
  });
}

export async function listAdminRobots(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;
  const robots = await RobotModel.find({}).sort({ updatedAt: -1 }).limit(200).lean();
  res.json({
    robots: robots.map((r: any) => ({ ...r, id: String(r._id) })),
  });
}

export async function updateAdminRobot(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;
  const update: Record<string, any> = {};
  if (typeof req.body?.isPublished === 'boolean') update.isPublished = req.body.isPublished;
  const updated = await RobotModel.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }).lean();
  if (!updated) {
    res.status(404).json({ message: 'Robot not found' });
    return;
  }
  res.json({ robot: { ...updated, id: String((updated as any)._id) } });
}

export async function deleteAdminRobot(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;
  const deleted = await RobotModel.deleteOne({ _id: req.params.id });
  if (deleted.deletedCount === 0) {
    res.status(404).json({ message: 'Robot not found' });
    return;
  }
  res.json({ deleted: true });
}

export async function listAdminBattles(req: AuthRequest, res: Response) {
  if (!(await verifyAdmin(req, res))) return;
  const raw = await BattleModel.find({}).sort({ createdAt: -1 }).limit(60).lean();
  res.json({
    battles: raw.map((b: any) => ({
      id: String(b._id),
      playerUserId: b.playerUserId || '',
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
