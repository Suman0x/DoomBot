import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import { soundEngine } from '../../utils/sound';

export interface AnimatedSelectOption {
  value: string;
  label: string;
  subLabel?: string;
  icon?: React.ReactNode;
}

interface AnimatedSelectProps {
  value: string;
  options: AnimatedSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  menuAlign?: 'left' | 'right';
  size?: 'sm' | 'md';
  minMenuWidth?: string;
  renderTriggerContent?: (selected?: AnimatedSelectOption) => React.ReactNode;
}

export const AnimatedSelect: React.FC<AnimatedSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  className = '',
  menuAlign = 'left',
  size = 'sm',
  minMenuWidth = 'min-w-[200px]',
  renderTriggerContent,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const heightCls = size === 'sm' ? 'h-9 px-3 text-xs' : 'h-10 px-3.5 text-sm';

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          soundEngine.playSnap();
          setOpen((v) => !v);
        }}
        className={`${heightCls} w-full rounded-full border bg-[var(--bg-panel)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] inline-flex items-center justify-between gap-2 transition-colors cursor-pointer select-none focus:outline-none ${
          open ? 'border-[var(--border-strong)]' : ''
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          {renderTriggerContent ? (
            renderTriggerContent(selected)
          ) : (
            <>
              {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
              <span className="truncate font-medium">{selected?.label || placeholder}</span>
            </>
          )}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${
            open ? 'rotate-180 text-[var(--text-primary)]' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute top-full mt-2 ${menuAlign === 'right' ? 'right-0' : 'left-0'} ${minMenuWidth} max-h-72 overflow-y-auto no-scrollbar rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-[0_18px_44px_-12px_rgba(0,0,0,0.45)] p-1.5 z-50`}
          >
            {options.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-[var(--text-secondary)] text-center">
                No options
              </div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                return (
                  <motion.button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.14, delay: Math.min(idx * 0.02, 0.12) }}
                    onClick={() => {
                      soundEngine.playSnap();
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/70 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold truncate text-[var(--text-primary)]">
                          {opt.label}
                        </span>
                        {opt.subLabel && (
                          <span className="block text-[10px] font-mono-tech text-[var(--text-secondary)] truncate">
                            {opt.subLabel}
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    )}
                  </motion.button>
                );
              })
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
