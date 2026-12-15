import { io, Socket } from 'socket.io-client';

export type MpConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface MpClient {
  transport: 'socketio' | 'cloudflare-do';
  emit: (event: string, data?: Record<string, unknown>) => void;
  on: (event: string, handler: (data: any) => void) => void;
  disconnect: () => void;
}

interface CreateClientOptions {
  token: string;
  onStatus: (status: MpConnectionStatus, detail?: string) => void;
  onLatency?: (rttMs: number) => void;
}

function toWsOrigin(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (clean.startsWith('https://')) return clean.replace(/^https:\/\//, 'wss://');
  if (clean.startsWith('http://')) return clean.replace(/^http:\/\//, 'ws://');
  return clean;
}

function toHttpOrigin(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (clean.startsWith('wss://')) return clean.replace(/^wss:\/\//, 'https://');
  if (clean.startsWith('ws://')) return clean.replace(/^ws:\/\//, 'http://');
  return clean;
}

function createDoWebSocketClient(baseOrigin: string, options: CreateClientOptions): MpClient {
  const wsOrigin = toWsOrigin(baseOrigin);
  const httpOrigin = toHttpOrigin(baseOrigin);
  const listeners = new Map<string, Array<(data: any) => void>>();
  let roomWs: WebSocket | null = null;
  let matchWs: WebSocket | null = null;
  let pingTimer: number | null = null;
  let closed = false;

  const dispatch = (event: string, data: any) => {
    const handlers = listeners.get(event) || [];
    for (const h of handlers) h(data);
  };

  const stopPing = () => {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const startPing = (ws: WebSocket) => {
    stopPing();
    pingTimer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ event: 'ping:probe', data: { clientTs: Date.now() } }));
      }
    }, 4000);
  };

  const wireSocket = (ws: WebSocket, kind: 'matchmaking' | 'room', onOpen?: () => void) => {
    ws.onopen = () => {
      options.onStatus('connected');
      startPing(ws);
      onOpen?.();
    };
    ws.onmessage = (msgEvent) => {
      try {
        const parsed = JSON.parse(String(msgEvent.data)) as { event: string; data: any };
        if (parsed.event === 'ping:pong' && typeof parsed.data?.clientTs === 'number') {
          options.onLatency?.(Math.max(1, Date.now() - parsed.data.clientTs));
          return;
        }
        if (parsed.event === 'matchmaking:paired' && parsed.data?.roomId) {
          matchWs?.close(1000, 'Paired');
          matchWs = null;
          openRoomSocket(String(parsed.data.roomId), 'player');
          return;
        }
        dispatch(parsed.event, parsed.data);
      } catch {
        // ignore malformed frames
      }
    };
    ws.onerror = () => {
      options.onStatus('error', 'WebSocket connection to Cloudflare Durable Object failed.');
    };
    ws.onclose = () => {
      stopPing();
      if (!closed && kind === 'room') {
        options.onStatus('disconnected');
      }
    };
  };

  const openRoomSocket = (roomId: string, role: 'player' | 'spectator', onOpenSend?: { event: string; data: Record<string, unknown> }) => {
    if (roomWs) {
      roomWs.close(1000, 'Switching room');
      roomWs = null;
    }
    const url = `${wsOrigin}/ws/room/${encodeURIComponent(roomId)}?token=${encodeURIComponent(options.token)}&role=${role}`;
    options.onStatus('connecting');
    const ws = new WebSocket(url);
    roomWs = ws;
    wireSocket(ws, 'room', () => {
      if (onOpenSend) {
        ws.send(JSON.stringify(onOpenSend));
      }
    });
  };

  // Probe Worker health on mount so lobby shows live connectivity immediately
  options.onStatus('connecting');
  fetch(`${httpOrigin}/health`)
    .then((r) => {
      if (!closed) {
        if (r.ok) options.onStatus('connected');
        else options.onStatus('error', `Multiplayer server returned HTTP ${r.status}`);
      }
    })
    .catch(() => {
      if (!closed) options.onStatus('error', 'Cannot reach Cloudflare multiplayer Worker.');
    });

  return {
    transport: 'cloudflare-do',
    on(event, handler) {
      const list = listeners.get(event) || [];
      list.push(handler);
      listeners.set(event, list);
    },
    emit(event, data = {}) {
      if (event === 'matchmaking:join') {
        if (matchWs) {
          matchWs.close(1000, 'Restarting search');
          matchWs = null;
        }
        const ws = new WebSocket(`${wsOrigin}/ws/matchmaking?token=${encodeURIComponent(options.token)}`);
        matchWs = ws;
        wireSocket(ws, 'matchmaking', () => {
          ws.send(JSON.stringify({ event: 'matchmaking:join', data }));
        });
        return;
      }
      if (event === 'matchmaking:leave') {
        if (matchWs && matchWs.readyState === WebSocket.OPEN) {
          matchWs.send(JSON.stringify({ event: 'matchmaking:leave', data: {} }));
        }
        matchWs?.close(1000, 'Cancelled');
        matchWs = null;
        dispatch('matchmaking:cancelled', {});
        return;
      }
      if (event === 'room:create') {
        const roomId = Math.random().toString(16).slice(2, 8).toUpperCase();
        openRoomSocket(roomId, 'player', { event: 'room:create', data: { ...data, roomId } });
        return;
      }
      if (event === 'room:join' && data.roomId) {
        openRoomSocket(String(data.roomId).trim().toUpperCase(), 'player', { event: 'room:join', data });
        return;
      }
      if (event === 'room:rejoin' && data.roomId) {
        openRoomSocket(String(data.roomId).trim().toUpperCase(), 'player', { event: 'room:rejoin', data });
        return;
      }
      if (event === 'room:spectate' && data.roomId) {
        openRoomSocket(String(data.roomId).trim().toUpperCase(), 'spectator', { event: 'room:spectate', data });
        return;
      }
      if (roomWs && roomWs.readyState === WebSocket.OPEN) {
        roomWs.send(JSON.stringify({ event, data }));
        if (event === 'room:leave') {
          roomWs.close(1000, 'Left room');
          roomWs = null;
        }
      }
    },
    disconnect() {
      closed = true;
      stopPing();
      roomWs?.close(1000, 'Unmount');
      matchWs?.close(1000, 'Unmount');
      roomWs = null;
      matchWs = null;
    },
  };
}

export function createMultiplayerClient(options: CreateClientOptions): MpClient | null {
  const mpWsEnv = import.meta.env.VITE_MP_WS_URL?.trim().replace(/\/+$/, '');
  const socketEnv = (import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (mpWsEnv) {
    return createDoWebSocketClient(mpWsEnv, options);
  }

  if (socketEnv.startsWith('ws://') || socketEnv.startsWith('wss://')) {
    return createDoWebSocketClient(socketEnv, options);
  }

  if (!socketEnv && !isLocalHost) {
    options.onStatus(
      'error',
      'Multiplayer server is not configured (set VITE_MP_WS_URL or VITE_SOCKET_URL).'
    );
    return null;
  }

  options.onStatus('connecting');
  const socket: Socket = io(socketEnv || undefined, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    auth: { token: options.token },
  });

  let pingTimer: number | null = null;
  const startPing = () => {
    if (pingTimer !== null) window.clearInterval(pingTimer);
    pingTimer = window.setInterval(() => {
      if (socket.connected) {
        const sent = Date.now();
        socket.emit('ping:probe', {}, () => {
          options.onLatency?.(Math.max(1, Date.now() - sent));
        });
      }
    }, 4000);
  };

  socket.on('connect', () => {
    options.onStatus('connected');
    startPing();
  });
  socket.on('disconnect', () => {
    if (pingTimer !== null) window.clearInterval(pingTimer);
    options.onStatus('disconnected');
  });
  socket.on('connect_error', (err) => {
    options.onStatus('error', err?.message || 'Unable to connect to multiplayer server.');
  });

  return {
    transport: 'socketio',
    emit(event, data) {
      socket.emit(event, data);
    },
    on(event, handler) {
      socket.on(event, handler);
    },
    disconnect() {
      if (pingTimer !== null) window.clearInterval(pingTimer);
      socket.disconnect();
    },
  };
}
