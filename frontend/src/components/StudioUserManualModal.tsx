import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Blocks,
  Bot,
  CheckCircle2,
  Code2,
  Crosshair,
  Keyboard,
  Play,
  Radar,
  Shield,
  StepForward,
  Swords,
  Terminal,
  X,
} from 'lucide-react';
import { Button, Badge, ModalShell, Panel } from './ui/Primitives';

export const STUDIO_ONBOARDING_KEY = 'doombot_studio_onboarded_v1';

interface StudioOnboardingModalProps {
  open: boolean;
  onClose: () => void;
  onOpenManual: () => void;
}

const TOUR_STEPS = [
  {
    step: 1,
    title: 'Snap Inside an Event Hat Block',
    icon: Blocks,
    color: 'text-[#6CE99E]',
    summary:
      'Blocks only run when snapped beneath a green Event hat like "when simulation starts" -> "repeat forever".',
    tip: 'Floating blocks left detached on the workspace are skipped automatically. Wrap movement and attack checks inside "repeat forever" so your robot reacts every tick.',
    codePreview: `when simulation starts\n  repeat forever\n    chase enemy (speed 95%)\n    if enemy within 180px -> strike`,
  },
  {
    step: 2,
    title: 'Drag Blocks, Presets, or Text-to-Blocks',
    icon: Terminal,
    color: 'text-[#38BDF8]',
    summary:
      'Start quickly with "Load AI Preset..." or click "Text to Blocks" and type what you want in plain English.',
    tip: 'Need just one extra behavior? Use "+ Attack Rule", "+ Low-HP Ability", or "+ Wall Dodge" snippets to insert rules into your existing program without losing your blocks.',
    codePreview: `Example prompts:\n"Circle strafe right, fire within 240px"\n"Trigger ability when my HP below 45%"`,
  },
  {
    step: 3,
    title: 'Drag Target Dummy & Step Test Live',
    icon: Crosshair,
    color: 'text-[#FBBF24]',
    summary:
      'Press Run (Ctrl+Enter) or Step [F8] on the right 2D Test Arena — drag the red Target Dummy anywhere to test ranges live.',
    tip: 'The gold dashed circle shows your equipped weapon range. Notice the active executing block highlights in real time on the canvas.',
    codePreview: `Green rays = Front/Left/Right sensors\nGold ring  = Active weapon range (px)\nRed line   = Bearing & distance to rival`,
  },
  {
    step: 4,
    title: 'Deploy Auto Blockly in 3D Battle Arena',
    icon: Swords,
    color: 'text-[#648CFF]',
    summary:
      'Edits auto-compile and auto-save cleanly. Open Battle Arena and switch pilot mode to "Auto Blockly".',
    tip: 'Your compiled program drives Solo AI duels and Ranked/Room Multiplayer autonomously using the exact same interpreter tested here.',
    codePreview: `Studio (Save) -> Battle Arena -> Toggle "Auto Blockly"\nYour code pilots weapons, movement & abilities!`,
  },
] as const;

export const StudioOnboardingModal: React.FC<StudioOnboardingModalProps> = ({
  open,
  onClose,
  onOpenManual,
}) => {
  const [idx, setIdx] = useState(0);
  const current = TOUR_STEPS[idx];
  const Icon = current.icon;

  const completeOnboarding = () => {
    try {
      localStorage.setItem(STUDIO_ONBOARDING_KEY, '1');
    } catch {
      // ignore storage errors
    }
    onClose();
  };

  return (
    <ModalShell open={open} onClose={completeOnboarding} maxWidth="max-w-xl">
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <h2 className="font-display font-semibold tracking-tight text-base text-[var(--text-primary)]">
            Welcome to DoomBot Programming Studio
          </h2>
          <button
            type="button"
            onClick={completeOnboarding}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close onboarding guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {TOUR_STEPS.map((s, i) => (
              <button
                key={s.step}
                type="button"
                onClick={() => setIdx(i)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-mono-tech cursor-pointer transition-colors ${
                  i === idx
                    ? 'bg-[#648CFF] text-white font-semibold'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Step {s.step}
              </button>
            ))}
          </div>
          <Badge tone="lime">First-Time Guide</Badge>
        </div>

        <Panel className="p-4 bg-[var(--bg-elevated)] border-[var(--border-subtle)] space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <Icon className={`h-4.5 w-4.5 ${current.color}`} />
            </div>
            <div>
              <h3 className="font-display font-semibold tracking-tight text-sm text-[var(--text-primary)]">
                {current.step}. {current.title}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">{current.summary}</p>
            </div>
          </div>

          <pre className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[#E2E8F0] overflow-x-auto leading-relaxed">
            {current.codePreview}
          </pre>

          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{current.tip}</p>
        </Panel>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              completeOnboarding();
              onOpenManual();
            }}
            className="text-xs text-[#60A5FA] hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" /> Open Full User Manual
          </button>

          <div className="flex items-center gap-2">
            {idx > 0 && (
              <Button variant="secondary" size="sm" onClick={() => setIdx((n) => n - 1)}>
                Back
              </Button>
            )}
            {idx < TOUR_STEPS.length - 1 ? (
              <Button variant="primary" size="sm" onClick={() => setIdx((n) => n + 1)}>
                Next Step <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={completeOnboarding}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Start Coding
              </Button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

interface StudioUserManualModalProps {
  open: boolean;
  onClose: () => void;
  weaponLabel: string;
  weaponRangePx: number;
  abilityLabel: string;
}

export const StudioUserManualModal: React.FC<StudioUserManualModalProps> = ({
  open,
  onClose,
  weaponLabel,
  weaponRangePx,
  abilityLabel,
}) => {
  const [section, setSection] = useState<'overview' | 'coding' | 'sensors'>('overview');

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-3xl">
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#648CFF]" /> Studio User Manual &amp; Coding Reference
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close user manual"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {/* Manual Section Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2.5">
          {(
            [
              { id: 'overview', label: 'How Studio Works', icon: Bot },
              { id: 'coding', label: 'How to Code Bots', icon: Code2 },
              { id: 'sensors', label: 'Sensors, Weapons & Shortcuts', icon: Radar },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  section === tab.id
                    ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="max-h-[65vh] overflow-y-auto pr-1 space-y-3 text-xs leading-relaxed">
          {section === 'overview' && (
            <>
              <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                <h4 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Blocks className="h-4 w-4 text-[#6CE99E]" /> The Execution Pipeline
                </h4>
                <p className="text-[var(--text-secondary)]">
                  Studio turns visual Blockly blocks into a deterministic robot brain that runs both here in the 2D Test Arena
                  and inside the 3D Battle Arena when <strong>Auto Blockly</strong> is enabled.
                </p>
                <div className="grid sm:grid-cols-4 gap-2 pt-1">
                  {[
                    { title: '1. Event Hat', desc: 'Snap blocks inside "when simulation starts", "when obstacle detected", or "when battery low".' },
                    { title: '2. Forever Loop', desc: 'Put battle rules inside "repeat forever" so the robot continuously senses & reacts every 0.05s.' },
                    { title: '3. 2D Test & Step', desc: 'Click Run or Step [F8] and drag the red Target Dummy around the 1350×780 court.' },
                    { title: '4. 3D Auto Battle', desc: 'Changes auto-save. Enter Battle Arena and toggle Auto Blockly to watch your bot fight!' },
                  ].map((card) => (
                    <div key={card.title} className="p-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                      <div className="font-semibold text-[var(--text-primary)] mb-1">{card.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">{card.desc}</div>
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                <h4 className="font-display font-bold text-sm text-[#FBBF24] flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Top 3 Beginner Mistakes to Avoid
                </h4>
                <ul className="space-y-1.5 text-[var(--text-secondary)] list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Floating blocks:</strong> Blocks sitting outside the 3 green Event hats never run. Studio shows a yellow warning badge whenever disconnected stacks exist.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Missing repeat forever:</strong> Without a loop inside <code>when simulation starts</code>, your bot executes once on frame 1 and freezes.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Attack distance mismatch:</strong> Calling <code>if enemy within 300px -&gt; strike</code> while wearing a 96px melee Kinetic Disc wastes energy swinging at empty air!
                  </li>
                </ul>
              </Panel>

              <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                <h4 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Play className="h-4 w-4 text-[#6CE99E]" /> Using Quick Presets, Snippets & Text-to-Blocks
                </h4>
                <p className="text-[var(--text-secondary)]">
                  Don&apos;t want to start from a blank canvas? Pick a template from <strong>Load AI Preset...</strong>,
                  type instructions in <strong>Text to Blocks</strong> (e.g., <code>&quot;Circle strafe right, fire within 240px&quot;</code>),
                  or click <strong>+ Attack Rule</strong> / <strong>+ Low-HP Ability</strong> / <strong>+ Wall Dodge</strong> to append modular rules without erasing your work.
                </p>
              </Panel>
            </>
          )}

          {section === 'coding' && (
            <>
              <div className="grid md:grid-cols-2 gap-3">
                <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm text-[#6CE99E]">Pattern 1: Aggressive Brawler</span>
                    <Badge tone="lime">Melee / Ram</Badge>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Best for Piston Ram, Kinetic Disc, or Seismic Hammer builds. Keeps high forward pressure and strikes only within close range.
                  </p>
                  <pre className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[#E2E8F0] overflow-x-auto">
{`when simulation starts
  repeat forever
    chase enemy (speed 95%)
    if enemy within 105px then
      activate primary strike
    if ability is ready then
      activate tactical ability
    wait 0.08s`}
                  </pre>
                </Panel>

                <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm text-[#38BDF8]">Pattern 2: Ranged Kiter / Strafer</span>
                    <Badge tone="blue">Laser / Railgun</Badge>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Best for Plasma Laser or Hyper Railgun builds. Orbits sideways to dodge shots, aims cleanly, and retreats if a brawler gets too close.
                  </p>
                  <pre className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[#E2E8F0] overflow-x-auto">
{`when simulation starts
  repeat forever
    circle-strafe right around enemy
    if enemy within 420px then
      activate primary strike
    if enemy within 140px then
      evade / back away from enemy
    wait 0.08s`}
                  </pre>
                </Panel>

                <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm text-[#FBBF24]">Pattern 3: Obstacle & Wall Recovery</span>
                    <Badge tone="warning">Event Interrupt</Badge>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Runs automatically whenever front raycast sensors see a pillar or perimeter wall close ahead.
                  </p>
                  <pre className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[#E2E8F0] overflow-x-auto">
{`when obstacle detected
  move backward at speed 75%
  turn right 95°`}
                  </pre>
                </Panel>

                <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm text-[#F08078]">Pattern 4: Sumo & Survival Reflex</span>
                    <Badge tone="danger">Sumo / Defense</Badge>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Combines <code>arena center dist</code> with <code>my HP below %</code> to recover from ring-outs and pop Kinetic Brace or Dash in emergencies.
                  </p>
                  <pre className="p-2.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[#E2E8F0] overflow-x-auto">
{`if arena center dist (px) > 250 then
  move toward arena center
if my HP below 45% then
  if ability is ready then
    activate tactical ability`}
                  </pre>
                </Panel>
              </div>
            </>
          )}

          {section === 'sensors' && (
            <>
              <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                <h4 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-[#648CFF]" /> Active Robot Hardware Reference
                </h4>
                <p className="text-[var(--text-secondary)]">
                  Your currently selected robot uses <strong className="text-[#FBBF24]">{weaponLabel}</strong> (effective range{' '}
                  <strong className="text-[var(--text-primary)]">{weaponRangePx}px</strong>) and{' '}
                  <strong className="text-[#38BDF8]">{abilityLabel}</strong>. Set your{' '}
                  <code>enemy within __ px</code> threshold slightly below <strong>{weaponRangePx}px</strong> so every strike lands!
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono-tech text-[11px]">
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">Kinetic Disc: 96px</div>
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">Piston Ram: 102px</div>
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">Flame / Arc: 185-270px</div>
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">Laser / Rail: 760-880px</div>
                </div>
              </Panel>

              <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                <h4 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Radar className="h-4 w-4 text-[#6CE99E]" /> Sensor Values Explained
                </h4>
                <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                    <strong>Front / Left / Right Distance (px):</strong> Raycast distance to the nearest wall or arena obstacle (0° front, -32° left, +32° right).
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                    <strong>Enemy Distance & Angle:</strong> Straight-line distance (px) and bearing (-180° left to +180° right; 0° means directly ahead).
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                    <strong>Arena Center Dist (px):</strong> Distance from the center of the 1350×780 court (useful for Sumo & King of the Arena).
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)]">
                    <strong>My HP % & Battery %:</strong> Real-time hull integrity and capacitor energy (avoid running out into Brownout!).
                  </div>
                </div>
              </Panel>

              <Panel className="p-3.5 bg-[var(--bg-elevated)] space-y-2">
                <h4 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Keyboard className="h-4 w-4 text-[#94A3B8]" /> Keyboard Shortcuts & Debugger Controls
                </h4>
                <div className="flex flex-wrap gap-3 text-[11px] font-mono-tech text-[var(--text-secondary)]">
                  <span>
                    <strong className="text-[var(--text-primary)]">Ctrl + Enter</strong>: Run 2D Test Arena
                  </span>
                  <span>
                    <strong className="text-[var(--text-primary)]">F8</strong> or <StepForward className="h-3 w-3 inline" /> Step: Execute 1 tick & highlight block
                  </span>
                  <span>
                    <strong className="text-[var(--text-primary)]">Ctrl + S</strong>: Compile & Save immediately
                  </span>
                </div>
              </Panel>
            </>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="primary" size="sm" onClick={onClose}>
            Close Manual
          </Button>
        </div>
      </div>
    </ModalShell>
  );
};
