import { create } from 'zustand';
import {
  APPEARANCE_PRESETS,
  calculateRobotStats,
  CompiledRobotProgram,
  PlacedComponent,
  RobotAppearance,
  RobotDesign,
} from '@doombot/shared';
import { api } from '../services/api';

interface HistorySnapshot {
  chassisType: string;
  components: PlacedComponent[];
  appearance: RobotAppearance;
  name: string;
  description: string;
  isPublished: boolean;
  program: RobotDesign['program'];
}

interface RobotState {
  robots: RobotDesign[];
  activeRobot: RobotDesign | null;
  loading: boolean;
  creating: boolean;
  saving: boolean;
  fetchError: string | null;
  lastFetchFailed: boolean;
  dirtyIds: string[];
  revision: number;
  historyPast: HistorySnapshot[];
  historyFuture: HistorySnapshot[];

  fetchMyRobots: () => Promise<RobotDesign[]>;
  selectRobot: (robot: RobotDesign | null) => void;
  selectRobotById: (id: string) => Promise<RobotDesign | null>;
  createNewDraft: (name?: string) => Promise<RobotDesign>;
  saveActiveRobot: () => Promise<RobotDesign | null>;
  deleteRobot: (id: string) => Promise<void>;

  // Workshop mutations with undo/redo
  updateDraftMeta: (patch: { name?: string; description?: string; isPublished?: boolean }) => void;
  setChassisType: (chassisType: string) => void;
  addComponent: (comp: PlacedComponent) => void;
  updateComponent: (instanceId: string, patch: Partial<PlacedComponent>) => void;
  removeComponent: (instanceId: string) => void;
  updateAppearance: (patch: Partial<RobotAppearance>) => void;
  applyProgram: (workspaceJson: Record<string, unknown>, compiled: CompiledRobotProgram) => void;
  undo: () => void;
  redo: () => void;
}

function snapshotRobot(robot: RobotDesign): HistorySnapshot {
  return {
    chassisType: robot.chassisType,
    components: robot.components.map((c) => ({ ...c })),
    appearance: { ...robot.appearance },
    name: robot.name,
    description: robot.description,
    isPublished: robot.isPublished,
    program: robot.program,
  };
}

function pushSnapshot(robot: RobotDesign, past: HistorySnapshot[]): HistorySnapshot[] {
  return [...past.slice(-24), snapshotRobot(robot)];
}

let inFlightCreateDraft: Promise<RobotDesign> | null = null;

function applyRobotEdit(
  s: RobotState,
  updated: RobotDesign,
  historyPast: HistorySnapshot[],
  historyFuture: HistorySnapshot[]
): Partial<RobotState> {
  const exists = s.robots.some((r) => r.id === updated.id);
  const robots = exists
    ? s.robots.map((r) => (r.id === updated.id ? updated : r))
    : [updated, ...s.robots];
  const dirtyIds = s.dirtyIds.includes(updated.id) ? s.dirtyIds : [...s.dirtyIds, updated.id];
  return {
    activeRobot: updated,
    robots,
    dirtyIds,
    revision: s.revision + 1,
    historyPast,
    historyFuture,
  };
}

export const useRobotStore = create<RobotState>((set, get) => ({
  robots: [],
  activeRobot: null,
  loading: false,
  creating: false,
  saving: false,
  fetchError: null,
  lastFetchFailed: false,
  dirtyIds: [],
  revision: 0,
  historyPast: [],
  historyFuture: [],

  fetchMyRobots: async () => {
    set({ loading: true, fetchError: null, lastFetchFailed: false });
    try {
      const { data } = await api.get('/robots');
      const fetched: RobotDesign[] = data.robots || [];
      set((s) => {
        // Preserve any unsaved local Workshop/Studio edits instead of clobbering them with stale server copies
        const dirtySet = new Set(s.dirtyIds);
        const merged = fetched.map((r) => {
          if (!dirtySet.has(r.id)) return r;
          if (s.activeRobot?.id === r.id) return s.activeRobot;
          return s.robots.find((lr) => lr.id === r.id) || r;
        });
        // Keep a newly created local/active bot even if not yet returned in the list
        if (s.activeRobot && !merged.some((r) => r.id === s.activeRobot?.id)) {
          merged.unshift(s.activeRobot);
        }
        const nextActive = s.activeRobot
          ? merged.find((r) => r.id === s.activeRobot?.id) || merged[0] || null
          : merged[0] || null;
        return {
          robots: merged,
          activeRobot: nextActive,
          loading: false,
          fetchError: null,
          lastFetchFailed: false,
        };
      });
      return get().robots;
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to load robots';
      set({ loading: false, fetchError: msg, lastFetchFailed: true });
      return get().robots;
    }
  },

  selectRobot: (robot) => set({ activeRobot: robot, historyPast: [], historyFuture: [] }),

  selectRobotById: async (id) => {
    const existing = get().robots.find((r) => r.id === id);
    if (existing) {
      set({ activeRobot: existing, historyPast: [], historyFuture: [] });
      return existing;
    }
    try {
      const { data } = await api.get(`/robots/${id}`);
      if (data.robot) {
        set((s) => ({
          activeRobot: data.robot,
          robots: s.robots.some((r) => r.id === data.robot.id) ? s.robots : [data.robot, ...s.robots],
          historyPast: [],
          historyFuture: [],
        }));
        return data.robot;
      }
    } catch {
      // ignore
    }
    return null;
  },

  createNewDraft: async (name = 'Prototype Mk-I') => {
    if (inFlightCreateDraft) return inFlightCreateDraft;
    set({ creating: true });
    const now = Date.now();
    const starterComponents: PlacedComponent[] = [
      { instanceId: `c_${now}_1`, componentId: 'move_standard_wheel', slotId: 'slot_wl', x: -58, y: 0, rotation: 0 },
      { instanceId: `c_${now}_2`, componentId: 'move_standard_wheel', slotId: 'slot_wr', x: 58, y: 0, rotation: 0 },
      { instanceId: `c_${now}_3`, componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
    ];
    inFlightCreateDraft = (async () => {
      try {
        const { data } = await api.post('/robots', {
          name,
          description: 'Modular autonomous prototype.',
          chassisType: 'body_basic',
          components: starterComponents,
          appearance: APPEARANCE_PRESETS[0].appearance,
          isPublished: false,
        });
        const created: RobotDesign = data.robot;
        set((s) => ({
          robots: [created, ...s.robots],
          activeRobot: created,
          creating: false,
          historyPast: [],
          historyFuture: [],
        }));
        return created;
      } catch (err) {
        set({ creating: false });
        throw err;
      } finally {
        inFlightCreateDraft = null;
      }
    })();
    return inFlightCreateDraft;
  },

  saveActiveRobot: async () => {
    const active = get().activeRobot;
    if (!active) return null;
    const saveRev = get().revision;
    set({ saving: true });
    try {
      const { data } = await api.put(`/robots/${active.id}`, {
        name: active.name,
        description: active.description,
        chassisType: active.chassisType,
        components: active.components,
        appearance: active.appearance,
        program: active.program,
        isPublished: active.isPublished,
      });
      const updated: RobotDesign = data.robot;
      set((s) => {
        const stillCurrent = s.revision === saveRev;
        const resolved = stillCurrent ? updated : s.activeRobot;
        return {
          activeRobot: s.activeRobot?.id === updated.id ? resolved : s.activeRobot,
          robots: s.robots.map((r) => (r.id === updated.id ? (stillCurrent ? updated : r) : r)),
          dirtyIds: stillCurrent ? s.dirtyIds.filter((id) => id !== updated.id) : s.dirtyIds,
          saving: false,
        };
      });
      return updated;
    } catch (err) {
      set({ saving: false });
      throw err;
    }
  },

  deleteRobot: async (id) => {
    await api.delete(`/robots/${id}`);
    set((s) => {
      const remaining = s.robots.filter((r) => r.id !== id);
      return {
        robots: remaining,
        dirtyIds: s.dirtyIds.filter((d) => d !== id),
        activeRobot: s.activeRobot?.id === id ? remaining[0] || null : s.activeRobot,
      };
    });
  },

  updateDraftMeta: (patch) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      const updated = { ...s.activeRobot, ...patch };
      return applyRobotEdit(s, updated, past, []);
    }),

  setChassisType: (chassisType) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      const stats = calculateRobotStats(chassisType, s.activeRobot.components);
      return applyRobotEdit(s, { ...s.activeRobot, chassisType, stats }, past, []);
    }),

  addComponent: (comp) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      const components = [...s.activeRobot.components, comp];
      const stats = calculateRobotStats(s.activeRobot.chassisType, components);
      return applyRobotEdit(s, { ...s.activeRobot, components, stats }, past, []);
    }),

  updateComponent: (instanceId, patch) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      const components = s.activeRobot.components.map((c) => (c.instanceId === instanceId ? { ...c, ...patch } : c));
      const stats = calculateRobotStats(s.activeRobot.chassisType, components);
      return applyRobotEdit(s, { ...s.activeRobot, components, stats }, past, []);
    }),

  removeComponent: (instanceId) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      const components = s.activeRobot.components.filter((c) => c.instanceId !== instanceId);
      const stats = calculateRobotStats(s.activeRobot.chassisType, components);
      return applyRobotEdit(s, { ...s.activeRobot, components, stats }, past, []);
    }),

  updateAppearance: (patch) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      return applyRobotEdit(
        s,
        {
          ...s.activeRobot,
          appearance: { ...s.activeRobot.appearance, ...patch },
        },
        past,
        []
      );
    }),

  applyProgram: (workspaceJson, compiled) =>
    set((s) => {
      if (!s.activeRobot) return s;
      const past = pushSnapshot(s.activeRobot, s.historyPast);
      return applyRobotEdit(
        s,
        {
          ...s.activeRobot,
          program: {
            workspaceJson,
            compiled,
            updatedAt: new Date().toISOString(),
          },
        },
        past,
        []
      );
    }),

  undo: () =>
    set((s) => {
      if (!s.activeRobot || s.historyPast.length === 0) return s;
      const prev = s.historyPast[s.historyPast.length - 1];
      const currentSnap = snapshotRobot(s.activeRobot);
      const stats = calculateRobotStats(prev.chassisType, prev.components);
      return applyRobotEdit(
        s,
        { ...s.activeRobot, ...prev, stats },
        s.historyPast.slice(0, -1),
        [currentSnap, ...s.historyFuture]
      );
    }),

  redo: () =>
    set((s) => {
      if (!s.activeRobot || s.historyFuture.length === 0) return s;
      const next = s.historyFuture[0];
      const currentSnap = snapshotRobot(s.activeRobot);
      const stats = calculateRobotStats(next.chassisType, next.components);
      return applyRobotEdit(
        s,
        { ...s.activeRobot, ...next, stats },
        [...s.historyPast, currentSnap],
        s.historyFuture.slice(1)
      );
    }),
}));
