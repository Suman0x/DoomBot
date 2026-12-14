import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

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
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-full transition-all duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-secondary)]/50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer select-none';

  const variants: Record<string, string> = {
    primary:
      'bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:brightness-110 active:scale-[0.97] font-semibold shadow-sm',
    secondary:
      'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] active:scale-[0.98]',
    outline:
      'bg-transparent text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-[0.98]',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/80 active:scale-[0.98]',
    danger: 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/35 hover:bg-[#EF4444]/25 active:scale-[0.98]',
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
    className={`rounded-[22px] border border-[var(--border-subtle)] surface-elevated ${
      elevated ? 'bg-[var(--bg-elevated)]' : 'bg-[var(--bg-panel)]'
    } ${className}`}
    {...rest}
  >
    {children}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse rounded-2xl bg-[var(--bg-elevated)]/75 ${className}`} />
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
        transition={{ duration: 0.16 }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
        className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 6 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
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
    neutral: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
    lime: 'bg-[#A3E635]/15 text-[#4D7C0F] dark:text-[#A3E635] border-[#A3E635]/35',
    blue: 'bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] border-[#2563EB]/35',
    success: 'bg-[#16A34A]/18 text-[#16A34A] dark:text-[#4ADE80] border-[#16A34A]/35',
    warning: 'bg-[#D97706]/18 text-[#D97706] dark:text-[#FBBF24] border-[#D97706]/35',
    danger: 'bg-[#EF4444]/18 text-[#DC2626] dark:text-[#F87171] border-[#EF4444]/35',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${tones[tone]} ${className}`}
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
}> = ({ label, value, max = 100, unit = '', accent = '#60A5FA' }) => {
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
      <div className="h-1.5 w-full rounded-full bg-[var(--bg-main)] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: accent }}
        />
      </div>
    </div>
  );
};

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useUiStore();
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => {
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
              ? 'text-[#4ADE80]'
              : t.variant === 'warning'
                ? 'text-[#FBBF24]'
                : t.variant === 'error'
                  ? 'text-[#F87171]'
                  : 'text-[#60A5FA]';
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 py-3 shadow-xl backdrop-blur-xl"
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
