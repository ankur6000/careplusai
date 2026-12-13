import React from 'react';
import { motion } from 'motion/react';

interface ClinicalPreloaderProps {
  label?: string;
  sublabel?: string;
  fullscreen?: boolean;
}

export const ClinicalPreloader: React.FC<ClinicalPreloaderProps> = ({
  label = 'Loading Clinical Workspace',
  sublabel = 'Verifying session credentials, consultation schedules, and medical records',
  fullscreen = true,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-md dark:bg-slate-950/75'
          : 'glass-panel-warm flex flex-col items-center justify-center rounded-2xl p-10 text-center'
      }
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel-warm mx-4 flex w-full max-w-sm flex-col items-center rounded-2xl p-7 text-center"
      >
        <div className="relative flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-cyan-400/25 via-sky-500/20 to-indigo-500/25 blur-md" />
          <svg
            viewBox="0 0 64 64"
            className="relative h-16 w-16"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="careplusCrossGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#00d2b8" />
                <stop offset="55%" stopColor="#3a86ff" />
                <stop offset="100%" stopColor="#7b2cbf" />
              </linearGradient>
            </defs>
            <rect
              x="6"
              y="6"
              width="52"
              height="52"
              rx="14"
              fill="rgba(255,255,255,0.12)"
              stroke="url(#careplusCrossGrad)"
              strokeWidth="1.5"
            />
            <g className="careplus-cross-morph">
              <path
                d="M28 18h8v10h10v8H36v10h-8V36H18v-8h10V18z"
                fill="url(#careplusCrossGrad)"
              />
            </g>
          </svg>
        </div>

        {/* Animated ECG Heartbeat Wave */}
        <svg
          viewBox="0 0 220 36"
          className="mt-4 h-8 w-52 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="careplusEcgGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00d2b8" />
              <stop offset="50%" stopColor="#3a86ff" />
              <stop offset="100%" stopColor="#00d2b8" />
            </linearGradient>
          </defs>
          <path
            d="M0 18 H52 L64 18 L72 6 L82 31 L92 12 L98 22 L106 18 H152 L162 18 L168 9 L176 28 L184 15 L190 18 H220"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.14"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M0 18 H52 L64 18 L72 6 L82 31 L92 12 L98 22 L106 18 H152 L162 18 L168 9 L176 28 L184 15 L190 18 H220"
            fill="none"
            stroke="url(#careplusEcgGrad)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="careplus-ecg-path"
          />
        </svg>

        <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-cyan-50">
          {label}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {sublabel}
        </p>
      </motion.div>
    </div>
  );
};

interface InlinePulseLoaderProps {
  label: string;
  className?: string;
}

export const InlinePulseLoader: React.FC<InlinePulseLoaderProps> = ({
  label,
  className = '',
}) => (
  <span className={`inline-flex items-center gap-2 whitespace-nowrap ${className}`}>
    <svg viewBox="0 0 42 18" className="h-4 w-8 shrink-0" aria-hidden="true">
      <path
        d="M1 9 H11 L15 3 L20 15 L25 6 L28 9 H41"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="careplus-ecg-path"
      />
    </svg>
    <span>{label}</span>
  </span>
);
