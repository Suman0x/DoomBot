import React, { useState } from 'react';
import { X, Sparkles, Send, Check } from 'lucide-react';
import { api } from '../services/api';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { Button, Panel, Badge } from './ui/Primitives';

interface AiAssistantPanelProps {
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Build me a robot that can navigate a maze.',
  'Design a heavy Sumo combat robot.',
  'Write a Circle Strafer AI for the Battle Arena.',
  'Recommend armor and weapon upgrades for Battle Arena.',
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({ onClose }) => {
  const { activeRobot, setChassisType, updateComponent, addComponent, applyProgram, saveActiveRobot } = useRobotStore();
  const { addToast } = useUiStore();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<any>(null);

  const handleAsk = async (text?: string) => {
    const query = (text ?? prompt).trim();
    if (!query) return;
    setLoading(true);
    try {
      const { data } = await api.post('/assistant', {
        prompt: query,
        robotId: activeRobot?.id,
      });
      setResponse(data);
    } catch {
      addToast({ title: 'Assistant request failed', variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const applyRecommendation = async () => {
    if (!activeRobot || !response) return;
    if (response.suggestedChassis) {
      setChassisType(response.suggestedChassis);
    }
    if (Array.isArray(response.suggestedComponents)) {
      // Remove existing non-body and apply recommended blueprint
      const currentIds = activeRobot.components.map((c) => c.instanceId);
      const { removeComponent } = useRobotStore.getState();
      currentIds.forEach((id) => removeComponent(id));
      response.suggestedComponents.forEach((c: any) => addComponent(c));
    }
    if (response.suggestedProgram) {
      applyProgram(response.suggestedProgram.workspaceJson, response.suggestedProgram.compiled);
    }
    await saveActiveRobot();
    addToast({ title: 'Applied AI design & program to active robot!', variant: 'success' });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <Panel className="w-full max-w-xl bg-[var(--bg-secondary)] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--tone-lime)]" />
            <h2 className="font-display font-semibold text-sm">DoomBot AI Engineering Assistant</h2>
            <Badge tone="blue">{activeRobot ? activeRobot.name : 'No active bot'}</Badge>
          </div>
          <button onClick={onClose} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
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
            placeholder="Ask for a robot build, Blockly logic, or failure diagnosis..."
            className="flex-1 h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--tone-blue)]"
          />
          <Button variant="primary" size="sm" loading={loading} onClick={() => handleAsk()}>
            <Send className="h-3.5 w-3.5" /> Ask
          </Button>
        </div>

        {response && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-semibold text-[var(--tone-blue)] uppercase">
                Engine: {response.source}
              </span>
              {activeRobot && (response.suggestedComponents || response.suggestedProgram) && (
                <Button variant="primary" size="sm" onClick={applyRecommendation}>
                  <Check className="h-3.5 w-3.5" /> Apply to {activeRobot.name}
                </Button>
              )}
            </div>
            <p className="text-[var(--text-primary)] leading-relaxed">{response.reply}</p>
            {response.tips?.length > 0 && (
              <ul className="space-y-1 text-[var(--text-secondary)] list-disc pl-4">
                {response.tips.map((t: string, i: number) => (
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
