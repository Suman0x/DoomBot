import { verifyJwt } from './crypto';
import type { Env } from './env';
import { BattleRoomDO } from './BattleRoomDO';
import { MatchmakerDO } from './MatchmakerDO';

export { BattleRoomDO, MatchmakerDO };

const DEFAULT_JWT_SECRET = 'doombot-dev-secret-change-in-production';

function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = (env.CLIENT_URL || '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowOrigin =
    !origin || allowed.includes('*') || allowed.includes(origin) ? origin || '*' : allowed[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

async function authenticateRequest(request: Request, env: Env): Promise<{ userId: string; username: string } | null> {
  const url = new URL(request.url);
  const queryToken = url.searchParams.get('token') || '';
  const authHeader = request.headers.get('Authorization') || '';
  const token = queryToken || authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  return verifyJwt(token, env.JWT_SECRET?.trim() || DEFAULT_JWT_SECRET);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const headers = corsHeaders(origin, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/health') {
      return Response.json(
        {
          status: 'ok',
          service: 'doombot-multiplayer-do',
          transport: 'durable-objects-websocket',
        },
        { headers }
      );
    }

    const claims = await authenticateRequest(request, env);
    if (!claims) {
      return Response.json({ message: 'Authentication required' }, { status: 401, headers });
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const roomId = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
      return Response.json({ roomId }, { status: 201, headers });
    }

    if (url.pathname === '/api/rooms' && request.method === 'GET') {
      const stub = env.MATCHMAKER.getByName('global');
      const rooms = await stub.getPublicRooms();
      return Response.json({ rooms }, { headers });
    }

    if (url.pathname === '/ws/matchmaking') {
      const stub = env.MATCHMAKER.getByName('global');
      const forwardHeaders = new Headers(request.headers);
      forwardHeaders.set('x-doombot-user-id', claims.userId);
      forwardHeaders.set('x-doombot-username', claims.username);
      return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
    }

    const roomMatch = url.pathname.match(/^\/ws\/room\/([A-Za-z0-9_-]{3,16})$/);
    if (roomMatch) {
      const roomId = roomMatch[1].toUpperCase();
      const role = url.searchParams.get('role') === 'spectator' ? 'spectator' : 'player';
      const stub = env.BATTLE_ROOM.getByName(roomId);
      const forwardHeaders = new Headers(request.headers);
      forwardHeaders.set('x-doombot-user-id', claims.userId);
      forwardHeaders.set('x-doombot-username', claims.username);
      forwardHeaders.set('x-doombot-role', role);
      return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
    }

    return Response.json({ message: 'Not found' }, { status: 404, headers });
  },
} satisfies ExportedHandler<Env>;
