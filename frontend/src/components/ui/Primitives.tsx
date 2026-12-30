import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { soundEngine } from '../../utils/sound';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  onClick,
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap rounded-full transition-all duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-main)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer select-none';

  const variants: Record<string, string> = {
    primary:
      'bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[0_1px_2px_rgba(0,0,0,0.2)] hover:opacity-90 active:scale-[0.97] font-semibold',
    secondary:
      'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.97]',
    outline:
      'bg-transparent text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] active:scale-[0.97]',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-[0.97]',
    danger: 'bg-[#261414] text-[#F08078] border border-[#ED6A60]/45 hover:bg-[#321818] active:scale-[0.97] light:bg-[#FEE2E2] light:text-[#991B1B] light:border-[#FCA5A5] light:hover:bg-[#FECACA]',
  };

  const sizes: Record<string, string> = {
    sm: 'h-8 px-3.5 text-xs',
    md: 'h-9 px-4 text-sm',
    lg: 'h-11 px-6 text-sm',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      onClick={(e) => {
        if (!disabled && !loading) soundEngine.playUiClick();
        onClick?.(e);
      }}
      {...rest}
    >
      {loading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
};

interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}

export const Panel: React.FC<PanelProps> = ({ children, className = '', elevated = false, ...rest }) => (
  <div
    className={`rounded-2xl border border-[var(--border-subtle)] surface-elevated ${
      elevated ? 'bg-[var(--bg-elevated)]' : 'bg-[var(--bg-panel)]'
    } ${className}`}
    {...rest}
  >
    {children}
  </div>
);

const CONTROL_BASE =
  'w-full rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 hover:border-[var(--border-strong)] focus:outline-none focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/20 transition-colors duration-150';

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({ className = '', ...rest }) => (
  <input className={`h-9 px-3 ${CONTROL_BASE} ${className}`} {...rest} />
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className = '', ...rest }) => (
  <textarea className={`p-2.5 ${CONTROL_BASE} ${className}`} {...rest} />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = '', children, ...rest }) => (
  <select className={`h-9 px-3 cursor-pointer ${CONTROL_BASE} ${className}`} {...rest}>
    {children}
  </select>
);

export const Kbd: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <kbd
    className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-[6px] bg-[var(--bg-main)] border border-[var(--border-strong)] font-mono-tech text-[10px] font-semibold text-[var(--text-primary)] leading-none ${className}`}
  >
    {children}
  </kbd>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6 text-center space-y-2.5">
    {icon && (
      <div className="mx-auto h-10 w-10 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]">
        {icon}
      </div>
    )}
    <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
    <p className="text-xs text-[var(--text-secondary)] max-w-xs mx-auto">{description}</p>
    {action && <div className="pt-1">{action}</div>}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton-shimmer rounded-2xl ${className}`} />
);

export const ModalShell: React.FC<{
  open: boolean;
  onClose?: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, maxWidth = 'max-w-lg', children }) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
        className="fixed inset-0 z-[60] bg-black/65 light:bg-slate-900/40 backdrop-blur-[6px] flex items-center justify-center p-4"
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 4 }}
          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
          className={`w-full ${maxWidth}`}
        >
          {children}
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

export const AnimatedTabs: React.FC<{
  layoutId: string;
  tabs: { id: string; label: string; icon?: React.ReactNode }[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ layoutId, tabs, activeId, onChange, className = '' }) => (
  <div className={`inline-flex items-center gap-1 rounded-full glass-pill p-1 ${className}`}>
    {tabs.map((t) => {
      const isActive = t.id === activeId;
      return (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            isActive ? 'text-[var(--pill-active-fg)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isActive && (
            <motion.span
              layoutId={layoutId}
              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
            />
          )}
          <span className="relative z-10 flex items-center gap-1.5">
            {t.icon}
            {t.label}
          </span>
        </button>
      );
    })}
  </div>
);

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'lime' | 'blue' | 'success' | 'warning' | 'danger';
  className?: string;
}> = ({ children, tone = 'neutral', className = '' }) => {
  const tones: Record<string, string> = {
    neutral: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]',
    lime: 'bg-[#12261B] text-[#6CE99E] border-[#6CE99E]/35 light:bg-[#DCFCE7] light:text-[#166534] light:border-[#86EFAC]',
    blue: 'bg-[#13192C] text-[#8FAFFF] border-[#648CFF]/40 light:bg-[#DBEAFE] light:text-[#1E40AF] light:border-[#93C5FD]',
    success: 'bg-[#6CE99E] text-[#09090B] border-transparent font-semibold light:bg-[#DCFCE7] light:text-[#166534] light:border-[#86EFAC]',
    warning: 'bg-[#262010] text-[#FBE178] border-[#FBE178]/40 light:bg-[#FEF3C7] light:text-[#92400E] light:border-[#FCD34D]',
    danger: 'bg-[#281313] text-[#F08078] border-[#ED6A60]/45 light:bg-[#FEE2E2] light:text-[#991B1B] light:border-[#FCA5A5]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.01em] border ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const StatBar: React.FC<{
  label: string;
  value: number;
  max?: number;
  unit?: string;
  accent?: string;
}> = ({ label, value, max = 100, unit = '', accent = 'var(--accent-primary)' }) => {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono-tech text-[var(--text-primary)] font-medium">
          {value}
          {unit}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-[var(--bg-main)] overflow-hidden border border-[var(--border-subtle)]">
        <div
          className="h-full rounded-full transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ width: `${pct}%`, backgroundColor: accent }}
        />
      </div>
    </div>
  );
};

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast, toastPosition } = useUiStore();
  const visibleToasts = toasts.slice(-3);
  const posClass =
    toastPosition === 'bottom-center'
      ? 'fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none'
      : toastPosition === 'bottom-right'
        ? 'fixed bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none'
        : 'fixed top-20 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none';
  return (
    <div className={posClass} aria-live="polite" aria-atomic="true">
      <AnimatePresence>
        {visibleToasts.map((t) => {
          const Icon =
            t.variant === 'success'
              ? CheckCircle2
              : t.variant === 'warning'
                ? AlertTriangle
                : t.variant === 'error'
                  ? AlertCircle
                  : Info;
          const color =
            t.variant === 'success'
              ? 'text-[var(--tone-green)]'
              : t.variant === 'warning'
                ? 'text-[var(--tone-amber)]'
                : t.variant === 'error'
                  ? 'text-[var(--tone-red)]'
                  : 'text-[var(--tone-blue)]';
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 py-3 surface-elevated"
            >
              <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${color}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">{t.title}</p>
                {t.description && (
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{t.description}</p>
                )}
              </div>
              <button
                onClick={() => removeToast(t.id)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Close notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
