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
  Sparkles,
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
  PlacedComponent,
  RobotAppearance,
} from '@doombot/shared';
import { useRobotStore } from '../store/robotStore';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Robot3DViewport } from '../components/Robot3DViewport';
import { ComponentThumbnailSvg } from '../components/ComponentThumbnailSvg';
import { RobotRadarChart } from '../components/RobotRadarChart';
import { AnimatedTabs, Button, StatBar } from '../components/ui/Primitives';
import { AiRobotBuilderModal } from '../components/AiRobotBuilderModal';
import { soundEngine } from '../utils/sound';

const CATEGORY_TABS: { id: 'all' | ComponentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'weapon', label: 'Weapons' },
  { id: 'body', label: 'Body' },
  { id: 'movement', label: 'Drive' },
  { id: 'sensor', label: 'Sensor' },
  { id: 'additional', label: 'Extra' },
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
  const [category, setCategory] = useState<'all' | ComponentCategory>('all');
  const [search, setSearch] = useState('');
  const [aiBuilderOpen, setAiBuilderOpen] = useState(false);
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
        createNewDraft('Prototype Mk-I').catch(() => {});
      }
    });
    return () => {
      const st = useRobotStore.getState();
      if (st.activeRobot && st.dirtyIds.includes(st.activeRobot.id)) {
        st.saveActiveRobot().catch(() => {});
      }
    };
  }, []);

  // Auto-save Workshop edits cleanly so Battle Arena & Multiplayer stay synced
  useEffect(() => {
    if (!activeRobot || !dirtyIds.includes(activeRobot.id)) return;
    const t = setTimeout(() => {
      useRobotStore.getState().saveActiveRobot().catch(() => {});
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

  const filteredCatalog = useMemo(() => {
    return COMPONENT_CATALOG.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return c.name.toLowerCase().includes(q) || c.statsSummary.toLowerCase().includes(q);
      }
      return true;
    });
  }, [category, search]);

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

  const quickAttach = (comp: ComponentDefinition) => {
    if (!activeRobot) return;
    if (comp.category === 'body') {
      setChassisType(comp.id);
      soundEngine.playSnap();
      return;
    }
    const compatibleSlots = attachmentPoints.filter((s) => comp.acceptedSlots.includes(s.slotType));
    const emptyFirst = compatibleSlots.find(
      (s) => activeRobot.components.filter((c) => c.slotId === s.id).length < (s.maxCount || 1)
    );
    const target = emptyFirst || compatibleSlots[0];
    if (target) attachComponentToSlot(comp, target);
  };

  const handleSave = async () => {
    if (!activeRobot) return;
    try {
      await saveActiveRobot();
      soundEngine.playSuccess();
      addToast({ title: 'Robot saved', variant: 'success' });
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
      <header className="h-12 px-3 rounded-[22px] glass-pill flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={activeRobot.id}
            onChange={(e) => {
              const found = robots.find((r) => r.id === e.target.value);
              if (found) selectRobot(found);
            }}
            className="h-8 px-3 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs font-medium max-w-[140px] cursor-pointer focus:outline-none"
            aria-label="Select robot"
          >
            {robots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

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
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-all ${
              viewMode === '3d' ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Box className="h-3.5 w-3.5" /> 3D
          </button>
          <button
            onClick={() => setViewMode('2d')}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-all ${
              viewMode === '2d' ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Grid className="h-3.5 w-3.5" /> 2D
          </button>

          <div className="h-4 w-px bg-[var(--border-subtle)] mx-1" />

          <button
            onClick={() => setExplodedView((v) => !v)}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${
              explodedView ? 'bg-[#60A5FA]/20 text-[#3B82F6] border border-[#60A5FA]/40' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Exploded CAD View"
          >
            <Expand className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Explode</span>
          </button>
          <button
            onClick={() => setPoweredOn((p) => !p)}
            className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${
              poweredOn ? 'bg-[#22C55E]/15 text-[#16A34A] dark:text-[#4ADE80] border border-[#22C55E]/35' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Toggle Test Bench Power"
          >
            <Power className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{poweredOn ? 'Power ON' : 'Standby'}</span>
          </button>
          <button
            onClick={() => setShowCones((s) => !s)}
            className={`h-8 w-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              showCones ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
            }`}
            title="Sensor Cones"
          >
            <Radar className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setTurntable((t) => !t)}
            className={`h-8 w-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              turntable ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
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
            variant="secondary"
            size="sm"
            onClick={() => setAiBuilderOpen(true)}
            title="Generate a robot build with AI"
          >
            <Sparkles className="h-3.5 w-3.5" /> <span className="hidden sm:inline">AI Build</span>
          </Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving' : 'Save'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await saveActiveRobot().catch(() => {});
              navigate('/app/studio');
            }}
          >
            <Code2 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Code</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await saveActiveRobot().catch(() => {});
              navigate('/app/arena');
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
            className={`flex-1 py-2 font-medium capitalize cursor-pointer ${
              mobilePane === p ? 'text-[var(--tone-lime)] border-b-2 border-[var(--tone-lime)]' : 'text-[var(--text-secondary)]'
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
          className={`${
            mobilePane === 'parts' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-72 border-r border-[var(--border-subtle)] bg-transparent flex-col min-h-0 shrink-0`}
        >
          <div className="p-3 space-y-2 border-b border-[var(--border-subtle)]">
            <AnimatedTabs
              layoutId="workshop-left-tabs"
              activeId={leftTab}
              onChange={(id) => setLeftTab(id as 'parts' | 'layers')}
              className="w-full grid grid-cols-2"
              tabs={[
                { id: 'parts', label: `Parts (${COMPONENT_CATALOG.length})` },
                { id: 'layers', label: `Mounted (${activeRobot.components.length})` },
              ]}
            />
            {leftTab === 'parts' && (
              <>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter hardware..."
                    className="w-full h-7.5 pl-8 pr-3 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-sky)]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-1">
                  {CATEGORY_TABS.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setCategory(t.id)}
                      className={`px-2 py-1 rounded-full text-[11px] font-medium cursor-pointer text-center truncate transition-colors ${
                        category === t.id
                          ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] shadow-xs'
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

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {leftTab === 'parts' ? (
              filteredCatalog.map((comp) => {
                const unlocked = (user?.level || 1) >= comp.unlockLevel || user?.unlockedComponents?.includes(comp.id);
                const isActiveBody = comp.category === 'body' && activeRobot.chassisType === comp.id;
                return (
                  <div
                    key={comp.id}
                    draggable={unlocked}
                    onMouseEnter={() => setHoveredPart(comp)}
                    onMouseLeave={() => setHoveredPart(null)}
                    onDragStart={() => setDraggingComp(comp)}
                    onDragEnd={() => {
                      setDraggingComp(null);
                      setHoveredSlotId(null);
                    }}
                    onClick={() => unlocked && quickAttach(comp)}
                    className={`rounded-xl border p-2.5 flex items-center gap-2.5 transition-all duration-150 ${
                      !unlocked
                        ? 'opacity-40 cursor-not-allowed border-transparent'
                        : isActiveBody
                          ? 'border-[#648CFF]/70 bg-[#648CFF]/12 cursor-pointer shadow-xs'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer'
                    }`}
                  >
                    <ComponentThumbnailSvg component={comp} size={34} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs truncate font-medium">{comp.name}</span>
                        {!unlocked ? (
                          <Lock className="h-3 w-3 text-[var(--text-secondary)] shrink-0" />
                        ) : isActiveBody ? (
                          <Check className="h-3.5 w-3.5 text-[var(--tone-lime)] shrink-0" />
                        ) : (
                          <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] shrink-0">
                            {comp.weight}kg
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)] truncate">
                        {comp.statsSummary}
                      </div>
                    </div>
                  </div>
                );
              })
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
                                className={`px-2 py-1.5 rounded-md flex items-center justify-between gap-2 cursor-pointer ${
                                  selected ? 'bg-[#3B82F6]/15 text-[var(--tone-blue)] font-medium' : 'hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
          className={`${
            mobilePane === 'canvas' ? 'flex' : 'hidden'
          } lg:flex flex-1 relative min-w-0 min-h-0 bg-[#E8EEF7] dark:bg-[#08080A] transition-colors duration-200 overflow-hidden`}
        >
          {viewMode === '3d' ? (
            <Robot3DViewport
              chassisType={activeRobot.chassisType}
              components={activeRobot.components}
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
                        className={`pointer-events-auto absolute h-8 w-8 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer ${
                          isHovered && isCompatible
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
                  className={`px-2.5 py-1 rounded-full font-mono-tech text-[10px] uppercase cursor-pointer transition-colors ${
                    cameraView === v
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
          className={`${
            mobilePane === 'stats' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-72 border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex-col min-h-0 shrink-0`}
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

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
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
                    className={`h-8 px-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-colors ${
                      symmetryMode ? 'border-[#648CFF]/70 bg-[#648CFF]/14 text-[var(--tone-blue)] font-medium' : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span>Mirror L/R</span>
                    <FlipHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setShowGrid((g) => !g)}
                    className={`h-8 px-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-colors ${
                      showGrid ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium' : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                          className={`h-5 w-5 rounded-full border cursor-pointer transition-transform ${
                            row.current === c ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-secondary)] scale-110 border-transparent' : 'border-[var(--border-strong)]'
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
                        className={`px-2 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${
                          activeRobot.appearance.eyeStyle === eye.id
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
                        className={`px-2 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${
                          activeRobot.appearance.skin === sk.id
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
                        className={`px-2 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${
                          activeRobot.appearance.accessory === acc.id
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

      <AiRobotBuilderModal open={aiBuilderOpen} onClose={() => setAiBuilderOpen(false)} />
    </div>
  );
};
