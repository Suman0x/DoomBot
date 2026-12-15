import { COMPONENT_CATALOG } from '@doombot/shared';
import { verifyJwt } from '../_lib/crypto';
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
  handleDashboard,
  handleLeaderboards,
  handleListBattles,
  handleListChallenges,
  handleListMyChallengeResults,
  handleStudioNlToBlocks,
  handleSubmitBattle,
  handleSubmitChallenge,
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
import { handleApiError, HttpError, jsonResponse } from '../_lib/http';
import { withMongoDb } from '../_lib/mongo';
import type { ApiContext, PagesEnv } from '../_lib/types';

const DEFAULT_JWT_SECRET = 'doombot-dev-secret-change-in-production';

async function extractUserId(request: Request, env: PagesEnv): Promise<string | null> {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const claims = await verifyJwt(token, env.JWT_SECRET?.trim() || DEFAULT_JWT_SECRET);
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

  if (method === 'GET' && path === '/leaderboards') return handleLeaderboards(ctx);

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

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  if (method === 'GET' && path === '/components') {
    return jsonResponse({ components: COMPONENT_CATALOG }, 200, {
      'Cache-Control': 'public, max-age=3600',
    });
  }

  if (method === 'GET' && path === '/auth/providers') {
    const googleClientId = env.GOOGLE_CLIENT_ID?.trim() || '';
    return jsonResponse({ googleEnabled: Boolean(googleClientId), googleClientId });
  }

  try {
    const userId = await extractUserId(request, env);
    return await withMongoDb(env, async (db) => {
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
  } catch (err) {
    return handleApiError(err);
  }
}
