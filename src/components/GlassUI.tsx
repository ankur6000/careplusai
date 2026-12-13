import React from 'react';

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  warm?: boolean;
}

/**
 * Clean single-layer Frosted Glass container (10px blur, 1px luminous border).
 */
export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = '',
  warm = false,
}) => {
  return (
    <div
      className={`${warm ? 'glass-panel-warm' : 'glass-panel'} rounded-2xl ${className}`}
    >
      {children}
    </div>
  );
};

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  children: React.ReactNode;
}

export const GlossyButton: React.FC<GlassButtonProps> = ({
  variant = 'primary',
  className = '',
  children,
  ...rest
}) => {
  const styles =
    variant === 'primary'
      ? 'luminous-cta-btn'
      : variant === 'danger'
        ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white border border-rose-400/50 shadow-sm hover:brightness-105'
        : 'border border-cyan-200/80 dark:border-cyan-500/30 bg-white/85 dark:bg-slate-900/60 text-slate-800 dark:text-cyan-50 hover:bg-cyan-50/90 dark:hover:bg-slate-800/70 shadow-sm';

  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${styles} ${className}`}
    >
      {children}
    </button>
  );
};
