import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { COMPONENT_MAP, RobotDesign } from '@doombot/shared';
import { Badge, ModalShell, Panel } from './ui/Primitives';
import { Robot3DViewport } from './Robot3DViewport';
import { RobotRadarChart } from './RobotRadarChart';
import { ComponentThumbnailSvg } from './ComponentThumbnailSvg';

interface BlueprintInspectorModalProps {
  robot: RobotDesign | null;
  ownerLabel: string;
  onClose: () => void;
  footerLeft?: React.ReactNode;
  footerRight?: React.ReactNode;
}

export const BlueprintInspectorModal: React.FC<BlueprintInspectorModalProps> = ({
  robot,
  ownerLabel,
  onClose,
  footerLeft,
  footerRight,
}) => {
  useEffect(() => {
    if (!robot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [robot, onClose]);

  return (
    <ModalShell open={Boolean(robot)} onClose={onClose} maxWidth="max-w-4xl">
      {robot && (
        <Panel
          className="w-full bg-[var(--bg-panel)] border-[var(--border-strong)] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold tracking-tight truncate">{robot.name}</h2>
                <Badge tone="lime" className="font-mono-tech tabular-nums">
                  {robot.stats.performanceScore} PWR
                </Badge>
                {robot.isPublished && <Badge tone="blue">Public</Badge>}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {ownerLabel} · {robot.components.length} modules ·{' '}
                {robot.program?.compiled?.blockCount || 0} Blockly blocks
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close blueprint inspector"
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid md:grid-cols-12 gap-5">
            <div className="md:col-span-7 h-72 sm:h-80 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)] overflow-hidden">
              <Robot3DViewport
                chassisType={robot.chassisType}
                components={robot.components}
                appearance={robot.appearance}
                autoRotate
              />
            </div>

            <div className="md:col-span-5 space-y-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 flex justify-center">
                <RobotRadarChart
                  stats={robot.stats}
                  primaryColor={robot.appearance.ledColor}
                  size={180}
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Bill of Materials
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {robot.components.map((c) => {
                    const def = COMPONENT_MAP[c.componentId];
                    if (!def) return null;
                    return (
                      <div
                        key={c.instanceId}
                        className="flex items-center gap-2 px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
                      >
                        <ComponentThumbnailSvg component={def} size={24} />
                        <span className="truncate flex-1">{def.name}</span>
                        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] tabular-nums">
                          {def.weight}kg
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">{footerLeft}</div>
            <div className="flex items-center gap-2">{footerRight}</div>
          </div>
        </Panel>
      )}
    </ModalShell>
  );
};
