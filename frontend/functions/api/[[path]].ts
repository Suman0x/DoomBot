import { COMPONENT_CATALOG } from '@doombot/shared';
import { isLocalRequestUrl, resolveJwtSecret, verifyJwt } from '../_lib/crypto';
import {
  handleChangePassword,
  handleGetMe,
  handleGetPublicProfile,
  handleGoogleAuth,
  handleLogin,
  handleRegister,
  handleUpdateProfile,
} from '../_lib/handlers/auth';
import {
  handleAssistant,
  handleBattleAnalyze,
  handleDashboard,
  handleGetStory,
  handleLeaderboards,
  handleListBattles,
  handleListChallenges,
  handleListMyChallengeResults,
  handleStudioAnalyze,
  handleStudioNlToBlocks,
  handleSubmitBattle,
  handleSubmitChallenge,
  handleSubmitStory,
} from '../_lib/handlers/gameplay';
import {
  handleCloneRobot,
  handleCreateRobot,
  handleDeleteRobot,
  handleExploreRobots,
  handleGetRobot,
  handleListMyRobots,
  handleToggleLikeRobot,
  handleUpdateRobot,
} from '../_lib/handlers/robots';
import {
  handleBillingPlans,
  handleBillingStatus,
  handleCreateBillingOrder,
  handleRazorpayWebhook,
  handleVerifyBillingOrder,
} from '../_lib/handlers/billing';
import {
  handleAdminDeleteRobot,
  handleAdminDeleteUser,
  handleAdminGetSettings,
  handleAdminGrantOrder,
  handleAdminListAudit,
  handleAdminListBattles,
  handleAdminListBilling,
  handleAdminListRobots,
  handleAdminListUsers,
  handleAdminOverview,
  handleAdminUpdateRobot,
  handleAdminUpdateSettings,
  handleAdminUpdateUser,
  handleGetPlatformConfig,
} from '../_lib/handlers/admin';
import { handleApiError, HttpError, jsonResponse } from '../_lib/http';
import { withMongoDb } from '../_lib/mongo';
import type { ApiContext, PagesEnv } from '../_lib/types';

type RateCategory = 'auth' | 'ai' | 'mutation';

const RATE_LIMITS: Record<RateCategory, { max: number; windowMs: number }> = {
  auth: { max: 20, windowMs: 60_000 },
  ai: { max: 15, windowMs: 60_000 },
  mutation: { max: 60, windowMs: 60_000 },
};

const rateLimitWindows = new Map<string, number[]>();

function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function classifyRateLimit(method: string, path: string): RateCategory | null {
  if (
    method === 'POST' &&
    (path === '/auth/login' ||
      path === '/auth/register' ||
      path === '/auth/google' ||
      path === '/auth/change-password')
  ) {
    return 'auth';
  }
  if (
    method === 'POST' &&
    (path === '/assistant' ||
      path === '/studio/nl-to-blocks' ||
      path === '/studio/analyze' ||
      path === '/battle/analyze')
  ) {
    return 'ai';
  }
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    return 'mutation';
  }
  return null;
}

function checkRateLimit(category: RateCategory, key: string): { allowed: boolean; retryAfterSec: number } {
  const { max, windowMs } = RATE_LIMITS[category];
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateLimitWindows.size > 500) {
    for (const [entryKey, timestamps] of rateLimitWindows.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) rateLimitWindows.delete(entryKey);
      else rateLimitWindows.set(entryKey, active);
    }
  }

  const bucketKey = `${category}:${key}`;
  const recent = (rateLimitWindows.get(bucketKey) || []).filter((t) => t > cutoff);
  if (recent.length >= max) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitWindows.set(bucketKey, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateLimitWindows.set(bucketKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function buildCorsHeaders(request: Request, env: PagesEnv): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) return {};

  const configured = (env.CLIENT_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s !== '*');

  let isAllowed = configured.includes(origin);
  if (!isAllowed && isLocalRequestUrl(request.url)) {
    isAllowed = isLocalRequestUrl(origin);
  }
  if (!isAllowed) return {};

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function withCors(response: Response, corsHeaders: Record<string, string>): Response {
  const entries = Object.entries(corsHeaders);
  if (entries.length === 0) return response;
  const headers = new Headers(response.headers);
  for (const [k, v] of entries) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isProtectedRoute(method: string, path: string): boolean {
  if (method === 'GET' && path === '/auth/me') return true;
  if (method === 'PATCH' && path === '/auth/profile') return true;
  if (method === 'POST' && path === '/auth/change-password') return true;

  if (method === 'GET' && path === '/dashboard') return true;
  if (
    method === 'POST' &&
    (path === '/assistant' ||
      path === '/studio/nl-to-blocks' ||
      path === '/studio/analyze' ||
      path === '/battle/analyze')
  ) {
    return true;
  }

  if (method === 'GET' && path === '/robots') return true;
  if (method === 'POST' && path === '/robots') return true;
  if (method === 'POST' && /^\/robots\/[^/]+\/(like|clone)$/.test(path)) return true;
  if ((method === 'PUT' || method === 'DELETE') && /^\/robots\/[^/]+$/.test(path)) return true;

  if (method === 'GET' && path === '/challenges/results') return true;
  if (method === 'POST' && path === '/challenges/submit') return true;

  if (method === 'GET' && path === '/battles') return true;
  if (method === 'POST' && path === '/battles/submit') return true;

  if (method === 'GET' && path === '/story') return true;
  if (method === 'POST' && path === '/story/submit') return true;

  if (method === 'GET' && path === '/billing/status') return true;
  if (path.startsWith('/admin/')) return true;

  return false;
}

async function extractUserId(request: Request, env: PagesEnv): Promise<string | null> {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const secret = resolveJwtSecret(env.JWT_SECRET, request.url);
  const claims = await verifyJwt(token, secret);
  return claims?.userId || null;
}

function normalizePath(urlStr: string): string {
  const url = new URL(urlStr);
  const raw = url.pathname.replace(/^\/api/, '');
  return raw.startsWith('/') ? raw : `/${raw}`;
}

async function dispatchRoute(method: string, path: string, ctx: ApiContext): Promise<Response> {
  if (method === 'POST' && path === '/auth/register') return handleRegister(ctx);
  if (method === 'POST' && path === '/auth/login') return handleLogin(ctx);
  if (method === 'POST' && path === '/auth/google') return handleGoogleAuth(ctx);
  if (method === 'GET' && path === '/auth/me') return handleGetMe(ctx);
  if (method === 'PATCH' && path === '/auth/profile') return handleUpdateProfile(ctx);
  if (method === 'POST' && path === '/auth/change-password') return handleChangePassword(ctx);
  if (method === 'GET' && path.startsWith('/users/')) return handleGetPublicProfile(ctx, path.slice('/users/'.length));

  if (method === 'GET' && path === '/dashboard') return handleDashboard(ctx);
  if (method === 'POST' && path === '/assistant') return handleAssistant(ctx);
  if (method === 'POST' && path === '/studio/nl-to-blocks') return handleStudioNlToBlocks(ctx);
  if (method === 'POST' && path === '/studio/analyze') return handleStudioAnalyze(ctx);
  if (method === 'POST' && path === '/battle/analyze') return handleBattleAnalyze(ctx);

  if (method === 'GET' && path === '/robots') return handleListMyRobots(ctx);
  if (method === 'GET' && path === '/robots/explore') return handleExploreRobots(ctx);
  if (method === 'POST' && path === '/robots') return handleCreateRobot(ctx);

  const likeMatch = path.match(/^\/robots\/([^/]+)\/like$/);
  if (method === 'POST' && likeMatch) return handleToggleLikeRobot(ctx, likeMatch[1]);

  const cloneMatch = path.match(/^\/robots\/([^/]+)\/clone$/);
  if (method === 'POST' && cloneMatch) return handleCloneRobot(ctx, cloneMatch[1]);

  const robotMatch = path.match(/^\/robots\/([^/]+)$/);
  if (robotMatch) {
    if (method === 'GET') return handleGetRobot(ctx, robotMatch[1]);
    if (method === 'PUT') return handleUpdateRobot(ctx, robotMatch[1]);
    if (method === 'DELETE') return handleDeleteRobot(ctx, robotMatch[1]);
  }

  if (method === 'GET' && path === '/challenges') return handleListChallenges(ctx);
  if (method === 'GET' && path === '/challenges/results') return handleListMyChallengeResults(ctx);
  if (method === 'POST' && path === '/challenges/submit') return handleSubmitChallenge(ctx);

  if (method === 'GET' && path === '/battles') return handleListBattles(ctx);
  if (method === 'POST' && path === '/battles/submit') return handleSubmitBattle(ctx);

  if (method === 'GET' && path === '/story') return handleGetStory(ctx);
  if (method === 'POST' && path === '/story/submit') return handleSubmitStory(ctx);

  if (method === 'GET' && path === '/leaderboards') return handleLeaderboards(ctx);

  if (method === 'GET' && path === '/billing/plans') return handleBillingPlans(ctx);
  if (method === 'GET' && path === '/billing/status') return handleBillingStatus(ctx);
  if (method === 'POST' && path === '/billing/order') return handleCreateBillingOrder(ctx);
  if (method === 'POST' && path === '/billing/verify') return handleVerifyBillingOrder(ctx);
  if (method === 'POST' && path === '/billing/webhook') return handleRazorpayWebhook(ctx);

  if (method === 'GET' && path === '/platform-config') return handleGetPlatformConfig(ctx);

  // Admin routes (strictly enforced by requireAdmin -> sumanbera6719@gmail.com)
  if (method === 'GET' && path === '/admin/overview') return handleAdminOverview(ctx);
  if (method === 'GET' && path === '/admin/users') return handleAdminListUsers(ctx);
  const adminUserMatch = path.match(/^\/admin\/users\/([^/]+)$/);
  if (adminUserMatch) {
    if (method === 'PATCH') return handleAdminUpdateUser(ctx, adminUserMatch[1]);
    if (method === 'DELETE') return handleAdminDeleteUser(ctx, adminUserMatch[1]);
  }
  if (method === 'GET' && path === '/admin/robots') return handleAdminListRobots(ctx);
  const adminRobotMatch = path.match(/^\/admin\/robots\/([^/]+)$/);
  if (adminRobotMatch) {
    if (method === 'PATCH') return handleAdminUpdateRobot(ctx, adminRobotMatch[1]);
    if (method === 'DELETE') return handleAdminDeleteRobot(ctx, adminRobotMatch[1]);
  }
  if (method === 'GET' && path === '/admin/battles') return handleAdminListBattles(ctx);
  if (method === 'GET' && path === '/admin/billing') return handleAdminListBilling(ctx);
  const adminGrantMatch = path.match(/^\/admin\/billing\/([^/]+)\/grant$/);
  if (method === 'POST' && adminGrantMatch) return handleAdminGrantOrder(ctx, adminGrantMatch[1]);
  if (method === 'GET' && path === '/admin/settings') return handleAdminGetSettings(ctx);
  if (method === 'PATCH' && path === '/admin/settings') return handleAdminUpdateSettings(ctx);
  if (method === 'GET' && path === '/admin/audit') return handleAdminListAudit(ctx);

  throw new HttpError(404, `Route not found: ${method} ${path}`);
}

export async function onRequest(context: {
  request: Request;
  env: PagesEnv;
  params: Record<string, string | string[]>;
}): Promise<Response> {
  const { request, env, params } = context;
  const method = request.method.toUpperCase();
  const path = normalizePath(request.url);
  const corsHeaders = buildCorsHeaders(request, env);

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (method === 'GET' && path === '/components') {
    return withCors(
      jsonResponse({ components: COMPONENT_CATALOG }, 200, {
        'Cache-Control': 'public, max-age=3600',
      }),
      corsHeaders
    );
  }

  if (method === 'GET' && path === '/auth/providers') {
    const googleClientId = env.GOOGLE_CLIENT_ID?.trim() || '';
    return withCors(jsonResponse({ googleEnabled: Boolean(googleClientId), googleClientId }), corsHeaders);
  }

  try {
    const userId = await extractUserId(request, env);

    if (isProtectedRoute(method, path) && !userId) {
      throw new HttpError(401, 'Unauthorized');
    }

    const rateCategory = classifyRateLimit(method, path);
    if (rateCategory) {
      const rateKey = rateCategory === 'auth' ? getClientIp(request) : userId || getClientIp(request);
      const { allowed, retryAfterSec } = checkRateLimit(rateCategory, rateKey);
      if (!allowed) {
        return withCors(
          jsonResponse({ message: 'Too many requests. Please try again shortly.' }, 429, {
            'Retry-After': String(retryAfterSec),
          }),
          corsHeaders
        );
      }
    }

    const response = await withMongoDb(env, async (db) => {
      if (method === 'GET' && path === '/health') {
        await db.command({ ping: 1 });
        return jsonResponse({
          status: 'ok',
          service: 'doombot-pages-api',
          database: 'mongodb',
          aiProvider: env.GEMINI_API_KEY ? 'gemini' : 'engineering-engine',
        });
      }
      return dispatchRoute(method, path, { request, env, db, userId, params });
    });
    return withCors(response, corsHeaders);
  } catch (err) {
    return withCors(handleApiError(err), corsHeaders);
  }
}
