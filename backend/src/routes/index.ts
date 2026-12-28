import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { changePassword, getAuthProviders, getMe, getPublicProfile, googleAuth, login, register, updateProfile } from '../controllers/authController';
import {
  cloneRobot,
  createRobot,
  deleteRobot,
  getRobot,
  listExploreRobots,
  listMyRobots,
  toggleLikeRobot,
  updateRobot,
} from '../controllers/robotController';
import { listChallenges, listMyChallengeResults, submitChallengeResult } from '../controllers/challengeController';
import { listMyBattles, submitBattleResult } from '../controllers/battleController';
import { getStoryProgress, submitStoryResult } from '../controllers/storyController';
import { getLeaderboards } from '../controllers/leaderboardController';
import {
  analyzeBattleMatch,
  analyzeStudioCode,
  askAssistant,
  getDashboardSummary,
  synthesizeStudioBlocks,
} from '../controllers/dashboardController';
import {
  createBillingOrder,
  getBillingPlans,
  getBillingStatus,
  handleRazorpayWebhook,
  verifyBillingOrder,
} from '../controllers/billingController';
import {
  deleteAdminRobot,
  deleteAdminUser,
  getAdminOverview,
  listAdminBattles,
  listAdminRobots,
  listAdminUsers,
  updateAdminRobot,
  updateAdminUser,
} from '../controllers/adminController';
import { optionalAuth, requireAuth } from '../middleware/authMiddleware';
import { COMPONENT_CATALOG } from '@doombot/shared';
import { getMongoStatus } from '../config/db';
import { env } from '../config/env';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
});

// Health
router.get('/health', (_req, res) =>
  res.json({
    status: 'ok',
    service: 'doombot-api',
    database: getMongoStatus() ? 'mongodb' : 'local-json',
    aiProvider: env.GEMINI_API_KEY ? 'gemini' : env.OPENAI_API_KEY ? 'openai' : 'engineering-engine',
  })
);

// Auth & Profiles
router.get('/auth/providers', getAuthProviders);
router.post('/auth/register', authLimiter, register);
router.post('/auth/login', authLimiter, login);
router.post('/auth/google', authLimiter, googleAuth);
router.get('/auth/me', requireAuth, getMe);
router.patch('/auth/profile', requireAuth, updateProfile);
router.post('/auth/change-password', changePasswordLimiter, requireAuth, changePassword);
router.get('/users/:username', getPublicProfile);

// Dashboard & AI Assistant / Studio Synthesis / Combat Coach
router.get('/dashboard', requireAuth, getDashboardSummary);
router.post('/assistant', aiLimiter, requireAuth, askAssistant);
router.post('/studio/nl-to-blocks', aiLimiter, requireAuth, synthesizeStudioBlocks);
router.post('/studio/analyze', aiLimiter, requireAuth, analyzeStudioCode);
router.post('/battle/analyze', aiLimiter, requireAuth, analyzeBattleMatch);

// Components catalog
router.get('/components', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ components: COMPONENT_CATALOG });
});

// Robots
router.get('/robots', requireAuth, listMyRobots);
router.get('/robots/explore', optionalAuth, listExploreRobots);
router.get('/robots/:id', optionalAuth, getRobot);
router.post('/robots', writeLimiter, requireAuth, createRobot);
router.put('/robots/:id', writeLimiter, requireAuth, updateRobot);
router.delete('/robots/:id', requireAuth, deleteRobot);
router.post('/robots/:id/like', requireAuth, toggleLikeRobot);
router.post('/robots/:id/clone', requireAuth, cloneRobot);

// Challenges
router.get('/challenges', optionalAuth, listChallenges);
router.get('/challenges/results', requireAuth, listMyChallengeResults);
router.post('/challenges/submit', writeLimiter, requireAuth, submitChallengeResult);

// Story Mode (Levels 1-11)
router.get('/story', requireAuth, getStoryProgress);
router.post('/story/submit', writeLimiter, requireAuth, submitStoryResult);

// Battles
router.get('/battles', requireAuth, listMyBattles);
router.post('/battles/submit', writeLimiter, requireAuth, submitBattleResult);

// Leaderboards
router.get('/leaderboards', getLeaderboards);

// Billing & Razorpay Payments
const billingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/billing/plans', getBillingPlans);
router.get('/billing/status', requireAuth, getBillingStatus);
router.post('/billing/order', billingLimiter, optionalAuth, createBillingOrder);
router.post('/billing/verify', billingLimiter, optionalAuth, verifyBillingOrder);
router.post('/billing/webhook', handleRazorpayWebhook);

// Admin Command Center (strictly restricted to sumanbera6719@gmail.com)
router.get('/admin/overview', requireAuth, getAdminOverview);
router.get('/admin/users', requireAuth, listAdminUsers);
router.patch('/admin/users/:id', requireAuth, updateAdminUser);
router.delete('/admin/users/:id', requireAuth, deleteAdminUser);
router.get('/admin/robots', requireAuth, listAdminRobots);
router.patch('/admin/robots/:id', requireAuth, updateAdminRobot);
router.delete('/admin/robots/:id', requireAuth, deleteAdminRobot);
router.get('/admin/battles', requireAuth, listAdminBattles);

export default router;
