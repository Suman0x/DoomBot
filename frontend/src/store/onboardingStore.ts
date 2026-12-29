import { create } from 'zustand';
import type { ComponentCategory } from '@doombot/shared';

export type OnboardingStep =
  | 'idle'
  | 'welcome'
  | 'go_workshop'
  | 'attach_part'
  | 'create_robot'
  | 'go_battle'
  | 'start_fight'
  | 'in_game_guide'
  | 'completed';

interface UserOnboardingRecord {
  step: OnboardingStep;
  completed: boolean;
  skipped: boolean;
  workshopQueue?: ComponentCategory[];
  workshopCatIndex?: number;
  updatedAt: string;
}

type PersistedMap = Record<string, UserOnboardingRecord>;

const STORAGE_KEY = 'doombot_onboarding_v1';

function readMap(): PersistedMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: PersistedMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

interface OnboardingState {
  userId: string | null;
  step: OnboardingStep;
  completed: boolean;
  skipped: boolean;
  workshopQueue: ComponentCategory[];
  workshopCatIndex: number;
  hydrateForUser: (userId: string, isLikelyNewUser?: boolean) => void;
  restartTour: () => void;
  beginTour: () => void;
  setWorkshopQueue: (queue: ComponentCategory[]) => void;
  advanceWorkshopCategory: () => void;
  advanceTo: (next: OnboardingStep, expectedCurrent?: OnboardingStep | OnboardingStep[]) => void;
  completeTour: () => void;
  dismissCompletion: () => void;
  skipTour: () => void;
}

function persist(
  userId: string | null,
  step: OnboardingStep,
  completed: boolean,
  skipped: boolean,
  workshopQueue: ComponentCategory[] = [],
  workshopCatIndex = 0
) {
  if (!userId) return;
  const map = readMap();
  map[userId] = {
    step,
    completed,
    skipped,
    workshopQueue,
    workshopCatIndex,
    updatedAt: new Date().toISOString(),
  };
  writeMap(map);
}

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  userId: null,
  step: 'idle',
  completed: false,
  skipped: false,
  workshopQueue: [],
  workshopCatIndex: 0,

  hydrateForUser: (userId, isLikelyNewUser = false) => {
    const current = get();
    if (current.userId === userId && current.step !== 'idle') return;

    const map = readMap();
    const saved = map[userId];
    if (saved) {
      const resumeStep =
        saved.completed || saved.skipped || saved.step === 'completed'
          ? 'idle'
          : saved.step === 'welcome'
            ? 'go_workshop'
            : saved.step;
      set({
        userId,
        step: resumeStep,
        completed: Boolean(saved.completed),
        skipped: Boolean(saved.skipped),
        workshopQueue: Array.isArray(saved.workshopQueue) ? saved.workshopQueue : [],
        workshopCatIndex: typeof saved.workshopCatIndex === 'number' ? saved.workshopCatIndex : 0,
      });
      return;
    }

    const initialStep: OnboardingStep = isLikelyNewUser ? 'go_workshop' : 'idle';
    set({
      userId,
      step: initialStep,
      completed: !isLikelyNewUser,
      skipped: !isLikelyNewUser,
      workshopQueue: [],
      workshopCatIndex: 0,
    });
    // Persist immediately so this user is only ever guided on their first appearance
    persist(userId, initialStep, !isLikelyNewUser, !isLikelyNewUser, [], 0);
  },

  restartTour: () => {
    const { userId } = get();
    set({ step: 'go_workshop', completed: false, skipped: false, workshopQueue: [], workshopCatIndex: 0 });
    persist(userId, 'go_workshop', false, false, [], 0);
  },

  beginTour: () => {
    const { userId } = get();
    set({ step: 'go_workshop', completed: false, skipped: false, workshopQueue: [], workshopCatIndex: 0 });
    persist(userId, 'go_workshop', false, false, [], 0);
  },

  setWorkshopQueue: (queue) => {
    const { userId, step, workshopQueue, workshopCatIndex } = get();
    if (step !== 'attach_part') return;
    const same =
      workshopQueue.length === queue.length && workshopQueue.every((c, i) => c === queue[i]);
    if (same) return;
    const safeIdx = Math.min(workshopCatIndex, Math.max(0, queue.length - 1));
    set({ workshopQueue: queue, workshopCatIndex: safeIdx });
    persist(userId, step, false, false, queue, safeIdx);
  },

  advanceWorkshopCategory: () => {
    const { userId, step, workshopQueue, workshopCatIndex } = get();
    if (step !== 'attach_part') return;
    const nextIdx = workshopCatIndex + 1;
    if (nextIdx < workshopQueue.length) {
      set({ workshopCatIndex: nextIdx });
      persist(userId, 'attach_part', false, false, workshopQueue, nextIdx);
    } else {
      set({ step: 'create_robot' });
      persist(userId, 'create_robot', false, false, workshopQueue, workshopCatIndex);
    }
  },

  advanceTo: (next, expectedCurrent) => {
    const { userId, step, completed, skipped, workshopQueue, workshopCatIndex } = get();
    if (completed || skipped) return;
    if (expectedCurrent) {
      const allowed = Array.isArray(expectedCurrent) ? expectedCurrent : [expectedCurrent];
      if (!allowed.includes(step)) return;
    }
    if (step === next) return;
    set({ step: next });
    persist(userId, next, next === 'completed', false, workshopQueue, workshopCatIndex);
  },

  completeTour: () => {
    const { userId, step, completed } = get();
    if (completed || step === 'idle' || step === 'completed') return;
    set({ step: 'idle', completed: true, skipped: false, workshopQueue: [], workshopCatIndex: 0 });
    persist(userId, 'idle', true, false, [], 0);
  },

  dismissCompletion: () => {
    const { userId } = get();
    set({ step: 'idle', completed: true, skipped: false });
    persist(userId, 'idle', true, false, [], 0);
  },

  skipTour: () => {
    const { userId } = get();
    set({ step: 'idle', skipped: true });
    persist(userId, 'idle', get().completed, true, [], 0);
  },
}));
