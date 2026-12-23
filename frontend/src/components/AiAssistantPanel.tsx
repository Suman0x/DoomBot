import React, { useEffect, useState } from 'react';
import { X, Bot, Send, Check } from 'lucide-react';
import { api } from '../services/api';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { Button, Panel, Badge } from './ui/Primitives';

interface AiAssistantPanelProps {
  onClose: () => void;
}

interface AssistantResponse {
  source?: string;
  reply?: string;
  tips?: string[];
  suggestedChassis?: string;
  suggestedComponents?: Array<Record<string, unknown> & { componentId?: string }>;
  suggestedProgram?: {
    workspaceJson: Record<string, unknown>;
    compiled: any;
  };
}

const QUICK_PROMPTS = [
  'Build me a robot that can navigate a maze.',
  'Design a heavy Sumo combat robot.',
  'Write a Circle Strafer AI for the Battle Arena.',
  'Recommend armor and weapon upgrades for Battle Arena.',
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({ onClose }) => {
  const { activeRobot, setChassisType, addComponent, applyProgram, saveActiveRobot } = useRobotStore();
  const { addToast } = useUiStore();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [response, setResponse] = useState<AssistantResponse | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleAsk = async (text?: string) => {
    const query = (text ?? prompt).trim();
    if (!query || loading) return;
    setLoading(true);
    try {
      const { data } = await api.post('/assistant', {
        prompt: query,
        robotId: activeRobot?.id,
      });
      setResponse(data);
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Assistant request failed',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const applyRecommendation = async () => {
    if (!activeRobot || !response || applying) return;
    setApplying(true);
    try {
      if (response.suggestedChassis) {
        setChassisType(response.suggestedChassis);
      }
      if (Array.isArray(response.suggestedComponents)) {
        const currentIds = activeRobot.components.map((c) => c.instanceId);
        const { removeComponent } = useRobotStore.getState();
        currentIds.forEach((id) => removeComponent(id));
        response.suggestedComponents.forEach((c) => addComponent(c as any));
      }
      if (response.suggestedProgram) {
        applyProgram(response.suggestedProgram.workspaceJson, response.suggestedProgram.compiled);
      }
      await saveActiveRobot();
      addToast({ title: 'Applied AI design & program to active robot!', variant: 'success' });
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Failed to save applied design',
        variant: 'error',
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <Panel
        role="dialog"
        aria-modal="true"
        aria-label="DoomBot AI Engineering Assistant"
        className="w-full max-w-xl bg-[var(--bg-panel)] border-[var(--border-strong)] p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[var(--text-primary)]" />
            <h2 className="font-display font-semibold text-sm">DoomBot AI Assistant</h2>
            <Badge tone="blue">{activeRobot ? activeRobot.name : 'No active bot'}</Badge>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setPrompt(q);
                handleAsk(q);
              }}
              className="text-[11px] px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--tone-blue)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAsk()}
            maxLength={500}
            placeholder="Ask for a robot build, Blockly logic, or failure diagnosis..."
            className="flex-1 h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--tone-blue)]"
          />
          <Button variant="primary" size="sm" loading={loading} onClick={() => handleAsk()}>
            <Send className="h-3.5 w-3.5" /> Ask
          </Button>
        </div>

        {response && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] font-semibold text-[var(--tone-blue)] uppercase">
                Engine: {response.source === 'ai' ? 'Gemini AI Architect' : 'Engineering Engine'}
              </span>
              {activeRobot && (response.suggestedComponents || response.suggestedProgram) && (
                <Button variant="primary" size="sm" loading={applying} onClick={applyRecommendation}>
                  <Check className="h-3.5 w-3.5" /> Apply to {activeRobot.name}
                </Button>
              )}
            </div>
            {(response.suggestedChassis || (response.suggestedComponents && response.suggestedComponents.length > 0)) && (
              <div className="flex flex-wrap gap-1.5 font-mono-tech text-[10px]">
                {response.suggestedChassis && <Badge tone="blue">{response.suggestedChassis}</Badge>}
                {Array.from(new Set<string>((response.suggestedComponents || []).map((c) => String(c.componentId)))).map(
                  (cid) => (
                    <Badge key={cid} tone="lime">
                      {cid}
                    </Badge>
                  )
                )}
              </div>
            )}
            <p className="text-[var(--text-primary)] leading-relaxed">{response.reply}</p>
            {response.tips && response.tips.length > 0 && (
              <ul className="space-y-1 text-[var(--text-secondary)] list-disc pl-4">
                {response.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
};
