import React, { useMemo, useState } from 'react';
import { Sparkles, Check, Plus, X, Loader2 } from 'lucide-react';
import {
  calculateRobotStats,
  COMPONENT_MAP,
  PlacedComponent,
  resolveRobotAbility,
  resolveRobotLoadout,
  synthesizeLocalRobotBuild,
} from '@doombot/shared';
import { api } from '../services/api';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { RobotPreviewSvg } from './RobotPreviewSvg';
import { Button, ModalShell, Panel } from './ui/Primitives';

interface AiRobotBuilderModalProps {
  open: boolean;
  onClose: () => void;
}

interface GeneratedBlueprint {
  suggestedName: string;
  source: 'ai' | 'engineering-engine';
  reply: string;
  tips: string[];
  chassis: string;
  components: PlacedComponent[];
  program?: {
    workspaceJson: Record<string, unknown>;
    compiled: any;
  };
}

const ARCHETYPE_PROMPTS = [
  { label: 'Sumo Tank', prompt: 'Build an unstoppable Sumo tank with quad treads, sonic repulsor, piston ram, and thorns.' },
  { label: 'Cryo Sniper', prompt: 'Build a stealth cryo freezer sniper with cryo beam, grapple harpoon, and ballistic CPU.' },
  { label: 'Artillery Siege', prompt: 'Build a long-range siege robot with cluster mortar over pillars, railgun, and nano repair.' },
  { label: 'Speed Flanker', prompt: 'Build a fast interceptor flanker with vector jets, vulcan gatling, and overclock core.' },
  { label: 'EMP Disruptor', prompt: 'Build an orbital tesla EMP disruptor that drains energy and siphons power per hit.' },
  { label: 'Pyro Bruiser', prompt: 'Build an aggressive pyro bruiser with flak scattergun, flamethrower, and nitro boost.' },
  { label: 'Maze Explorer', prompt: 'Build a balanced autonomous maze explorer with ultrasonic sensor and solar power.' },
];

type Playstyle = 'balanced' | 'aggressive' | 'defensive';

export const AiRobotBuilderModal: React.FC<AiRobotBuilderModalProps> = ({ open, onClose }) => {
  const { activeRobot, setChassisType, addComponent, removeComponent, applyProgram, saveActiveRobot, createNewDraft } =
    useRobotStore();
  const { addToast } = useUiStore();

  const [prompt, setPrompt] = useState('');
  const [playstyle, setPlaystyle] = useState<Playstyle>('balanced');
  const [includeProgram, setIncludeProgram] = useState(true);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [blueprint, setBlueprint] = useState<GeneratedBlueprint | null>(null);

  const generate = async (rawPrompt?: string) => {
    const baseText = (rawPrompt ?? prompt).trim();
    if (!baseText || loading) return;
    if (rawPrompt) setPrompt(rawPrompt);

    const styleSuffix =
      playstyle === 'balanced' ? '' : ` Playstyle preference: ${playstyle}.`;
    const fullPrompt = `${baseText}${styleSuffix}`;

    setLoading(true);
    try {
      const { data } = await api.post('/assistant', {
        prompt: fullPrompt,
        robotId: activeRobot?.id,
      });

      const localRef = synthesizeLocalRobotBuild(baseText, playstyle);
      const chassis = data?.suggestedChassis || localRef.chassis;
      const components: PlacedComponent[] =
        Array.isArray(data?.suggestedComponents) && data.suggestedComponents.length > 0
          ? data.suggestedComponents
          : localRef.components;

      setBlueprint({
        suggestedName: data?.suggestedName || localRef.suggestedName,
        source: data?.source === 'ai' ? 'ai' : 'engineering-engine',
        reply: data?.reply || localRef.reply,
        tips: Array.isArray(data?.tips) && data.tips.length > 0 ? data.tips.slice(0, 3) : localRef.tips,
        chassis,
        components,
        program: data?.suggestedProgram || localRef.program,
      });
    } catch {
      const fallback = synthesizeLocalRobotBuild(baseText, playstyle);
      setBlueprint({
        suggestedName: fallback.suggestedName,
        source: 'engineering-engine',
        reply: fallback.reply,
        tips: fallback.tips,
        chassis: fallback.chassis,
        components: fallback.components,
        program: fallback.program,
      });
      addToast({
        title: 'Used local blueprint engine',
        description: 'Live AI was unreachable — generated a custom build locally.',
        variant: 'default',
      });
    } finally {
      setLoading(false);
    }
  };

  const applyToActive = async () => {
    if (!activeRobot || !blueprint || applying) return;
    setApplying(true);
    try {
      setChassisType(blueprint.chassis);
      const existingIds = useRobotStore.getState().activeRobot?.components.map((c) => c.instanceId) || [];
      existingIds.forEach((id) => removeComponent(id));
      blueprint.components.forEach((c) => addComponent(c));
      if (includeProgram && blueprint.program) {
        applyProgram(blueprint.program.workspaceJson, blueprint.program.compiled);
      }
      await saveActiveRobot().catch(() => {});
      addToast({ title: `Applied AI build to ${activeRobot.name}!`, variant: 'success' });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const createAsNewBot = async () => {
    if (!blueprint || applying) return;
    setApplying(true);
    try {
      await createNewDraft(blueprint.suggestedName);
      setChassisType(blueprint.chassis);
      const existingIds = useRobotStore.getState().activeRobot?.components.map((c) => c.instanceId) || [];
      existingIds.forEach((id) => removeComponent(id));
      blueprint.components.forEach((c) => addComponent(c));
      if (includeProgram && blueprint.program) {
        applyProgram(blueprint.program.workspaceJson, blueprint.program.compiled);
      }
      await saveActiveRobot().catch(() => {});
      addToast({ title: `Created new bot "${blueprint.suggestedName}"!`, variant: 'success' });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const stats = useMemo(
    () => (blueprint ? calculateRobotStats(blueprint.chassis, blueprint.components) : null),
    [blueprint]
  );
  const loadout = useMemo(
    () => (blueprint ? resolveRobotLoadout(blueprint.chassis, blueprint.components) : null),
    [blueprint]
  );
  const ability = useMemo(
    () => (blueprint ? resolveRobotAbility(blueprint.chassis, blueprint.components) : null),
    [blueprint]
  );
  const uniqueParts = useMemo(() => {
    if (!blueprint) return [];
    const seen = new Set<string>();
    return blueprint.components
      .map((c) => c.componentId)
      .filter((id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((id) => COMPONENT_MAP[id])
      .filter(Boolean);
  }, [blueprint]);

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-2xl">
      <Panel className="w-full bg-[var(--bg-secondary)] p-5 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <Sparkles className="h-3.5 w-3.5 text-[var(--text-primary)]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-semibold text-sm leading-tight">AI Robot Builder</h2>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Describe your robot role, weapons, or strategy to generate a ready-to-battle build.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Robot Builder"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Prompt Input & Playstyle */}
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && generate()}
              maxLength={400}
              placeholder="e.g. Fast cryo sniper with grapple harpoon and nano repair..."
              className="flex-1 h-9 px-3.5 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--border-strong)]"
            />
            <Button variant="primary" size="sm" onClick={() => generate()} disabled={loading || !prompt.trim()}>
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {loading ? 'Building' : 'Build'}
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {ARCHETYPE_PROMPTS.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => generate(a.prompt)}
                  disabled={loading}
                  className="px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors disabled:opacity-50"
                >
                  {a.label}
                </button>
              ))}
            </div>

            <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-medium shrink-0">
              {(['balanced', 'aggressive', 'defensive'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPlaystyle(s)}
                  className={`px-2 py-0.5 rounded-md capitalize cursor-pointer transition-colors ${
                    playstyle === s
                      ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Blueprint Preview */}
        {blueprint && stats && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 space-y-3.5">
            <div className="flex items-start gap-3.5">
              <div className="h-24 w-24 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <RobotPreviewSvg
                  chassisType={blueprint.chassis}
                  components={blueprint.components}
                  appearance={{
                    primaryColor: activeRobot?.appearance?.primaryColor || '#27272A',
                    secondaryColor: activeRobot?.appearance?.secondaryColor || '#3F3F46',
                    ledColor: activeRobot?.appearance?.ledColor || '#648CFF',
                    eyeStyle: activeRobot?.appearance?.eyeStyle || 'visor',
                    skin: activeRobot?.appearance?.skin || 'matte_carbon',
                    accessory: 'none',
                    visualEffect: 'none',
                  }}
                  size={84}
                />
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm truncate">{blueprint.suggestedName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {COMPONENT_MAP[blueprint.chassis]?.name || blueprint.chassis}
                    </div>
                  </div>
                  <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)] shrink-0">
                    {blueprint.source === 'ai' ? 'Gemini AI' : 'Blueprint Engine'}
                  </span>
                </div>

                {/* Combat Loadout Summary */}
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-tech">
                  {loadout?.primary && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                      {loadout.primary.label}
                    </span>
                  )}
                  {loadout?.secondary && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                      {loadout.secondary.label}
                    </span>
                  )}
                  {ability && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {ability.label}
                    </span>
                  )}
                </div>

                {/* Compact Stat Bars */}
                <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 pt-0.5">
                  {[
                    { label: 'SPD', val: stats.speed, max: 100 },
                    { label: 'DUR', val: stats.durability, max: 100 },
                    { label: 'STB', val: stats.stability, max: 100 },
                    { label: 'ACC', val: stats.acceleration, max: 100 },
                    { label: 'BAT', val: stats.batteryCapacity, max: 700 },
                    { label: 'SEN', val: stats.sensorRange, max: 450 },
                  ].map((s) => (
                    <div key={s.label} className="space-y-0.5">
                      <div className="flex justify-between font-mono-tech text-[9px] text-[var(--text-secondary)]">
                        <span>{s.label}</span>
                        <span className="text-[var(--text-primary)] tabular-nums">{s.val}</span>
                      </div>
                      <div className="h-[3px] rounded-full bg-[var(--bg-main)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--text-primary)]/75"
                          style={{ width: `${Math.min(100, Math.round((s.val / s.max) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--text-primary)]/90 leading-relaxed">{blueprint.reply}</p>

            {/* Human-Readable Part List */}
            <div className="flex flex-wrap gap-1">
              {uniqueParts.map((part) => (
                <span
                  key={part.id}
                  className="px-2 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)]"
                >
                  {part.name}
                </span>
              ))}
            </div>

            {blueprint.tips.length > 0 && (
              <ul className="space-y-0.5 text-[11px] text-[var(--text-secondary)] list-disc pl-4">
                {blueprint.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            )}

            {/* Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeProgram}
                  onChange={(e) => setIncludeProgram(e.target.checked)}
                  className="rounded accent-[var(--accent-primary)]"
                />
                Include Blockly battle program
              </label>

              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={createAsNewBot} disabled={applying}>
                  <Plus className="h-3.5 w-3.5" /> New Bot
                </Button>
                {activeRobot && (
                  <Button variant="primary" size="sm" onClick={applyToActive} loading={applying}>
                    <Check className="h-3.5 w-3.5" /> Apply to {activeRobot.name}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </Panel>
    </ModalShell>
  );
};
