import { io, Socket } from 'socket.io-client';
import type { MpPublicRoomListing } from '@doombot/shared';

export type MpConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export type MpEventHandler<T = any> = (data: T) => void;

export interface MpClient {
  transport: 'socketio' | 'cloudflare-do';
  emit: (event: string, data?: Record<string, unknown>) => void;
  on: <T = any>(event: string, handler: MpEventHandler<T>) => void;
  off: <T = any>(event: string, handler: MpEventHandler<T>) => void;
  fetchPublicRooms: () => Promise<MpPublicRoomListing[]>;
  disconnect: () => void;
}

function generateRoomId(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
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
  const listeners = new Map<string, Array<MpEventHandler<any>>>();
  let roomWs: WebSocket | null = null;
  let matchWs: WebSocket | null = null;
  let pingTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let reconnectAttempts = 0;
  let currentRoomId: string | null = null;
  let currentRole: 'player' | 'spectator' = 'player';
  let intentionalLeave = false;
  let closed = false;

  const dispatch = (event: string, data: any) => {
    const handlers = listeners.get(event);
    if (!handlers) return;
    for (const h of [...handlers]) h(data);
  };

  const stopPing = () => {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const stopReconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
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

  const scheduleReconnect = () => {
    if (closed || intentionalLeave || !currentRoomId || reconnectTimer !== null) return;
    if (reconnectAttempts >= 6) {
      options.onStatus('error', 'Lost connection to battle room.');
      return;
    }
    const delayMs = Math.min(4000, 350 * Math.pow(1.8, reconnectAttempts));
    reconnectAttempts += 1;
    options.onStatus('connecting', `Reconnecting (${reconnectAttempts})...`);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (closed || intentionalLeave || !currentRoomId) return;
      const ev = currentRole === 'spectator' ? 'room:spectate' : 'room:rejoin';
      openRoomSocket(currentRoomId, currentRole, { event: ev, data: { roomId: currentRoomId } });
    }, delayMs);
  };

  const wireSocket = (ws: WebSocket, kind: 'matchmaking' | 'room', onOpen?: () => void) => {
    ws.onopen = () => {
      if (kind === 'room') {
        reconnectAttempts = 0;
        stopReconnect();
      }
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
      if (!currentRoomId || reconnectAttempts >= 5) {
        options.onStatus('error', 'WebSocket connection to Cloudflare Durable Object failed.');
      }
    };
    ws.onclose = () => {
      stopPing();
      if (!closed && kind === 'room') {
        options.onStatus('disconnected');
        scheduleReconnect();
      }
    };
  };

  const openRoomSocket = (
    roomId: string,
    role: 'player' | 'spectator',
    onOpenSend?: { event: string; data: Record<string, unknown> }
  ) => {
    intentionalLeave = false;
    currentRoomId = roomId;
    currentRole = role;
    stopReconnect();
    if (roomWs) {
      const prev = roomWs;
      roomWs = null;
      prev.onclose = null;
      prev.close(1000, 'Switching room');
    }
    const url = `${wsOrigin}/ws/room/${encodeURIComponent(roomId)}?role=${role}`;
    options.onStatus('connecting');
    const ws = new WebSocket(url, ['doombot', `bearer.${options.token}`]);
    roomWs = ws;
    wireSocket(ws, 'room', () => {
      if (onOpenSend) {
        ws.send(JSON.stringify(onOpenSend));
      }
    });
  };

  options.onStatus('connecting');
  fetch(`${httpOrigin}/health`)
    .then((r) => {
      if (closed) return;
      if (!r.ok) {
        options.onStatus('error', `Multiplayer server returned HTTP ${r.status}`);
      } else if (roomWs && roomWs.readyState === WebSocket.OPEN) {
        options.onStatus('connected');
      } else if (matchWs && matchWs.readyState === WebSocket.OPEN) {
        options.onStatus('connected');
      } else if (!roomWs && !matchWs) {
        options.onStatus('disconnected', 'Multiplayer server reachable; join or create a room to connect.');
      }
    })
    .catch(() => {
      if (!closed) options.onStatus('error', 'Cannot reach Cloudflare multiplayer Worker.');
    });

  return {
    transport: 'cloudflare-do',
    on(event, handler) {
      const list = listeners.get(event) || [];
      list.push(handler as MpEventHandler<any>);
      listeners.set(event, list);
    },
    off(event, handler) {
      const list = listeners.get(event);
      if (!list) return;
      const next = list.filter((h) => h !== handler);
      if (next.length > 0) listeners.set(event, next);
      else listeners.delete(event);
    },
    emit(event, data = {}) {
      if (event === 'matchmaking:join') {
        if (matchWs) {
          matchWs.close(1000, 'Restarting search');
          matchWs = null;
        }
        const ws = new WebSocket(`${wsOrigin}/ws/matchmaking`, ['doombot', `bearer.${options.token}`]);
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
        const roomId = generateRoomId();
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
          intentionalLeave = true;
          currentRoomId = null;
          stopReconnect();
          roomWs.close(1000, 'Left room');
          roomWs = null;
        }
      } else if (event === 'room:leave') {
        intentionalLeave = true;
        currentRoomId = null;
        stopReconnect();
      }
    },
    async fetchPublicRooms() {
      try {
        const res = await fetch(`${httpOrigin}/api/rooms`, {
          headers: { Authorization: `Bearer ${options.token}` },
        });
        if (!res.ok) return [];
        const json = (await res.json()) as { rooms?: MpPublicRoomListing[] };
        return Array.isArray(json.rooms) ? json.rooms : [];
      } catch {
        return [];
      }
    },
    disconnect() {
      closed = true;
      intentionalLeave = true;
      currentRoomId = null;
      stopPing();
      stopReconnect();
      listeners.clear();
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
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 400,
  });

  let pingTimer: number | null = null;
  let hasConnectedOnce = false;
  let activeRoomId: string | null = null;
  let activeRole: 'player' | 'spectator' = 'player';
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

  socket.on('room:updated', (room: { roomId?: string }) => {
    if (room?.roomId) activeRoomId = String(room.roomId);
  });
  socket.on('connect', () => {
    options.onStatus('connected');
    startPing();
    if (hasConnectedOnce && activeRoomId) {
      socket.emit(activeRole === 'spectator' ? 'room:spectate' : 'room:rejoin', { roomId: activeRoomId });
    }
    hasConnectedOnce = true;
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
      if (event === 'room:leave') {
        activeRoomId = null;
        activeRole = 'player';
      } else if (event === 'room:join' && data?.roomId) {
        activeRoomId = String(data.roomId);
        activeRole = 'player';
      } else if (event === 'room:spectate' && data?.roomId) {
        activeRoomId = String(data.roomId);
        activeRole = 'spectator';
      }
      socket.emit(event, data);
    },
    on(event, handler) {
      socket.on(event, handler as (...args: any[]) => void);
    },
    off(event, handler) {
      socket.off(event, handler as (...args: any[]) => void);
    },
    async fetchPublicRooms() {
      if (!socket.connected) return [];
      return new Promise((resolve) => {
        const timer = window.setTimeout(() => {
          socket.off('rooms:listed', onListed);
          resolve([]);
        }, 2500);
        const onListed = (list: MpPublicRoomListing[]) => {
          window.clearTimeout(timer);
          socket.off('rooms:listed', onListed);
          resolve(Array.isArray(list) ? list : []);
        };
        socket.on('rooms:listed', onListed);
        socket.emit('rooms:list');
      });
    },
    disconnect() {
      if (pingTimer !== null) window.clearInterval(pingTimer);
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}
