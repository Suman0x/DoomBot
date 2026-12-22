import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as Blockly from 'blockly';
import {
  Play,
  Pause,
  RotateCcw,
  StepForward,
  Save,
  CheckCircle2,
  AlertCircle,
  Terminal,
  Bot,
  Swords,
  Code2,
  Copy,
  Check,
  Shield,
  Zap,
  ChevronDown,
  Lightbulb,
  BookOpen,
  AlertTriangle,
  Undo2,
  Crosshair,
} from 'lucide-react';
import {
  CompiledRobotProgram,
  resolveRobotAbility,
  resolveRobotWeapon,
} from '@doombot/shared';
import {
  DOOMBOT_BLOCKLY_THEME,
  DOOMBOT_TOOLBOX,
  registerDoomBotBlocks,
} from '../robot-engine/blocklyDefinitions';
import { compileBlocklyWorkspace } from '../robot-engine/compiler';
import { generateReadableCode } from '../robot-engine/codePreview';
import { buildWorkspaceFromDescription, STUDIO_PRESETS, STUDIO_SNIPPETS, StudioSnippetTemplate } from '../robot-engine/nlToBlocks';
import { api } from '../services/api';
import { PreviewTelemetry, StudioPreviewCanvas } from '../components/StudioPreviewCanvas';
import { STUDIO_ONBOARDING_KEY, StudioOnboardingModal, StudioUserManualModal } from '../components/StudioUserManualModal';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Button, Panel } from '../components/ui/Primitives';
import { AiAssistantPanel } from '../components/AiAssistantPanel';
import { TelemetrySparkline } from '../components/TelemetrySparkline';
import { soundEngine } from '../utils/sound';

type InspectorTab = 'preview' | 'code' | 'loadout';

export const ProgrammingStudioPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    robots,
    activeRobot,
    dirtyIds,
    revision,
    fetchMyRobots,
    selectRobot,
    createNewDraft,
    applyProgram,
    saveActiveRobot,
    saving,
  } = useRobotStore();
  const { addToast, showStudioHints } = useUiStore();

  const blocklyDivRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const suppressChangeRef = useRef(false);
  const undoSnapshotRef = useRef<Record<string, unknown> | null>(null);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('preview');
  const [mobilePane, setMobilePane] = useState<'blocks' | 'inspector'>('blocks');
  const [rightPaneWidth, setRightPaneWidth] = useState(385);

  const [compileErrors, setCompileErrors] = useState<string[]>([]);
  const [compileWarnings, setCompileWarnings] = useState<string[]>([]);
  const [canUndoReplace, setCanUndoReplace] = useState(false);
  const [logs, setLogs] = useState<string[]>(['Studio ready. Snap blocks inside an Event hat and press Run [Ctrl+Enter].']);
  const [compiledProgram, setCompiledProgram] = useState<CompiledRobotProgram | null>(null);

  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    if (typeof window === 'undefined' || !useUiStore.getState().showStudioHints) return false;
    try {
      return localStorage.getItem(STUDIO_ONBOARDING_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [manualOpen, setManualOpen] = useState(false);

  const [nlBarOpen, setNlBarOpen] = useState(false);
  const [nlPrompt, setNlPrompt] = useState('');
  const [nlLoading, setNlLoading] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [aiAnalysisLoading, setAiAnalysisLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<{
    explanation: string;
    tips: string[];
    improvedPrompt?: string;
    improvedSummary?: string;
    source: string;
  } | null>(null);

  const [previewRunning, setPreviewRunning] = useState(false);
  const [previewHasDummy, setPreviewHasDummy] = useState(true);
  const [previewSelfHp, setPreviewSelfHp] = useState(100);
  const [previewResetToken, setPreviewResetToken] = useState(0);
  const [previewStepSignal, setPreviewStepSignal] = useState(0);
  const [splitTelemetry, setSplitTelemetry] = useState<PreviewTelemetry | null>(null);
  const [splitVelHistory, setSplitVelHistory] = useState<number[]>([]);

  const equippedWeapon = useMemo(
    () => resolveRobotWeapon(activeRobot?.chassisType, activeRobot?.components),
    [activeRobot?.chassisType, activeRobot?.components]
  );
  const equippedAbility = useMemo(
    () => resolveRobotAbility(activeRobot?.chassisType, activeRobot?.components),
    [activeRobot?.chassisType, activeRobot?.components]
  );
  const readableCode = useMemo(
    () =>
      compiledProgram
        ? generateReadableCode(compiledProgram, activeRobot?.name || 'DoomBot')
        : '// Waiting for compiled blocks...',
    [compiledProgram, activeRobot?.name]
  );

  const appendLog = (line: string) => {
    setLogs((prev) => [...prev.slice(-45), `[${new Date().toLocaleTimeString()}] ${line}`]);
  };

  const compileCurrent = (silent = false) => {
    const ws = workspaceRef.current;
    if (!ws) return null;
    const { compiled, errors, warnings } = compileBlocklyWorkspace(ws, {
      weaponRangePx: equippedWeapon.rangePx,
    });
    setCompileErrors(errors);
    setCompileWarnings(warnings);
    setCompiledProgram(compiled);
    const workspaceJson = Blockly.serialization.workspaces.save(ws) as Record<string, unknown>;
    applyProgram(workspaceJson, compiled);
    if (!silent) {
      if (errors.length === 0) {
        soundEngine.playCompile();
        appendLog(`Compiled ${compiled.blockCount} blocks (${compiled.onStart.length} root nodes).`);
      } else {
        appendLog(`Compile note: ${errors[0]}`);
      }
    }
    return compiled;
  };

  const compileRef = useRef(compileCurrent);
  compileRef.current = compileCurrent;

  // Fetch initial robots & auto-save unsaved program edits on unmount
  useEffect(() => {
    fetchMyRobots().then((list) => {
      const { lastFetchFailed, fetchError } = useRobotStore.getState();
      if (lastFetchFailed) {
        addToast({ title: fetchError || 'Could not load robots', variant: 'error' });
        return;
      }
      if (list.length === 0) createNewDraft('Prototype Mk-I').catch(() => {});
    });
    return () => {
      const st = useRobotStore.getState();
      if (st.activeRobot && st.dirtyIds.includes(st.activeRobot.id)) {
        st.saveActiveRobot().catch(() => {});
      }
    };
  }, []);

  // Debounced auto-save to backend whenever program edits settle
  useEffect(() => {
    if (!activeRobot || !dirtyIds.includes(activeRobot.id)) return;
    const t = setTimeout(() => {
      useRobotStore.getState().saveActiveRobot().catch(() => {});
    }, 900);
    return () => clearTimeout(t);
  }, [activeRobot?.id, revision, dirtyIds]);

  // Inject Blockly once and auto-compile on non-UI block edits
  useEffect(() => {
    registerDoomBotBlocks();
    if (!blocklyDivRef.current) return;

    const ws = Blockly.inject(blocklyDivRef.current, {
      toolbox: DOOMBOT_TOOLBOX,
      theme: DOOMBOT_BLOCKLY_THEME,
      grid: { spacing: 24, length: 3, colour: '#242A35', snap: true },
      zoom: { controls: true, wheel: true, startScale: 0.92, maxScale: 1.6, minScale: 0.5 },
      trashcan: true,
    });
    workspaceRef.current = ws;

    let compileDebounce: number | null = null;
    const onChange = (e: Blockly.Events.Abstract) => {
      if (suppressChangeRef.current || e.isUiEvent) return;
      if (compileDebounce) window.clearTimeout(compileDebounce);
      compileDebounce = window.setTimeout(() => {
        compileRef.current(true);
      }, 260);
    };
    ws.addChangeListener(onChange);

    const handleResize = () => Blockly.svgResize(ws);
    window.addEventListener('resize', handleResize);

    return () => {
      if (compileDebounce) window.clearTimeout(compileDebounce);
      window.removeEventListener('resize', handleResize);
      ws.dispose();
      workspaceRef.current = null;
    };
  }, []);

  // Resize Blockly whenever right pane or mobile pane changes
  useEffect(() => {
    if (workspaceRef.current) {
      const id = window.setTimeout(() => workspaceRef.current && Blockly.svgResize(workspaceRef.current), 40);
      return () => window.clearTimeout(id);
    }
  }, [rightPaneWidth, inspectorTab, nlBarOpen, mobilePane]);

  // Load workspace whenever active robot switches
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws || !activeRobot) return;
    suppressChangeRef.current = true;
    ws.clear();
    const json = activeRobot.program?.workspaceJson;
    if (json && Object.keys(json).length > 0) {
      try {
        Blockly.serialization.workspaces.load(json, ws);
      } catch {
        Blockly.serialization.workspaces.load(STUDIO_PRESETS[0].json, ws);
      }
    } else {
      Blockly.serialization.workspaces.load(STUDIO_PRESETS[0].json, ws);
    }
    suppressChangeRef.current = false;
    compileCurrent(true);
  }, [activeRobot?.id]);

  const runLivePreview = () => {
    const compiled = compileCurrent(false);
    if (!compiled) return;
    setInspectorTab('preview');
    setPreviewResetToken((t) => t + 1);
    setPreviewRunning(true);
  };

  const handleSave = async () => {
    const compiled = compileCurrent(false);
    if (!compiled || !activeRobot) return;
    try {
      await saveActiveRobot();
      addToast({ title: 'Program compiled & saved', description: `${activeRobot.name} synced.`, variant: 'success' });
    } catch {
      addToast({ title: 'Could not save program', variant: 'error' });
    }
  };

  const stepPreviewOnce = () => {
    setInspectorTab('preview');
    setPreviewRunning(false);
    setPreviewStepSignal((s) => s + 1);
  };

  const loadWorkspaceJson = (json: Record<string, unknown>, label: string, recordUndo = true) => {
    const ws = workspaceRef.current;
    if (!ws) return;
    if (recordUndo && ws.getAllBlocks(false).length > 0) {
      undoSnapshotRef.current = Blockly.serialization.workspaces.save(ws) as Record<string, unknown>;
      setCanUndoReplace(true);
    }
    setPreviewRunning(false);
    ws.highlightBlock(null);
    suppressChangeRef.current = true;
    ws.clear();
    Blockly.serialization.workspaces.load(json, ws);
    suppressChangeRef.current = false;
    compileCurrent(false);
    appendLog(`Loaded: ${label}`);
  };

  const handleUndoReplace = () => {
    if (!undoSnapshotRef.current) return;
    const snap = undoSnapshotRef.current;
    undoSnapshotRef.current = null;
    setCanUndoReplace(false);
    loadWorkspaceJson(snap, 'Restored previous blocks', false);
    addToast({ title: 'Restored previous blocks', variant: 'default' });
  };

  const appendSnippet = (snippet: StudioSnippetTemplate) => {
    const ws = workspaceRef.current;
    if (!ws) return;
    const raw = Blockly.serialization.workspaces.save(ws) as {
      blocks?: { languageVersion?: number; blocks?: any[] };
    };
    const rootList = raw?.blocks?.blocks ? [...raw.blocks.blocks] : [];
    const newBlock = snippet.buildBlock(equippedWeapon.rangePx);

    if (snippet.attachTo === 'obstacle') {
      const hasObs = rootList.some((b) => b.type === 'doombot_when_obstacle');
      if (hasObs) {
        addToast({ title: 'Wall dodge already present', description: 'Check your "when obstacle detected" stack.', variant: 'default' });
        return;
      }
      rootList.push(newBlock);
    } else {
      const startNode = rootList.find((b) => b.type === 'doombot_when_start');
      if (!startNode) {
        rootList.push(newBlock);
      } else {
        // Walk to inner forever DO branch, or append to startNode tail
        let cur: any = startNode.next?.block;
        let attached = false;
        while (cur) {
          if (cur.type === 'doombot_forever') {
            if (!cur.inputs) cur.inputs = {};
            if (!cur.inputs.DO?.block) {
              cur.inputs.DO = { block: newBlock };
            } else {
              let tail = cur.inputs.DO.block;
              while (tail.next?.block) tail = tail.next.block;
              tail.next = { block: newBlock };
            }
            attached = true;
            break;
          }
          cur = cur.next?.block;
        }
        if (!attached) {
          let tail = startNode;
          while (tail.next?.block) tail = tail.next.block;
          tail.next = { block: newBlock };
        }
      }
    }

    loadWorkspaceJson(
      { blocks: { languageVersion: raw?.blocks?.languageVersion ?? 0, blocks: rootList } },
      `Added ${snippet.label}`,
      true
    );
    addToast({ title: `Inserted ${snippet.label.replace('+ ', '')}`, description: snippet.desc, variant: 'success' });
  };

  const handleGenerateFromPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawPrompt = nlPrompt.trim();
    if (!rawPrompt || nlLoading) return;
    setNlLoading(true);
    try {
      let promptToBuild = rawPrompt;
      let aiLabel = '';
      try {
        const { data } = await api.post('/studio/nl-to-blocks', {
          prompt: rawPrompt,
          robotId: activeRobot?.id,
        });
        if (data?.normalizedPrompt) promptToBuild = data.normalizedPrompt;
        if (data?.source === 'gemini' && data?.summary) aiLabel = ` (Gemini: ${data.summary})`;
      } catch {
        // Offline or unauthenticated fallback uses local deterministic parser cleanly
      }
      const { summary, workspaceJson } = buildWorkspaceFromDescription(promptToBuild);
      loadWorkspaceJson(workspaceJson, `${summary}${aiLabel}`);
      addToast({ title: 'Blocks generated', description: `${summary}${aiLabel}`, variant: 'success' });
      setNlBarOpen(false);
    } finally {
      setNlLoading(false);
    }
  };

  // Studio keyboard shortcuts: Ctrl+S (Save), Ctrl+Enter (Run Preview), F8 (Step Debugger)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runLivePreview();
      } else if (e.key === 'F8') {
        e.preventDefault();
        stepPreviewOnce();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const startColResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightPaneWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(520, Math.max(300, startW + (startX - ev.clientX)));
      setRightPaneWidth(next);
      if (workspaceRef.current) Blockly.svgResize(workspaceRef.current);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isUnsaved = Boolean(activeRobot && dirtyIds.includes(activeRobot.id));

  return (
    <div className="flex flex-col h-full overflow-hidden px-3 pb-3 gap-2.5">
      {/* STREAMLINED FLOATING IDE BAR */}
      <div className="h-12 px-3 rounded-[22px] glass-pill flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={activeRobot?.id || ''}
            onChange={(e) => {
              const bot = robots.find((r) => r.id === e.target.value);
              if (bot) selectRobot(bot);
            }}
            className="h-8 px-3 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs font-medium max-w-[145px] cursor-pointer focus:outline-none"
            aria-label="Select robot"
          >
            {robots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <div className="relative flex items-center">
            <select
              value=""
              onChange={(e) => {
                const tpl = STUDIO_PRESETS.find((t) => t.id === e.target.value);
                if (tpl) {
                  loadWorkspaceJson(tpl.json, `${tpl.name} (${tpl.tag})`);
                  addToast({ title: `Loaded preset: ${tpl.name}`, description: tpl.desc, variant: 'default' });
                }
              }}
              className="h-8 pl-3 pr-7 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[#60A5FA] text-xs cursor-pointer appearance-none focus:outline-none"
              aria-label="Load behavior preset"
            >
              <option value="" disabled>
                Load AI Preset...
              </option>
              {STUDIO_PRESETS.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.tag})
                </option>
              ))}
            </select>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)] pointer-events-none -ml-5 mr-1.5" />
          </div>

          <button
            onClick={() => setNlBarOpen((o) => !o)}
            className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              nlBarOpen
                ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Describe behavior in plain English to generate blocks"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Text to Blocks</span>
          </button>

          {canUndoReplace && (
            <button
              onClick={handleUndoReplace}
              className="h-8 px-2.5 rounded-full border border-[#FBBF24]/45 bg-[#FBBF24]/10 text-[#FBBF24] text-xs font-medium flex items-center gap-1 cursor-pointer"
              title="Restore blocks replaced by preset or Text-to-Blocks"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {compileErrors.length > 0 ? (
            <span
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ED6A60]/10 border border-[#ED6A60]/35 text-[#ED6A60] font-mono-tech text-[10px]"
              title={compileErrors[0]}
            >
              <AlertCircle className="h-3 w-3" /> Check Hat Block
            </span>
          ) : compileWarnings.length > 0 ? (
            <span
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FBBF24]/10 border border-[#FBBF24]/30 text-[#D97706] dark:text-[#FBBF24] font-mono-tech text-[10px]"
              title={compileWarnings.join(' | ')}
            >
              <AlertTriangle className="h-3 w-3" /> {compileWarnings.length} Warning
            </span>
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#16A34A] dark:text-[#4ADE80] font-mono-tech text-[10px]">
              <CheckCircle2 className="h-3 w-3" /> {compiledProgram?.blockCount || 0} blocks
            </span>
          )}

          <button
            onClick={() => setManualOpen(true)}
            className="h-8 px-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[#648CFF]/50 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Open Studio Coding Guide & User Manual"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#648CFF]" />
            <span className="hidden md:inline">Manual</span>
          </button>

          <Button variant="secondary" size="sm" onClick={runLivePreview} title="Run live test preview [Ctrl+Enter]">
            <Play className="h-3.5 w-3.5 text-[#22C55E]" /> Test Run
          </Button>

          <Button variant="outline" size="sm" onClick={() => setAssistantOpen(true)} className="hidden sm:inline-flex">
            <Bot className="h-3.5 w-3.5 text-[#3B82F6]" /> Coach
          </Button>

          <Button
            variant="secondary"
            size="sm"
            loading={saving}
            onClick={handleSave}
            title="Compile & save [Ctrl+S]"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{saving ? 'Saving' : isUnsaved ? 'Save*' : 'Saved'}</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={async () => {
              await handleSave();
              navigate('/app/arena');
            }}
          >
            <Swords className="h-3.5 w-3.5" /> Battle Arena
          </Button>
        </div>
      </div>

      {/* INLINE TEXT-TO-BLOCKS PROMPT BAR */}
      {nlBarOpen && (
        <form
          onSubmit={handleGenerateFromPrompt}
          className="px-4 py-2 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex flex-wrap items-center gap-2 shrink-0 shadow-sm"
        >
          <Terminal className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8] shrink-0" />
          <input
            type="text"
            value={nlPrompt}
            onChange={(e) => setNlPrompt(e.target.value)}
            placeholder='Describe your bot: e.g. "Circle strafe enemy right, fire within 210px, use ability when HP below 45%"'
            className="flex-1 min-w-[240px] h-8 px-3.5 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] focus:border-[#38BDF8] text-xs focus:outline-none"
            autoFocus
          />
          <div className="flex items-center gap-1.5">
            {['Chase & fire at 170px', 'Circle strafe & dash', 'Hold center for Sumo'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setNlPrompt(chip)}
                className="hidden lg:inline px-2.5 py-1 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {chip}
              </button>
            ))}
            <Button type="submit" variant="primary" size="sm" loading={nlLoading}>
              Generate Blocks
            </Button>
          </div>
        </form>
      )}

      {/* MOBILE PANE SWITCHER */}
      <div className="lg:hidden flex border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-xs shrink-0">
        {(
          [
            { id: 'blocks', label: 'Blockly Workspace' },
            { id: 'inspector', label: 'Preview, Code & Loadout' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            onClick={() => setMobilePane(p.id)}
            className={`flex-1 py-2 font-medium cursor-pointer ${
              mobilePane === p.id
                ? 'text-[var(--accent-lime)] border-b-2 border-[var(--accent-lime)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* MAIN STUDIO SPLIT */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] shadow-[var(--shadow-card)]">
        {/* MAXIMIZED BLOCKLY WORKSPACE */}
        <div className={`flex-1 relative min-h-[300px] ${mobilePane === 'blocks' ? 'flex' : 'hidden lg:flex'}`}>
          <div ref={blocklyDivRef} className="absolute inset-0" />
        </div>

        {/* DRAGGABLE SPLITTER */}
        <div
          onMouseDown={startColResize}
          title="Drag to resize Inspector"
          className="hidden lg:block w-1.5 bg-[var(--border-subtle)]/40 hover:bg-[#60A5FA] cursor-col-resize transition-colors shrink-0"
        />

        {/* CLEAN 3-TAB RIGHT INSPECTOR */}
        <aside
          style={{ width: typeof window !== 'undefined' && window.innerWidth >= 1024 ? `${rightPaneWidth}px` : undefined }}
          className={`w-full border-t lg:border-t-0 border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex-col min-h-0 shrink-0 ${
            mobilePane === 'inspector' ? 'flex flex-1' : 'hidden lg:flex'
          }`}
        >
          {/* Inspector Tabs */}
          <div className="px-3 pt-2.5 pb-2 border-b border-[var(--border-subtle)] flex items-center gap-1 shrink-0">
            {(
              [
                { id: 'preview', label: 'Preview & Step', icon: Play },
                { id: 'code', label: 'Live Code', icon: Code2 },
                { id: 'loadout', label: 'Loadout & Logs', icon: Terminal },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setInspectorTab(t.id)}
                  className={`flex-1 h-7 px-2 rounded-full text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    inspectorTab === t.id
                      ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
            {inspectorTab === 'preview' && (
              <>
                {(compileErrors.length > 0 || compileWarnings.length > 0) && (
                  <div className="rounded-xl border border-[#FBBF24]/35 bg-[#FBBF24]/10 px-2.5 py-2 text-[11px] text-[#FDE68A] flex items-start gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#FBBF24] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {compileErrors[0] && <div className="text-[#FCA5A5] font-medium">{compileErrors[0]}</div>}
                      {compileWarnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  </div>
                )}

                <Panel className="p-2.5 space-y-2.5 bg-[var(--bg-panel)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--tone-lime)]">
                      2D Test Arena (1350×780)
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant={previewRunning ? 'secondary' : 'primary'}
                        size="sm"
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() => (previewRunning ? setPreviewRunning(false) : runLivePreview())}
                      >
                        {previewRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {previewRunning ? 'Pause' : 'Run'}
                      </Button>
                      <button
                        type="button"
                        onClick={stepPreviewOnce}
                        title="Step 1 tick on 2D Canvas [F8]"
                        className="h-7 px-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[#648CFF]/50 text-[10px] font-mono-tech flex items-center gap-1 cursor-pointer"
                      >
                        <StepForward className="h-3 w-3" /> F8
                      </button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => {
                          setPreviewRunning(false);
                          setPreviewResetToken((t) => t + 1);
                          setSplitVelHistory([]);
                          workspaceRef.current?.highlightBlock(null);
                        }}
                        title="Reset Preview"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>

                  {/* Equipped Hardware & Range Match Bar */}
                  <div className="flex items-center justify-between text-[10px] font-mono-tech px-2 py-1 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <span className="truncate">
                      <strong className="text-[#FBBF24]">{equippedWeapon.label}</strong> ({equippedWeapon.rangePx}px)
                    </span>
                    <span className="truncate text-[#38BDF8]">{equippedAbility.label}</span>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-secondary)] flex items-center gap-1">
                      <Crosshair className="h-3 w-3 text-[#F87171]" /> Drag Target Dummy
                    </span>
                    <div className="flex rounded border border-[var(--border-subtle)] overflow-hidden text-[10px]">
                      <button
                        type="button"
                        onClick={() => setPreviewHasDummy(true)}
                        className={`px-2 py-0.5 cursor-pointer ${
                          previewHasDummy ? 'bg-[#EF4444]/15 text-[var(--tone-red)] font-medium' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Target Dummy
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewHasDummy(false)}
                        className={`px-2 py-0.5 cursor-pointer ${
                          !previewHasDummy ? 'bg-[#38BDF8]/15 text-[var(--tone-cyan)] font-medium' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Obstacles Only
                      </button>
                    </div>
                  </div>

                  <div className="h-52 rounded overflow-hidden border border-[var(--border-subtle)] bg-[#0B0E14]">
                    {activeRobot && (
                      <StudioPreviewCanvas
                        robot={activeRobot}
                        running={previewRunning}
                        hasTargetDummy={previewHasDummy}
                        selfHpPct={previewSelfHp}
                        resetToken={previewResetToken}
                        stepSignal={previewStepSignal}
                        onTelemetry={(t) => {
                          setSplitTelemetry(t);
                          if (t.speedPxPerSec > 0 || t.activeBlockId) {
                            if (t.running) setSplitVelHistory((v) => [...v.slice(-24), t.speedPxPerSec]);
                            if (t.activeBlockId) workspaceRef.current?.highlightBlock(t.activeBlockId);
                          }
                        }}
                        onLog={(m) => appendLog(`[PREVIEW] ${m}`)}
                      />
                    )}
                  </div>

                  {splitTelemetry && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-4 gap-1 font-mono-tech text-[10px]">
                        <div className="rounded bg-[var(--bg-main)] px-1.5 py-1 border border-[var(--border-subtle)]">
                          L: {splitTelemetry.sensorLeftPx}
                        </div>
                        <div className="rounded bg-[var(--bg-main)] px-1.5 py-1 border border-[var(--border-subtle)]">
                          C: {splitTelemetry.sensorDistancePx}
                        </div>
                        <div className="rounded bg-[var(--bg-main)] px-1.5 py-1 border border-[var(--border-subtle)]">
                          R: {splitTelemetry.sensorRightPx}
                        </div>
                        <div className="rounded bg-[var(--bg-main)] px-1.5 py-1 border border-[var(--border-subtle)] text-[#F87171]">
                          E: {splitTelemetry.enemyDistancePx}
                        </div>
                      </div>
                      <div className="rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] px-2 py-1 font-mono-tech text-[10px] flex justify-between text-[var(--text-secondary)]">
                        <span>THR {Math.round(splitTelemetry.throttle * 100)}%</span>
                        <span>TRN {splitTelemetry.turnDeltaDeg.toFixed(1)}°</span>
                        <span>BRG {splitTelemetry.enemyAngleDeg}°</span>
                        <span>CAP {splitTelemetry.speedCapPct}%</span>
                      </div>
                      <TelemetrySparkline label="Velocity" values={splitVelHistory} max={320} unit=" px/s" color="#A3E635" />
                    </div>
                  )}

                  {/* Simulated Self HP Slider for testing Low-HP triggers live on the 2D Canvas */}
                  <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[var(--text-secondary)]">Simulated Robot HP (tests &quot;my HP below&quot;)</span>
                      <span className="font-mono-tech font-semibold text-[#6CE99E]">{previewSelfHp}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={previewSelfHp}
                      onChange={(e) => setPreviewSelfHp(Number(e.target.value))}
                      className="w-full accent-[#648CFF]"
                    />
                  </div>
                </Panel>

                {/* Non-Destructive Modular Snippets */}
                <Panel className="p-2.5 space-y-2 bg-[var(--bg-panel)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Quick Add Snippet
                    </span>
                    <button
                      type="button"
                      onClick={() => setOnboardingOpen(true)}
                      className="text-[10px] text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      4-Step Tour
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STUDIO_SNIPPETS.map((sn) => (
                      <button
                        key={sn.id}
                        type="button"
                        onClick={() => appendSnippet(sn)}
                        title={sn.desc}
                        className="px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[#648CFF]/60 text-[10px] font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        {sn.label}
                      </button>
                    ))}
                  </div>
                </Panel>

                {/* Compact Always-Visible Live Console Strip */}
                <Panel className="p-2 bg-[var(--bg-panel)] space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                    <span className="font-mono-tech uppercase">Recent Console Output</span>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('loadout')}
                      className="text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Full Log
                    </button>
                  </div>
                  <div className="font-mono-tech text-[10px] text-[var(--text-primary)] space-y-0.5 max-h-14 overflow-y-auto">
                    {logs.slice(-3).map((l, i) => (
                      <div key={i} className="truncate">
                        {l}
                      </div>
                    ))}
                  </div>
                </Panel>
              </>
            )}

            {inspectorTab === 'code' && (
              <>
                <Panel className="p-2.5 space-y-2 bg-[var(--bg-panel)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--tone-blue)]">
                      Generated Pseudocode
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={aiAnalysisLoading}
                        onClick={async () => {
                          setAiAnalysisLoading(true);
                          try {
                            const { data } = await api.post('/studio/analyze', {
                              code: readableCode,
                              warnings: compileWarnings,
                              robotId: activeRobot?.id,
                            });
                            setAiAnalysis(data);
                          } catch {
                            addToast({ title: 'Could not analyze code', variant: 'error' });
                          } finally {
                            setAiAnalysisLoading(false);
                          }
                        }}
                        className="px-2.5 py-0.5 rounded-full border border-[#648CFF]/45 bg-[#648CFF]/12 text-[#8FAFFF] text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Bot className="h-3 w-3" /> {aiAnalysisLoading ? 'Analyzing...' : 'AI Explain & Fix'}
                      </button>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(readableCode);
                          setCodeCopied(true);
                          setTimeout(() => setCodeCopied(false), 1400);
                        }}
                        className="px-2.5 py-0.5 rounded-full border border-[var(--border-subtle)] text-[10px] flex items-center gap-1 cursor-pointer"
                      >
                        {codeCopied ? <Check className="h-3 w-3 text-[var(--tone-green)]" /> : <Copy className="h-3 w-3" />}
                        {codeCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>

                  {aiAnalysis && (
                    <div className="rounded-xl border border-[#648CFF]/35 bg-[#648CFF]/10 p-2.5 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-[10px] uppercase font-semibold text-[#8FAFFF]">
                          {aiAnalysis.source === 'gemini' ? 'Gemini Code Review' : 'Engineering Review'}
                        </span>
                        {aiAnalysis.improvedPrompt && (
                          <button
                            type="button"
                            onClick={() => {
                              const built = buildWorkspaceFromDescription(aiAnalysis.improvedPrompt!);
                              loadWorkspaceJson(built.workspaceJson, aiAnalysis.improvedSummary || built.summary);
                              addToast({
                                title: 'Applied AI Optimization',
                                description: aiAnalysis.improvedSummary || built.summary,
                                variant: 'success',
                              });
                            }}
                            className="px-2 py-0.5 rounded-full bg-[#6CE99E]/20 border border-[#6CE99E]/50 text-[#6CE99E] font-semibold text-[10px] cursor-pointer"
                          >
                            Apply Optimization
                          </button>
                        )}
                      </div>
                      <p className="text-[var(--text-primary)] leading-relaxed">{aiAnalysis.explanation}</p>
                      {aiAnalysis.tips?.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                          {aiAnalysis.tips.map((t, idx) => (
                            <li key={idx}>{t}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <pre className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[var(--text-primary)] overflow-x-auto leading-relaxed">
                    {readableCode}
                  </pre>
                </Panel>

                {showStudioHints && (
                  <Panel className="p-2.5 space-y-2 bg-[var(--bg-panel)] text-xs">
                    <div className="font-semibold flex items-center gap-1.5 text-[var(--tone-amber)]">
                      <Lightbulb className="h-3.5 w-3.5" /> Quick Coding Recipes
                    </div>
                    <div className="space-y-1.5 text-[11px] text-[var(--text-secondary)]">
                      <p>
                        <strong className="text-[var(--text-primary)]">Easy Battle Loop:</strong> Open{' '}
                        <span className="text-[var(--tone-green)] font-semibold">Quick AI</span> → snap{' '}
                        <code>chase enemy</code> + <code>if enemy within 180px → strike</code> inside{' '}
                        <code>repeat forever</code>.
                      </p>
                      <p>
                        <strong className="text-[var(--text-primary)]">Kiting & Lasers:</strong> Use{' '}
                        <code>circle-strafe enemy</code> or <code>aim &amp; face enemy</code> for ranged plasma builds.
                      </p>
                      <p>
                        <strong className="text-[var(--text-primary)]">Shortcuts:</strong>{' '}
                        <code>Ctrl+Enter</code> Test Run • <code>Ctrl+S</code> Save • <code>F8</code> Step Block.
                      </p>
                    </div>
                  </Panel>
                )}
              </>
            )}

            {inspectorTab === 'loadout' && (
              <>
                {activeRobot && (
                  <Panel className="p-2.5 space-y-2.5 bg-[var(--bg-panel)]">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <RobotPreviewSvg
                          chassisType={activeRobot.chassisType}
                          components={activeRobot.components}
                          appearance={activeRobot.appearance}
                          size={44}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{activeRobot.name}</div>
                        <div className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
                          Sensors: {activeRobot.stats.sensorRange}px • Speed: {activeRobot.stats.speed}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-xl bg-[var(--bg-elevated)] p-2.5 border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--tone-amber)] flex items-center gap-1 font-semibold">
                          <Swords className="h-3 w-3" /> Primary Weapon
                        </div>
                        <div className="font-semibold mt-0.5 truncate">{equippedWeapon.label}</div>
                        <div className="text-[10px] text-[var(--text-secondary)] mt-0.5">{equippedWeapon.shortDesc}</div>
                      </div>
                      <div className="rounded-xl bg-[var(--bg-elevated)] p-2.5 border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--tone-cyan)] flex items-center gap-1 font-semibold">
                          {equippedAbility.type === 'kinetic_brace' ? (
                            <Shield className="h-3 w-3" />
                          ) : (
                            <Zap className="h-3 w-3" />
                          )}
                          Tactical Ability
                        </div>
                        <div className="font-semibold mt-0.5 truncate">{equippedAbility.label}</div>
                        <div className="text-[10px] text-[var(--text-secondary)] mt-0.5">{equippedAbility.shortDesc}</div>
                      </div>
                    </div>
                  </Panel>
                )}

                <Panel className="p-2.5 space-y-2 bg-[var(--bg-panel)] flex flex-col">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1">
                      <Terminal className="h-3 w-3 text-[var(--tone-lime)]" /> Execution Console
                    </span>
                    <button
                      onClick={() => setLogs([])}
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Clear
                    </button>
                  </div>
                  <div className="h-56 overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5 font-mono-tech text-[11px] space-y-1 text-[var(--text-primary)]">
                    {logs.map((l, i) => (
                      <div key={i}>{l}</div>
                    ))}
                  </div>
                </Panel>
              </>
            )}
          </div>
        </aside>
      </div>

      {assistantOpen && <AiAssistantPanel onClose={() => setAssistantOpen(false)} />}

      <StudioOnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onOpenManual={() => setManualOpen(true)}
      />

      <StudioUserManualModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        weaponLabel={equippedWeapon.label}
        weaponRangePx={equippedWeapon.rangePx}
        abilityLabel={equippedAbility.label}
      />
    </div>
  );
};
