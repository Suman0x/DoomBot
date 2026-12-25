import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, RotateCcw, Send, X } from 'lucide-react';
import { PlacedComponent } from '@doombot/shared';
import { api } from '../services/api';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { Badge, Button, ModalShell, Panel, Skeleton } from './ui/Primitives';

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

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: AssistantResponse;
}

interface RobotSnapshot {
  chassisType: string;
  components: PlacedComponent[];
  program: {
    workspaceJson: Record<string, unknown>;
    compiled: any;
  } | null;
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
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [confirmApplyId, setConfirmApplyId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [snapshot, setSnapshot] = useState<RobotSnapshot | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const handleAsk = async (text?: string) => {
    const query = (text ?? prompt).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: query };
    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    setConfirmApplyId(null);
    setLoading(true);

    try {
      const { data } = await api.post('/assistant', {
        prompt: query,
        robotId: activeRobot?.id,
      });
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data?.reply || 'No recommendation returned.',
        response: data,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Assistant request failed',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const applyRecommendation = async (msgId: string, response: AssistantResponse) => {
    if (!activeRobot || applyingId) return;

    if (
      Array.isArray(response.suggestedComponents) &&
      activeRobot.components.length > 0 &&
      confirmApplyId !== msgId
    ) {
      setConfirmApplyId(msgId);
      return;
    }

    setApplyingId(msgId);
    setConfirmApplyId(null);
    try {
      setSnapshot({
        chassisType: activeRobot.chassisType,
        components: activeRobot.components.map((c) => ({ ...c })),
        program: activeRobot.program
          ? {
              workspaceJson: activeRobot.program.workspaceJson,
              compiled: activeRobot.program.compiled,
            }
          : null,
      });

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
      addToast({ title: 'Applied AI design & program to active robot', variant: 'success' });
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Failed to save applied design',
        variant: 'error',
      });
    } finally {
      setApplyingId(null);
    }
  };

  const undoLastApply = async () => {
    if (!activeRobot || !snapshot || applyingId) return;
    setApplyingId('undo');
    try {
      setChassisType(snapshot.chassisType);
      const currentIds = useRobotStore.getState().activeRobot?.components.map((c) => c.instanceId) || [];
      const { removeComponent } = useRobotStore.getState();
      currentIds.forEach((id) => removeComponent(id));
      snapshot.components.forEach((c) => addComponent(c));
      if (snapshot.program) {
        applyProgram(snapshot.program.workspaceJson, snapshot.program.compiled);
      }
      await saveActiveRobot();
      setSnapshot(null);
      addToast({ title: 'Restored previous robot build', variant: 'success' });
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Failed to restore previous build',
        variant: 'error',
      });
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <ModalShell open onClose={onClose} maxWidth="max-w-xl">
      <Panel
        aria-label="DoomBot AI Engineering Assistant"
        className="w-full bg-[var(--bg-panel)] border-[var(--border-strong)] p-5 space-y-4 max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Bot className="h-4 w-4 text-[var(--tone-blue)] shrink-0" />
            <h2 className="font-display font-semibold text-sm truncate">DoomBot AI Assistant</h2>
            <Badge tone="blue" className="truncate max-w-[140px]">
              {activeRobot ? activeRobot.name : 'No active bot'}
            </Badge>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {snapshot && activeRobot && (
              <Button variant="ghost" size="sm" loading={applyingId === 'undo'} onClick={undoLastApply}>
                <RotateCcw className="h-3.5 w-3.5" /> Undo
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Assistant"
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 shrink-0">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => handleAsk(q)}
              className="text-[11px] px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--tone-blue)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Conversation Thread */}
        {(messages.length > 0 || loading) && (
          <div ref={scrollRef} className="flex-1 min-h-[120px] max-h-[340px] overflow-y-auto space-y-3 pr-1">
            {messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--cta-bg)] text-[var(--cta-fg)] px-3.5 py-2 text-xs font-medium">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div
                  key={msg.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tech text-[10px] font-semibold text-[var(--tone-blue)] uppercase">
                      Engine: {msg.response?.source === 'ai' ? 'Gemini AI Architect' : 'Engineering Engine'}
                    </span>
                    {activeRobot && (msg.response?.suggestedComponents || msg.response?.suggestedProgram) && (
                      <Button
                        variant={confirmApplyId === msg.id ? 'danger' : 'primary'}
                        size="sm"
                        loading={applyingId === msg.id}
                        onClick={() => applyRecommendation(msg.id, msg.response!)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {confirmApplyId === msg.id
                          ? `Replace ${activeRobot.components.length} modules?`
                          : `Apply to ${activeRobot.name}`}
                      </Button>
                    )}
                  </div>

                  {msg.response &&
                    (msg.response.suggestedChassis ||
                      (msg.response.suggestedComponents && msg.response.suggestedComponents.length > 0)) && (
                      <div className="flex flex-wrap gap-1.5 font-mono-tech text-[10px]">
                        {msg.response.suggestedChassis && (
                          <Badge tone="blue">{msg.response.suggestedChassis}</Badge>
                        )}
                        {Array.from(
                          new Set<string>(
                            (msg.response.suggestedComponents || []).map((c) => String(c.componentId))
                          )
                        ).map((cid) => (
                          <Badge key={cid} tone="lime">
                            {cid}
                          </Badge>
                        ))}
                      </div>
                    )}

                  <p className="text-[var(--text-primary)] leading-relaxed">{msg.text}</p>

                  {msg.response?.tips && msg.response.tips.length > 0 && (
                    <ul className="space-y-1 text-[var(--text-secondary)] list-disc pl-4">
                      {msg.response.tips.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            )}

            {loading && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-4/5" />
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2 shrink-0 pt-1">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAsk()}
            maxLength={500}
            placeholder="Ask for a robot build, Blockly logic, or failure diagnosis..."
            className="flex-1 h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
          <Button variant="primary" size="sm" loading={loading} onClick={() => handleAsk()} className="h-10 px-4">
            <Send className="h-3.5 w-3.5" /> Ask
          </Button>
        </div>
      </Panel>
    </ModalShell>
  );
};
