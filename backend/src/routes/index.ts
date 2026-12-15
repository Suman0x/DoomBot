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
import { getLeaderboards } from '../controllers/leaderboardController';
import { askAssistant, getDashboardSummary, synthesizeStudioBlocks } from '../controllers/dashboardController';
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
router.post('/auth/change-password', requireAuth, changePassword);
router.get('/users/:username', getPublicProfile);

// Dashboard & AI Assistant / Studio Synthesis
router.get('/dashboard', requireAuth, getDashboardSummary);
router.post('/assistant', requireAuth, askAssistant);
router.post('/studio/nl-to-blocks', requireAuth, synthesizeStudioBlocks);

// Components catalog
router.get('/components', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ components: COMPONENT_CATALOG });
});

// Robots
router.get('/robots', requireAuth, listMyRobots);
router.get('/robots/explore', optionalAuth, listExploreRobots);
router.get('/robots/:id', optionalAuth, getRobot);
router.post('/robots', requireAuth, createRobot);
router.put('/robots/:id', requireAuth, updateRobot);
router.delete('/robots/:id', requireAuth, deleteRobot);
router.post('/robots/:id/like', requireAuth, toggleLikeRobot);
router.post('/robots/:id/clone', requireAuth, cloneRobot);

// Challenges
router.get('/challenges', optionalAuth, listChallenges);
router.get('/challenges/results', requireAuth, listMyChallengeResults);
router.post('/challenges/submit', requireAuth, submitChallengeResult);

// Battles
router.get('/battles', requireAuth, listMyBattles);
router.post('/battles/submit', requireAuth, submitBattleResult);

// Leaderboards
router.get('/leaderboards', getLeaderboards);

export default router;
