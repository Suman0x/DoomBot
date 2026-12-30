import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Save,
  Undo2,
  Redo2,
  RotateCw,
  Trash2,
  Search,
  Code2,
  Palette,
  Sliders,
  Plus,
  Lock,
  Check,
  Box,
  Grid,
  FlipHorizontal,
  X,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  Radar,
  Power,
  Expand,
  Swords,
} from 'lucide-react';
import {
  APPEARANCE_PRESETS,
  AttachmentPoint,
  calculateRobotStats,
  CHASSIS_ATTACHMENT_POINTS,
  COMPONENT_CATALOG,
  COMPONENT_MAP,
  ComponentCategory,
  ComponentDefinition,
  computeLevelFromXp,
  isAdminEmail,
  PlacedComponent,
  PREMIUM_PARTS_PACK_PRICE_INR,
  RobotAppearance,
  xpRequiredForLevel,
} from '@doombot/shared';
import { AnimatedSelect } from '../components/ui/AnimatedSelect';
import { useRobotStore } from '../store/robotStore';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { useOnboardingStore } from '../store/onboardingStore';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Robot3DViewport } from '../components/Robot3DViewport';
import { ComponentThumbnailSvg } from '../components/ComponentThumbnailSvg';
import { RobotRadarChart } from '../components/RobotRadarChart';
import { AnimatedTabs, Button, StatBar } from '../components/ui/Primitives';
import { api } from '../services/api';
import { openRazorpayCheckout } from '../utils/razorpay';
import { soundEngine } from '../utils/sound';

const CATEGORY_TABS: { id: 'all' | 'premium' | ComponentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'weapon', label: 'Weapons' },
  { id: 'body', label: 'Body' },
  { id: 'movement', label: 'Drive' },
  { id: 'sensor', label: 'Sensor' },
  { id: 'additional', label: 'Extra' },
  { id: 'premium', label: 'Apex Parts' },
];

const EYE_STYLES: { id: RobotAppearance['eyeStyle']; label: string }[] = [
  { id: 'visor', label: 'Visor' },
  { id: 'dual_optics', label: 'Optics' },
  { id: 'cyclops', label: 'Cyclops' },
  { id: 'tactical', label: 'Tactical' },
  { id: 'matrix', label: 'Matrix' },
];

const SKIN_STYLES: { id: RobotAppearance['skin']; label: string }[] = [
  { id: 'matte_carbon', label: 'Carbon' },
  { id: 'brushed_titanium', label: 'Titanium' },
  { id: 'stealth_alloy', label: 'Stealth' },
  { id: 'hazard_stripe', label: 'Hazard' },
  { id: 'cyber_grid', label: 'Grid' },
];

const ACCESSORIES: { id: RobotAppearance['accessory']; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'antenna', label: 'Antenna' },
  { id: 'spoiler', label: 'Spoiler' },
  { id: 'roll_cage', label: 'Cage' },
  { id: 'beacon', label: 'Beacon' },
];

const COLOR_SWATCHES = ['#D4D4D8', '#27272A', '#18181B', '#3F3F46', '#7F1D1D', '#1E3A8A', '#065F46', '#D97706'];
const LED_SWATCHES = ['#F4F4F5', '#60A5FA', '#FBBF24', '#F87171', '#4ADE80', '#C084FC'];

export const WorkshopPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { addToast } = useUiStore();
  const {
    robots,
    activeRobot,
    saving,
    dirtyIds,
    revision,
    historyPast,
    historyFuture,
    fetchMyRobots,
    selectRobot,
    createNewDraft,
    saveActiveRobot,
    updateDraftMeta,
    setChassisType,
    addComponent,
    updateComponent,
    removeComponent,
    updateAppearance,
    undo,
    redo,
  } = useRobotStore();

  const [mobilePane, setMobilePane] = useState<'canvas' | 'parts' | 'stats'>('canvas');
  const [leftTab, setLeftTab] = useState<'parts' | 'layers'>('parts');
  const [rightTab, setRightTab] = useState<'build' | 'style'>('build');
  const [category, setCategory] = useState<'all' | 'premium' | ComponentCategory>('all');
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [previewApexMap, setPreviewApexMap] = useState<Partial<Record<ComponentCategory, ComponentDefinition>>>({});
  const [purchasingApex, setPurchasingApex] = useState(false);
  const activePreviewList = useMemo(
    () => Object.values(previewApexMap).filter(Boolean) as ComponentDefinition[],
    [previewApexMap]
  );
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [cameraView, setCameraView] = useState<'iso' | 'top' | 'front' | 'side'>('iso');

  const [symmetryMode, setSymmetryMode] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showCones, setShowCones] = useState(false);
  const [explodedView, setExplodedView] = useState(false);
  const [poweredOn, setPoweredOn] = useState(true);
  const [turntable, setTurntable] = useState(false);

  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [draggingComp, setDraggingComp] = useState<ComponentDefinition | null>(null);
  const [hoveredPart, setHoveredPart] = useState<ComponentDefinition | null>(null);
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    weapon: true,
    movement: true,
    sensor: true,
    additional: true,
  });

  useEffect(() => {
    fetchMyRobots().then((list) => {
      const { lastFetchFailed, fetchError } = useRobotStore.getState();
      if (lastFetchFailed) {
        addToast({ title: fetchError || 'Could not load robots', variant: 'error' });
        return;
      }
      if (list.length === 0) {
        createNewDraft('Prototype Mk-I').catch(() => { });
      }
    });
    return () => {
      const st = useRobotStore.getState();
      if (st.activeRobot && st.dirtyIds.includes(st.activeRobot.id)) {
        st.saveActiveRobot().catch(() => { });
      }
    };
  }, []);

  // Auto-save Workshop edits cleanly so Battle Arena & Multiplayer stay synced
  useEffect(() => {
    if (!activeRobot || !dirtyIds.includes(activeRobot.id)) return;
    const t = setTimeout(() => {
      useRobotStore.getState().saveActiveRobot().catch(() => { });
    }, 750);
    return () => clearTimeout(t);
  }, [activeRobot?.id, revision, dirtyIds]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Escape') {
        setSelectedInstanceId(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (selectedInstanceId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        removeComponent(selectedInstanceId);
        setSelectedInstanceId(null);
      } else if (selectedInstanceId && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        const cur = activeRobot?.components.find((c) => c.instanceId === selectedInstanceId);
        if (cur) updateComponent(cur.instanceId, { rotation: (cur.rotation + 45) % 360 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedInstanceId, activeRobot]);

  const attachmentPoints = useMemo(() => {
    const key = activeRobot?.chassisType || 'body_basic';
    return CHASSIS_ATTACHMENT_POINTS[key] || CHASSIS_ATTACHMENT_POINTS['body_basic'];
  }, [activeRobot?.chassisType]);

  const workshopCatalog = COMPONENT_CATALOG;

  const userXp = user?.xp ?? 0;
  const levelInfo = useMemo(() => computeLevelFromXp(userXp), [userXp]);
  const isAdmin = isAdminEmail(user?.email);
  const hasPremiumPack = isAdmin || Boolean(user?.entitlements?.apexParts);
  const freeCatalog = useMemo(() => workshopCatalog.filter((c) => !c.premium), [workshopCatalog]);
  const premiumCatalog = useMemo(() => workshopCatalog.filter((c) => c.premium), [workshopCatalog]);
  const isPartUnlocked = (comp: ComponentDefinition) =>
    isAdmin || (comp.premium ? hasPremiumPack : levelInfo.level >= comp.unlockLevel);

  const unlockedCount = useMemo(
    () => (isAdmin ? freeCatalog.length : freeCatalog.filter((c) => levelInfo.level >= c.unlockLevel).length),
    [freeCatalog, levelInfo.level, isAdmin]
  );

  // Strict separation: Apex Parts appear ONLY in the Apex Parts tab, NEVER in All/Weapons/Body/etc.
  const filteredCatalog = useMemo(() => {
    return workshopCatalog
      .filter((c) => {
        if (category === 'premium') return Boolean(c.premium);
        if (c.premium) return false;
        if (category !== 'all' && c.category !== category) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return c.name.toLowerCase().includes(q) || c.statsSummary.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const aUnlocked = isPartUnlocked(a) ? 0 : 1;
        const bUnlocked = isPartUnlocked(b) ? 0 : 1;
        if (aUnlocked !== bUnlocked) return aUnlocked - bUnlocked;
        return a.unlockLevel - b.unlockLevel;
      });
  }, [workshopCatalog, category, search, levelInfo.level, hasPremiumPack]);

  // Real Razorpay ₹99 Apex Parts Pack Checkout with server-side HMAC-SHA256 verification
  const handlePurchaseApexPack = async () => {
    if (!user) {
      addToast({ title: 'Please log in to purchase Apex Parts.', variant: 'warning' });
      navigate('/login');
      return;
    }
    setPurchasingApex(true);
    try {
      const { data } = await api.post('/billing/order', { productType: 'apex_parts' });
      const opened = await openRazorpayCheckout(
        {
          key: data.keyId,
          amount: data.amountPaise,
          currency: data.currency,
          name: 'DoomBot',
          description: data.description || 'Apex Parts Pack (10 Parts)',
          order_id: data.orderId,
          prefill: data.prefill,
          theme: { color: '#E8BC4A' },
          modal: {
            ondismiss: () => setPurchasingApex(false),
          },
          handler: async (payment) => {
            try {
              const verifyRes = await api.post('/billing/verify', payment);
              if (verifyRes.data?.verified) {
                const current = useAuthStore.getState().user;
                if (current) {
                  useAuthStore.getState().setUser({
                    ...current,
                    entitlements: verifyRes.data.entitlements || {
                      ...(current.entitlements || { proPass: false, supporter: false }),
                      apexParts: true,
                      apexPartsPurchasedAt: new Date().toISOString(),
                    },
                  });
                }
                setPreviewApexMap({});
                setShowPremiumModal(false);
                addToast({ title: 'Apex Parts Pack unlocked! All 10 parts ready to equip.', variant: 'success' });
              }
            } catch (err: any) {
              addToast({ title: err?.response?.data?.message || 'Payment verification failed.', variant: 'error' });
            } finally {
              setPurchasingApex(false);
            }
          },
        },
        (msg) => {
          setPurchasingApex(false);
          addToast({ title: msg, variant: 'error' });
        }
      );
      if (!opened) {
        setPurchasingApex(false);
        addToast({ title: 'Could not load Razorpay checkout. Please try again.', variant: 'error' });
      }
    } catch (err: any) {
      setPurchasingApex(false);
      addToast({
        title: err?.response?.data?.message || 'Payment gateway unavailable. Configure Razorpay keys.',
        variant: 'error',
      });
    }
  };

  const selectedComponent = activeRobot?.components.find((c) => c.instanceId === selectedInstanceId) || null;
  const selectedDef = selectedComponent ? COMPONENT_MAP[selectedComponent.componentId] : null;

  const previewDelta = useMemo(() => {
    if (!activeRobot) return null;
    const part = draggingComp || hoveredPart;
    if (!part) return null;
    if (part.category === 'body') {
      const next = calculateRobotStats(part.id, activeRobot.components);
      return {
        name: part.name,
        speed: next.speed - activeRobot.stats.speed,
        durability: next.durability - activeRobot.stats.durability,
        weight: Math.round((next.weight - activeRobot.stats.weight) * 10) / 10,
      };
    }
    const simulated = [
      ...activeRobot.components,
      { instanceId: 'preview', componentId: part.id, slotId: 'slot_top', x: 0, y: 0, rotation: 0 },
    ];
    const next = calculateRobotStats(activeRobot.chassisType, simulated);
    return {
      name: part.name,
      speed: next.speed - activeRobot.stats.speed,
      durability: next.durability - activeRobot.stats.durability,
      weight: Math.round((next.weight - activeRobot.stats.weight) * 10) / 10,
    };
  }, [activeRobot, draggingComp, hoveredPart]);

  const attachSingleToSlot = (comp: ComponentDefinition, slot: AttachmentPoint) => {
    if (!activeRobot) return null;
    const existingInSlot = useRobotStore.getState().activeRobot?.components.filter((c) => c.slotId === slot.id) || [];
    if (slot.maxCount && existingInSlot.length >= slot.maxCount) {
      removeComponent(existingInSlot[0].instanceId);
    }

    const newComp: PlacedComponent = {
      instanceId: `inst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      componentId: comp.id,
      slotId: slot.id,
      x: slot.x + (existingInSlot.length > 0 && (slot.maxCount || 1) > 1 ? 14 : 0),
      y: slot.y,
      rotation: slot.slotType === 'side_left' ? -25 : slot.slotType === 'side_right' ? 25 : 0,
      config: { sensitivity: 75, powerOutput: 85 },
    };
    addComponent(newComp);
    return newComp;
  };

  const attachComponentToSlot = (comp: ComponentDefinition, slot: AttachmentPoint) => {
    if (!activeRobot) return;
    if (comp.category === 'body') {
      setChassisType(comp.id);
      soundEngine.playSnap();
      return;
    }
    if (!slot.acceptedCategories.includes(comp.category)) {
      addToast({ title: 'Incompatible slot', variant: 'warning' });
      return;
    }

    // Weapon Loadout Rule: max 2 weapons per robot (1 Primary + 1 Secondary)
    if (comp.category === 'weapon') {
      const currentComps = useRobotStore.getState().activeRobot?.components || [];
      const equippedWeapons = currentComps.filter((c) => COMPONENT_MAP[c.componentId]?.category === 'weapon');
      const existingInSlot = currentComps.filter((c) => c.slotId === slot.id);
      const willReplaceWeapon =
        Boolean(slot.maxCount && existingInSlot.length >= slot.maxCount) &&
        COMPONENT_MAP[existingInSlot[0]?.componentId]?.category === 'weapon';
      if (!willReplaceWeapon && equippedWeapons.length >= 2) {
        addToast({
          title: 'Weapon limit reached (2 / 2)',
          description: 'Remove an equipped weapon first. Each robot supports 1 Primary + 1 Secondary weapon.',
          variant: 'warning',
        });
        return;
      }
      if (equippedWeapons.some((w) => w.componentId === comp.id) && !willReplaceWeapon) {
        addToast({
          title: 'Duplicate weapon blocked',
          description: `You already have ${comp.name} equipped. Choose a different weapon for your second slot.`,
          variant: 'warning',
        });
        return;
      }
    }

    const placed = attachSingleToSlot(comp, slot);
    if (placed) setSelectedInstanceId(placed.instanceId);

    if (symmetryMode) {
      const mirrorMap: Record<string, string> = {
        slot_wl: 'slot_wr',
        slot_wr: 'slot_wl',
        slot_sl: 'slot_sr',
        slot_sr: 'slot_sl',
      };
      const mirrorId = mirrorMap[slot.id];
      if (mirrorId) {
        const mirrorSlot = attachmentPoints.find((s) => s.id === mirrorId);
        if (mirrorSlot && mirrorSlot.acceptedCategories.includes(comp.category)) {
          attachSingleToSlot(comp, mirrorSlot);
        }
      }
    }
    soundEngine.playSnap();
  };

  const {
    step: tourStep,
    workshopQueue,
    workshopCatIndex,
    setWorkshopQueue,
    advanceWorkshopCategory,
  } = useOnboardingStore();

  const tourCategories = useMemo<ComponentCategory[]>(() => {
    const ordered: ComponentCategory[] = ['body', 'movement', 'weapon', 'sensor', 'additional'];
    return ordered.filter((cat) =>
      COMPONENT_CATALOG.some((c) => !c.premium && c.category === cat && isPartUnlocked(c))
    );
  }, [levelInfo.level, hasPremiumPack, isAdmin]);

  // Keep onboarding tour queue synced and auto-select the active category tab
  useEffect(() => {
    if (tourStep !== 'attach_part') return;
    if (tourCategories.length === 0) return;
    setWorkshopQueue(tourCategories);
    const activeCat = workshopQueue[workshopCatIndex] || tourCategories[0];
    if (activeCat) {
      setLeftTab('parts');
      setCategory(activeCat);
    }
  }, [tourStep, tourCategories, workshopQueue, workshopCatIndex, setWorkshopQueue]);

  const quickAttach = (comp: ComponentDefinition) => {
    if (!activeRobot) return;
    if (comp.category === 'body') {
      setChassisType(comp.id);
      soundEngine.playSnap();
      advanceWorkshopCategory();
      return;
    }
    const compatibleSlots = attachmentPoints.filter((s) => comp.acceptedSlots.includes(s.slotType));
    const emptyFirst = compatibleSlots.find(
      (s) => activeRobot.components.filter((c) => c.slotId === s.id).length < (s.maxCount || 1)
    );
    const target = emptyFirst || compatibleSlots[0];
    if (target) {
      attachComponentToSlot(comp, target);
      advanceWorkshopCategory();
    }
  };

  const handleSave = async () => {
    if (!activeRobot) return;
    try {
      await saveActiveRobot();
      soundEngine.playSuccess();
      addToast({ title: 'Robot saved', variant: 'success' });
      useOnboardingStore.getState().advanceTo('go_battle', ['attach_part', 'create_robot']);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Could not save robot (check name length 2–40 chars)';
      addToast({ title: msg, variant: 'error' });
    }
  };

  if (!activeRobot) {
    return (
      <div className="p-8 text-center text-xs text-[var(--text-secondary)]">Loading workspace...</div>
    );
  }

  const chassisDef = COMPONENT_MAP[activeRobot.chassisType] || COMPONENT_MAP['body_basic'];

  return (
    <div className="flex flex-col h-full overflow-hidden select-none px-3 pb-3 gap-2.5">
      {/* CLEAN FLOATING TOP WORKSPACE BAR */}
      <header className="relative z-30 h-12 px-3 rounded-[22px] glass-pill flex items-center justify-between gap-2 shrink-0 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <AnimatedSelect
            value={activeRobot.id}
            minMenuWidth="min-w-[200px]"
            options={robots.map((r) => ({
              value: r.id,
              label: r.name,
              subLabel: `${r.stats?.performanceScore ?? 0} PWR`,
            }))}
            onChange={(id) => {
              const found = robots.find((r) => r.id === id);
              if (found) selectRobot(found);
            }}
          />

          <input
            type="text"
            value={activeRobot.name}
            onChange={(e) => updateDraftMeta({ name: e.target.value })}
            className="hidden sm:block h-8 px-3 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] focus:border-[var(--accent-sky)] text-xs font-medium w-32 focus:outline-none"
            aria-label="Robot name"
          />

          <button
            onClick={async () => {
              const bot = await createNewDraft(`Bot-${Math.floor(100 + Math.random() * 900)}`);
              selectRobot(bot);
            }}
            className="h-8 w-8 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-elevated)] flex items-center justify-center cursor-pointer transition-colors"
            title="New Robot"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setViewMode('3d')}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-all ${viewMode === '3d' ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
          >
            <Box className="h-3.5 w-3.5" /> 3D
          </button>
          <button
            onClick={() => setViewMode('2d')}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-all ${viewMode === '2d' ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
          >
            <Grid className="h-3.5 w-3.5" /> 2D
          </button>

          <div className="h-4 w-px bg-[var(--border-subtle)] mx-1" />

          <button
            onClick={() => setExplodedView((v) => !v)}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${explodedView ? 'bg-[#60A5FA]/20 text-[#3B82F6] border border-[#60A5FA]/40' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            title="Exploded CAD View"
          >
            <Expand className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Explode</span>
          </button>
          <button
            onClick={() => setPoweredOn((p) => !p)}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${poweredOn ? 'bg-[#22C55E]/15 text-[#16A34A] dark:text-[#4ADE80] border border-[#22C55E]/35' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            title="Toggle Test Bench Power"
          >
            <Power className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{poweredOn ? 'Power ON' : 'Standby'}</span>
          </button>
          <button
            onClick={() => setShowCones((s) => !s)}
            className={`h-8 w-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${showCones ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
              }`}
            title="Sensor Cones"
          >
            <Radar className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setTurntable((t) => !t)}
            className={`h-8 w-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${turntable ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
              }`}
            title="Auto-Rotate"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <div className="h-4 w-px bg-[var(--border-subtle)] mx-1" />

          <button
            onClick={undo}
            disabled={historyPast.length === 0}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={historyFuture.length === 0}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="primary"
            size="sm"
            data-tour="workshop-save"
            onClick={handleSave}
            disabled={saving}
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving' : 'Save'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            data-tour="workshop-battle"
            onClick={async () => {
              try {
                await saveActiveRobot();
                const onboarding = useOnboardingStore.getState();
                const isTouring = onboarding.step === 'attach_part' || onboarding.step === 'create_robot' || onboarding.step === 'go_battle';
                onboarding.advanceTo('start_fight', ['attach_part', 'create_robot', 'go_battle']);
                navigate(isTouring ? '/app/arena?tab=story' : '/app/arena');
              } catch (err: any) {
                const msg = err?.response?.data?.message || 'Save failed — please fix errors before entering battle.';
                addToast({ title: msg, variant: 'error' });
              }
            }}
          >
            <Swords className="h-3.5 w-3.5 text-[var(--tone-red)]" /> <span className="hidden sm:inline">Battle</span>
          </Button>
        </div>
      </header>

      {/* MOBILE PANE SWITCHER */}
      <div className="lg:hidden flex border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-xs shrink-0">
        {(['parts', 'canvas', 'stats'] as const).map((p) => (
          <button
            key={p}
            onClick={() => setMobilePane(p)}
            className={`flex-1 py-2 font-medium capitalize cursor-pointer ${mobilePane === p ? 'text-[var(--tone-lime)] border-b-2 border-[var(--tone-lime)]' : 'text-[var(--text-secondary)]'
              }`}
          >
            {p}
          </button>
        ))}
      </div>

      {/* CLEAN 3-COLUMN WORKBENCH */}
      <div className="flex-1 flex min-h-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] shadow-[var(--shadow-card)]">
        {/* LEFT SIDEBAR: PARTS & LAYERS */}
        <aside
          className={`${mobilePane === 'parts' ? 'flex w-full' : 'hidden'
            } lg:flex lg:w-72 border-r border-[var(--border-subtle)] bg-transparent flex-col min-h-0 min-w-0 overflow-hidden shrink-0`}
        >
          <div className="p-2 space-y-1.5 border-b border-[var(--border-subtle)]">
            <AnimatedTabs
              layoutId="workshop-left-tabs"
              activeId={leftTab}
              onChange={(id) => setLeftTab(id as 'parts' | 'layers')}
              className="w-full grid grid-cols-2"
              tabs={[
                { id: 'parts', label: `Parts (${workshopCatalog.length})` },
                { id: 'layers', label: `Mounted (${activeRobot.components.length})` },
              ]}
            />
            {leftTab === 'parts' && (
              <>
                {/* Minimal XP Unlock Progress Strip */}
                <div className="rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] px-2 py-1.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono-tech leading-none">
                    <span className="font-semibold text-[var(--text-primary)]">
                      L{levelInfo.level} • {userXp.toLocaleString()} XP
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {isAdmin
                        ? 'Admin • All Unlocked'
                        : `${unlockedCount}/${freeCatalog.length} • ${Math.max(0, levelInfo.nextLevelXp - levelInfo.currentLevelXp).toLocaleString()} to L${levelInfo.level + 1}`}
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#648CFF] to-[#34D399] transition-all duration-300"
                      style={{ width: `${levelInfo.progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="relative">
                  <Search className="h-3 w-3 text-[var(--text-secondary)] absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter hardware..."
                    className="w-full h-7 pl-7 pr-2.5 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[11px] focus:outline-none focus:border-[var(--accent-sky)]"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-1 min-w-0 overflow-hidden">
                  {CATEGORY_TABS.map((t) => (
                    <button
                      key={t.id}
                      data-tour={`cat-${t.id}`}
                      onClick={() => setCategory(t.id)}
                      className={`min-w-0 px-1 py-1 rounded-lg text-[10px] font-medium cursor-pointer text-center truncate transition-colors ${t.id === 'premium' ? 'col-span-2' : ''
                        } ${category === t.id
                          ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold shadow-xs'
                          : t.id === 'premium'
                            ? 'text-amber-300 hover:bg-amber-500/15 light:text-amber-800 light:hover:bg-amber-100'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                        }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div data-tour="workshop-parts" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2.5 space-y-1.5">
            {leftTab === 'parts' ? (
              category === 'premium' ? (
                (
                  [
                    { key: 'body', label: 'Chassis' },
                    { key: 'movement', label: 'Drivetrain' },
                    { key: 'weapon', label: 'Weapons' },
                    { key: 'sensor', label: 'Sensors' },
                    { key: 'additional', label: 'Modules' },
                  ] as const
                ).map((group) => {
                  const groupItems = filteredCatalog.filter((c) => c.category === group.key);
                  if (groupItems.length === 0) return null;
                  return (
                    <div key={group.key} className="space-y-1.5 pb-2">
                      <div className="flex items-center justify-between px-1 pt-1 text-[10px] font-mono-tech uppercase tracking-widest text-amber-300/85 light:text-amber-800 font-semibold">
                        <span>{group.label}</span>
                        <span className="text-zinc-500 light:text-amber-700/70">{groupItems.length}</span>
                      </div>
                      {groupItems.map((comp) => {
                        const unlocked = isPartUnlocked(comp);
                        const isActiveBody = comp.category === 'body' && activeRobot.chassisType === comp.id;
                        const isPreviewing = previewApexMap[comp.category]?.id === comp.id;
                        return (
                          <div
                            key={comp.id}
                            draggable={unlocked}
                            onMouseEnter={() => setHoveredPart(comp)}
                            onMouseLeave={() => setHoveredPart(null)}
                            onDragStart={() => unlocked && setDraggingComp(comp)}
                            onDragEnd={() => {
                              setDraggingComp(null);
                              setHoveredSlotId(null);
                            }}
                            onClick={() => {
                              if (unlocked) {
                                setPreviewApexMap({});
                                quickAttach(comp);
                              } else {
                                setPreviewApexMap((prev) => {
                                  if (prev[comp.category]?.id === comp.id) {
                                    const next = { ...prev };
                                    delete next[comp.category];
                                    return next;
                                  }
                                  return { ...prev, [comp.category]: comp };
                                });
                              }
                            }}
                            className={`rounded-xl border p-2.5 flex items-center gap-2.5 min-w-0 overflow-hidden transition-all duration-150 cursor-pointer ${isPreviewing
                                ? 'border-amber-300 bg-amber-500/20 shadow-[0_0_16px_rgba(245,158,11,0.2)] light:border-amber-600 light:bg-amber-100 light:shadow-xs'
                                : !unlocked
                                  ? 'border-amber-400/45 bg-gradient-to-r from-amber-500/10 via-purple-500/8 to-amber-500/8 hover:border-amber-300 light:border-amber-400/80 light:from-amber-50 light:via-white light:to-amber-50/70 light:hover:border-amber-600'
                                  : isActiveBody
                                    ? 'border-[#648CFF]/70 bg-[#648CFF]/12 shadow-xs'
                                    : 'border-amber-400/60 bg-amber-500/10 hover:border-amber-300 light:border-amber-400/80 light:bg-amber-50/90 light:hover:border-amber-600'
                              }`}
                          >
                            <div className="shrink-0 w-[34px] h-[34px] flex items-center justify-center overflow-hidden">
                              <ComponentThumbnailSvg component={comp} size={34} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs truncate font-medium text-amber-300 light:text-amber-950">{comp.name}</span>
                                {!unlocked ? (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-[9px] font-mono-tech font-bold text-amber-200 light:bg-amber-200/80 light:border-amber-500/70 light:text-amber-950 shrink-0">
                                    {isPreviewing ? 'ON' : `₹${comp.priceInr ?? PREMIUM_PARTS_PACK_PRICE_INR}`}
                                  </span>
                                ) : isActiveBody ? (
                                  <Check className="h-3.5 w-3.5 text-[var(--tone-lime)] shrink-0" />
                                ) : (
                                  <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] shrink-0">
                                    {comp.weight}kg
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--text-secondary)] truncate">{comp.statsSummary}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              ) : (
                filteredCatalog.map((comp) => {
                  const unlocked = isPartUnlocked(comp);
                  const requiredXp = xpRequiredForLevel(comp.unlockLevel);
                  const xpShort = Math.max(0, requiredXp - userXp);
                  const isActiveBody = comp.category === 'body' && activeRobot.chassisType === comp.id;
                  return (
                    <div
                      key={comp.id}
                      draggable={unlocked}
                      onMouseEnter={() => setHoveredPart(comp)}
                      onMouseLeave={() => setHoveredPart(null)}
                      onDragStart={() => unlocked && setDraggingComp(comp)}
                      onDragEnd={() => {
                        setDraggingComp(null);
                        setHoveredSlotId(null);
                      }}
                      onClick={() => {
                        if (unlocked) {
                          setPreviewApexMap({});
                          quickAttach(comp);
                        } else if (comp.premium) {
                          setPreviewApexMap((prev) => ({ ...prev, [comp.category]: comp }));
                        } else {
                          addToast({
                            title: `${comp.name} unlocks at LVL ${comp.unlockLevel} (${xpShort.toLocaleString()} more XP)`,
                            variant: 'warning',
                          });
                        }
                      }}
                      className={`rounded-xl border p-2.5 flex items-center gap-2.5 min-w-0 overflow-hidden transition-all duration-150 ${comp.premium && !unlocked
                        ? 'cursor-pointer border-amber-400/55 bg-gradient-to-r from-amber-500/12 via-purple-500/10 to-amber-500/10 hover:border-amber-300 light:border-amber-400/80 light:from-amber-50 light:via-white light:to-amber-50/70 light:hover:border-amber-600'
                        : !unlocked
                          ? 'opacity-75 cursor-pointer border-dashed border-[var(--border-subtle)] bg-[var(--bg-panel)]/50 hover:border-amber-400/50 light:opacity-85 light:border-[var(--border-strong)] light:hover:border-amber-600'
                          : isActiveBody
                            ? 'border-[#648CFF]/70 bg-[#648CFF]/12 cursor-pointer shadow-xs'
                            : comp.premium
                              ? 'border-amber-400/60 bg-amber-500/10 hover:border-amber-300 cursor-pointer light:border-amber-400/80 light:bg-amber-50/90 light:hover:border-amber-600'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer'
                        }`}
                    >
                      <div className={`shrink-0 w-[34px] h-[34px] flex items-center justify-center overflow-hidden ${!unlocked && !comp.premium ? 'grayscale opacity-70' : ''}`}>
                        <ComponentThumbnailSvg component={comp} size={34} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-xs truncate font-medium ${comp.premium ? 'text-amber-300 light:text-amber-950' : ''}`}>
                            {comp.name}
                          </span>
                          {comp.premium && !unlocked ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-[9px] font-mono-tech font-bold text-amber-200 light:bg-amber-200/80 light:border-amber-500/70 light:text-amber-950 shrink-0">
                              ₹{comp.priceInr ?? PREMIUM_PARTS_PACK_PRICE_INR}
                            </span>
                          ) : !unlocked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[9px] font-mono-tech font-semibold text-amber-300 light:bg-amber-100 light:border-amber-400/70 light:text-amber-900 shrink-0">
                              <Lock className="h-2.5 w-2.5" /> LVL {comp.unlockLevel}
                            </span>
                          ) : isActiveBody ? (
                            <Check className="h-3.5 w-3.5 text-[var(--tone-lime)] shrink-0" />
                          ) : (
                            <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] shrink-0">
                              {comp.weight}kg
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)] truncate">
                          {unlocked || comp.premium
                            ? comp.statsSummary
                            : `Collect ${xpShort.toLocaleString()} more XP (${requiredXp.toLocaleString()} XP)`}
                        </div>
                      </div>
                    </div>
                  );
                })
              )
            ) : (
              <div className="space-y-2 text-xs">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2 flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderOpen className="h-3.5 w-3.5 text-[var(--tone-lime)] shrink-0" />
                    <span className="font-medium truncate">{chassisDef.name}</span>
                  </div>
                  <span className="text-[10px] font-mono-tech text-[var(--text-secondary)]">CORE</span>
                </div>

                {(
                  [
                    { key: 'weapon', label: 'Weapons' },
                    { key: 'movement', label: 'Drivetrain' },
                    { key: 'sensor', label: 'Sensors' },
                    { key: 'additional', label: 'Extras' },
                  ] as const
                ).map((group) => {
                  const items = activeRobot.components.filter((c) => COMPONENT_MAP[c.componentId]?.category === group.key);
                  const isOpen = openGroups[group.key];
                  return (
                    <div key={group.key} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] overflow-hidden">
                      <button
                        onClick={() => setOpenGroups((g) => ({ ...g, [group.key]: !g[group.key] }))}
                        className="w-full px-2.5 py-2 flex items-center justify-between text-[11px] font-medium hover:bg-white/[0.03] cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                          {group.label}
                        </span>
                        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">{items.length}</span>
                      </button>

                      {isOpen && (
                        <div className="px-1.5 pb-1.5 space-y-0.5">
                          {items.map((c) => {
                            const def = COMPONENT_MAP[c.componentId];
                            if (!def) return null;
                            const selected = selectedInstanceId === c.instanceId;
                            return (
                              <div
                                key={c.instanceId}
                                onClick={() => setSelectedInstanceId(c.instanceId)}
                                className={`px-2 py-1.5 rounded-md flex items-center justify-between gap-2 cursor-pointer ${selected ? 'bg-[#3B82F6]/15 text-[var(--tone-blue)] font-medium' : 'hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                              >
                                <span className="truncate text-[11px]">{def.name}</span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeComponent(c.instanceId);
                                    if (selected) setSelectedInstanceId(null);
                                  }}
                                  className="hover:text-[var(--tone-red)] cursor-pointer"
                                  title="Remove"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER 3D / 2D VIEWPORT (adapts cleanly to Light & Dark studio themes) */}
        <main
          className={`${mobilePane === 'canvas' ? 'flex' : 'hidden'
            } lg:flex flex-1 relative min-w-0 min-h-0 bg-[#E8EEF7] dark:bg-[#08080A] transition-colors duration-200 overflow-hidden`}
        >
          {/* Locked Apex Part Live Multi-Part Preview Banner */}
          {activePreviewList.length > 0 && !hasPremiumPack && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 max-w-[calc(100%-1.5rem)] min-w-0 px-3 py-1.5 rounded-full bg-zinc-950/90 border border-amber-400/60 shadow-[0_8px_30px_rgba(245,158,11,0.35)] backdrop-blur-md">
              <Lock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="text-[11px] font-mono-tech font-semibold text-amber-200 truncate min-w-0">
                PREVIEW: {activePreviewList.length === 1 ? activePreviewList[0].name : `${activePreviewList.length} Apex Parts`}
              </span>
              <button
                type="button"
                onClick={() => setShowPremiumModal(true)}
                className="px-2.5 py-0.5 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[10px] font-mono-tech font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                Unlock ₹{PREMIUM_PARTS_PACK_PRICE_INR}
              </button>
              <button
                type="button"
                onClick={() => setPreviewApexMap({})}
                className="p-0.5 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                aria-label="Exit Apex preview"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {viewMode === '3d' ? (

            <Robot3DViewport
              chassisType={previewApexMap.body ? previewApexMap.body.id : activeRobot.chassisType}
              components={(() => {
                if (activePreviewList.length === 0) return activeRobot.components;
                const previewCats = new Set(activePreviewList.map((p) => p.category));
                const base = activeRobot.components.filter((c) => {
                  const existingDef = COMPONENT_MAP[c.componentId];
                  if (previewCats.has('movement') && existingDef?.category === 'movement') return false;
                  if (previewCats.has('weapon') && existingDef?.category === 'weapon') return false;
                  if (previewCats.has('sensor') && existingDef?.category === 'sensor') return false;
                  if (previewCats.has('additional') && existingDef?.category === 'additional') return false;
                  return true;
                });
                const extras: PlacedComponent[] = [];
                if (previewApexMap.movement) {
                  extras.push(
                    { instanceId: '__preview_wl', componentId: previewApexMap.movement.id, slotId: 'slot_wl', x: -58, y: 4, rotation: 0 },
                    { instanceId: '__preview_wr', componentId: previewApexMap.movement.id, slotId: 'slot_wr', x: 58, y: 4, rotation: 0 }
                  );
                }
                if (previewApexMap.weapon) {
                  extras.push({ instanceId: '__preview_wpn', componentId: previewApexMap.weapon.id, slotId: 'slot_front', x: 0, y: -74, rotation: 0 });
                }
                if (previewApexMap.sensor) {
                  extras.push({ instanceId: '__preview_sen', componentId: previewApexMap.sensor.id, slotId: 'slot_top', x: 0, y: -8, rotation: 0 });
                }
                if (previewApexMap.additional) {
                  extras.push({ instanceId: '__preview_add', componentId: previewApexMap.additional.id, slotId: 'slot_rear', x: 0, y: 72, rotation: 0 });
                }
                return [...base, ...extras];
              })()}
              appearance={activeRobot.appearance}
              selectedInstanceId={selectedInstanceId}
              draggingComp={draggingComp}
              interactive
              autoRotate={turntable}
              cameraView={cameraView}
              showGrid={showGrid}
              showCones={showCones}
              explodedView={explodedView}
              poweredOn={poweredOn}
              onSelectComponent={(id) => setSelectedInstanceId(id)}
              onSelectSlot={(slot) => {
                if (draggingComp) attachComponentToSlot(draggingComp, slot);
              }}
              onDropOnCanvas={(slot) => {
                if (draggingComp) attachComponentToSlot(draggingComp, slot);
                setDraggingComp(null);
              }}
            />
          ) : (
            <div className="w-full h-full engineering-grid flex items-center justify-center p-4">
              <div className="relative w-[360px] h-[360px] sm:w-[440px] sm:h-[440px] flex items-center justify-center">
                <RobotPreviewSvg
                  chassisType={activeRobot.chassisType}
                  components={activeRobot.components}
                  appearance={activeRobot.appearance}
                  size={360}
                  showForwardIndicator
                />
                <div className="absolute inset-0 pointer-events-none">
                  {attachmentPoints.map((slot) => {
                    if (slot.slotType === 'core') return null;
                    const scale = 360 / 230;
                    const centerPx = (typeof window !== 'undefined' && window.innerWidth < 640 ? 360 : 440) / 2;
                    const left = centerPx + slot.x * scale;
                    const top = centerPx + slot.y * scale;
                    const isCompatible = draggingComp ? slot.acceptedCategories.includes(draggingComp.category) : false;
                    const attachedHere = activeRobot.components.filter((c) => c.slotId === slot.id);
                    const isHovered = hoveredSlotId === slot.id;

                    return (
                      <div
                        key={slot.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setHoveredSlotId(slot.id);
                        }}
                        onDragLeave={() => setHoveredSlotId(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggingComp) attachComponentToSlot(draggingComp, slot);
                          setDraggingComp(null);
                          setHoveredSlotId(null);
                        }}
                        onClick={() => {
                          if (attachedHere.length > 0) {
                            setSelectedInstanceId(attachedHere[attachedHere.length - 1].instanceId);
                          }
                        }}
                        style={{ left: `${left}px`, top: `${top}px`, transform: 'translate(-50%, -50%)' }}
                        className={`pointer-events-auto absolute h-8 w-8 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer ${isHovered && isCompatible
                          ? 'border-[var(--tone-green)] bg-[#22C55E]/25 scale-125'
                          : isCompatible
                            ? 'border-[var(--tone-green)] bg-[#22C55E]/15 animate-pulse'
                            : attachedHere.some((a) => a.instanceId === selectedInstanceId)
                              ? 'border-[#3B82F6] bg-[#3B82F6]/25'
                              : attachedHere.length > 0
                                ? 'border-[var(--border-strong)] bg-[var(--bg-panel)]/85 hover:border-[var(--tone-blue)]'
                                : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)]/70 hover:border-[var(--text-primary)]'
                          }`}
                      >
                        <span className="text-[9px] font-mono-tech text-[var(--text-primary)]">
                          {attachedHere.length > 0 ? attachedHere.length : '+'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Subtle Camera View Switcher (top-right inside canvas) */}
          {viewMode === '3d' && (
            <div className="absolute top-3 right-3 flex items-center gap-1 p-1 rounded-full glass-pill">
              {(['iso', 'top', 'front', 'side'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setCameraView(v)}
                  className={`px-2.5 py-1 rounded-full font-mono-tech text-[10px] uppercase cursor-pointer transition-colors ${cameraView === v
                    ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  {v}
                </button>
              ))}
            </div>
          )}

          {/* Single unobtrusive bottom-left hint / hover preview */}
          <div className="pointer-events-none absolute bottom-3 left-3 px-3 py-1.5 rounded-full glass-pill font-mono-tech text-[10px] text-[var(--text-secondary)]">
            {previewDelta ? (
              <span className="flex items-center gap-2">
                <span className="text-[var(--text-primary)] font-semibold">{previewDelta.name}</span>
                <span className={previewDelta.speed >= 0 ? 'text-[var(--tone-green)] font-semibold' : 'text-[var(--tone-red)] font-semibold'}>
                  SPD {previewDelta.speed >= 0 ? `+${previewDelta.speed}` : previewDelta.speed}
                </span>
                <span className="text-[var(--tone-amber)] font-semibold">
                  {previewDelta.weight >= 0 ? `+${previewDelta.weight}` : previewDelta.weight}kg
                </span>
              </span>
            ) : (
              <span>Click a part on left to equip • Drag onto slots • Orbit with mouse</span>
            )}
          </div>
        </main>

        {/* RIGHT INSPECTOR: BUILD & STYLE */}
        <aside
          className={`${mobilePane === 'stats' ? 'flex w-full' : 'hidden'
            } lg:flex lg:w-72 border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex-col min-h-0 min-w-0 overflow-hidden shrink-0`}
        >
          <div className="p-3 border-b border-[var(--border-subtle)]">
            <AnimatedTabs
              layoutId="workshop-right-tabs"
              activeId={rightTab}
              onChange={(id) => setRightTab(id as 'build' | 'style')}
              className="w-full grid grid-cols-2"
              tabs={[
                { id: 'build', label: 'Build', icon: <Sliders className="h-3 w-3" /> },
                { id: 'style', label: 'Style', icon: <Palette className="h-3 w-3" /> },
              ]}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3.5 space-y-4">
            {rightTab === 'build' ? (
              <>
                {selectedComponent && selectedDef && (
                  <div className="rounded-xl border border-[#3B82F6]/40 bg-[#3B82F6]/10 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--tone-blue)] truncate">{selectedDef.name}</span>
                      <button
                        onClick={() => setSelectedInstanceId(null)}
                        className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() =>
                          updateComponent(selectedComponent.instanceId, {
                            rotation: (selectedComponent.rotation + 45) % 360,
                          })
                        }
                        className="flex-1 h-7 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] flex items-center justify-center gap-1 cursor-pointer hover:border-[var(--border-strong)]"
                      >
                        <RotateCw className="h-3 w-3" /> Rotate (R)
                      </button>
                      <button
                        onClick={() => {
                          removeComponent(selectedComponent.instanceId);
                          setSelectedInstanceId(null);
                        }}
                        className="h-7 px-2.5 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/35 text-[var(--tone-red)] text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:bg-[#EF4444]/25"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    onClick={() => setSymmetryMode((s) => !s)}
                    className={`h-8 px-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-colors ${symmetryMode ? 'border-[#648CFF]/70 bg-[#648CFF]/14 text-[var(--tone-blue)] font-medium' : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                  >
                    <span>Mirror L/R</span>
                    <FlipHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setShowGrid((g) => !g)}
                    className={`h-8 px-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-colors ${showGrid ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium' : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                  >
                    <span>Bench Mat</span>
                    <Grid className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] font-mono-tech text-xs">
                  <span className="text-[var(--text-secondary)]">POWER SCORE</span>
                  <span className="font-bold text-[var(--tone-lime)]">{activeRobot.stats.performanceScore} PTS</span>
                </div>

                <RobotRadarChart stats={activeRobot.stats} primaryColor="var(--tone-lime)" size={160} />

                <div className="space-y-2.5">
                  <StatBar label="Speed" value={activeRobot.stats.speed} accent="#3B82F6" />
                  <StatBar label="Durability" value={activeRobot.stats.durability} accent="#64748B" />
                  <StatBar label="Stability" value={activeRobot.stats.stability} accent="#D97706" />
                  <StatBar label="Sensor" value={activeRobot.stats.sensorRange} max={450} unit="px" accent="#0284C7" />
                  <StatBar label="Battery" value={activeRobot.stats.batteryCapacity} max={600} unit=" mAh" accent="#16A34A" />
                  <div className="flex justify-between text-[11px] font-mono-tech text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
                    <span>Total Mass</span>
                    <span className="text-[var(--text-primary)]">{activeRobot.stats.weight} kg</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-2">Presets</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {APPEARANCE_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        onClick={() => updateAppearance(preset.appearance)}
                        className="text-left p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: preset.appearance.primaryColor }} />
                          <span className="text-[11px] font-medium truncate">{preset.name}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {[
                  { label: 'Body Color', list: COLOR_SWATCHES, current: activeRobot.appearance.primaryColor, key: 'primaryColor' },
                  { label: 'Trim Color', list: COLOR_SWATCHES, current: activeRobot.appearance.secondaryColor, key: 'secondaryColor' },
                  { label: 'Optics LED', list: LED_SWATCHES, current: activeRobot.appearance.ledColor, key: 'ledColor' },
                ].map((row) => (
                  <div key={row.key}>
                    <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">{row.label}</div>
                    <div className="flex flex-wrap gap-2">
                      {row.list.map((c) => (
                        <button
                          key={c}
                          onClick={() => updateAppearance({ [row.key]: c })}
                          style={{ backgroundColor: c }}
                          className={`h-5 w-5 rounded-full border cursor-pointer transition-transform ${row.current === c ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-secondary)] scale-110 border-transparent' : 'border-[var(--border-strong)]'
                            }`}
                        />
                      ))}
                    </div>
                  </div>
                ))}

                <div>
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">Optics</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {EYE_STYLES.map((eye) => (
                      <button
                        key={eye.id}
                        onClick={() => updateAppearance({ eyeStyle: eye.id })}
                        className={`px-2 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${activeRobot.appearance.eyeStyle === eye.id
                          ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                      >
                        {eye.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">Surface Finish</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SKIN_STYLES.map((sk) => (
                      <button
                        key={sk.id}
                        onClick={() => updateAppearance({ skin: sk.id })}
                        className={`px-2 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${activeRobot.appearance.skin === sk.id
                          ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                      >
                        {sk.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">Accessory</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ACCESSORIES.map((acc) => (
                      <button
                        key={acc.id}
                        onClick={() => updateAppearance({ accessory: acc.id })}
                        className={`px-2 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${activeRobot.appearance.accessory === acc.id
                          ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                      >
                        {acc.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ₹99 Premium Parts Pack Modal */}
      {showPremiumModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 light:bg-slate-900/40 backdrop-blur-[6px] p-4"
          onClick={() => setShowPremiumModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 sm:p-6 flex flex-col gap-5 min-h-0 flex-1">
              <div className="flex items-start justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-lg font-display font-semibold tracking-tight text-[var(--text-primary)]">
                    Apex Parts Pack
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    10 animated hardware modules across chassis, drive, sensors, weapons, and cores.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPremiumModal(false)}
                  aria-label="Close"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5 scrollbar-sleek">
                {premiumCatalog.map((part) => {
                  const catLabel =
                    part.category === 'body'
                      ? 'Chassis'
                      : part.category === 'movement'
                        ? 'Drive'
                        : part.category === 'sensor'
                          ? 'Sensor'
                          : part.category === 'weapon'
                            ? 'Weapon'
                            : 'Core';
                  return (
                    <div
                      key={part.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] min-w-0 overflow-hidden transition-colors"
                    >
                      <div className="shrink-0 w-[36px] h-[36px] rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                        <ComponentThumbnailSvg component={part} size={32} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {part.name}
                          </span>
                          <span className="text-[9px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)] shrink-0">
                            {catLabel}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-tech text-[var(--text-secondary)] truncate mt-0.5">
                          {part.statsSummary}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)] shrink-0">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-xl font-display font-semibold text-[var(--text-primary)]">
                    ₹{PREMIUM_PARTS_PACK_PRICE_INR}
                  </span>
                  <span className="text-[11px] font-mono-tech text-[var(--text-secondary)]">
                    One-time · Secured by Razorpay
                  </span>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={purchasingApex}
                  onClick={handlePurchaseApexPack}
                >
                  {purchasingApex ? 'Processing...' : 'Unlock Pack'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
