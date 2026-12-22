import { isLocalRequestUrl, resolveJwtSecret, verifyJwt } from './crypto';
import type { Env } from './env';
import { BattleRoomDO } from './BattleRoomDO';
import { MatchmakerDO } from './MatchmakerDO';

export { BattleRoomDO, MatchmakerDO };

function logError(scope: string, err: unknown, extra?: Record<string, unknown>): void {
  console.error(
    JSON.stringify({
      level: 'error',
      scope,
      timestamp: new Date().toISOString(),
      name: err instanceof Error ? err.name : undefined,
      message: err instanceof Error ? err.message : String(err),
      ...extra,
    })
  );
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) return {};

  const configured = (env.CLIENT_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s !== '*');

  let allowed = configured.includes(origin);
  if (!allowed) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase();
      if (originHost.endsWith('.doombot.pages.dev') && origin.startsWith('https://')) {
        allowed = true;
      }
    } catch {
      // ignore invalid origin header
    }
  }
  if (!allowed && isLocalRequestUrl(request.url)) {
    allowed = isLocalRequestUrl(origin);
  }
  if (!allowed) return {};

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

async function authenticateRequest(
  request: Request,
  env: Env
): Promise<{ claims: { userId: string; username: string } | null; configError?: boolean }> {
  let secret: string;
  try {
    secret = resolveJwtSecret(env.JWT_SECRET, request.url);
  } catch (err) {
    logError('multiplayer-auth-config', err);
    return { claims: null, configError: true };
  }

  const url = new URL(request.url);
  const protoHeader = request.headers.get('Sec-WebSocket-Protocol') || '';
  const protoParts = protoHeader.split(',').map((p) => p.trim()).filter(Boolean);
  const protoTokenPart = protoParts.find((p) => p.startsWith('bearer.'));
  const protoToken = protoTokenPart ? protoTokenPart.slice('bearer.'.length) : '';
  const queryToken = url.searchParams.get('token') || '';
  const authHeader = request.headers.get('Authorization') || '';
  const token = protoToken || authHeader.replace(/^Bearer\s+/i, '').trim() || queryToken;
  if (!token) return { claims: null };
  const claims = await verifyJwt(token, secret);
  return { claims };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = corsHeaders(request, env);
    try {
      const url = new URL(request.url);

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

      const auth = await authenticateRequest(request, env);
      if (auth.configError) {
        return Response.json({ message: 'Server authentication misconfigured' }, { status: 500, headers });
      }
      if (!auth.claims) {
        return Response.json({ message: 'Authentication required' }, { status: 401, headers });
      }
      const { claims } = auth;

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
        forwardHeaders.set('x-doombot-room-id', roomId);
        return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
      }

      return Response.json({ message: 'Not found' }, { status: 404, headers });
    } catch (err) {
      logError('multiplayer-fetch', err, { url: request.url, method: request.method });
      return Response.json({ message: 'Internal server error' }, { status: 500, headers });
    }
  },
} satisfies ExportedHandler<Env>;
