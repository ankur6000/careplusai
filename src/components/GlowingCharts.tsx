import React, { useId } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface GlowingRadialGaugeProps {
  value: number; // 0-100
  label: string;
  sublabel?: string;
  size?: number;
  accent?: 'cyan' | 'violet' | 'emerald';
}

export const GlowingRadialGauge: React.FC<GlowingRadialGaugeProps> = ({
  value,
  label,
  sublabel,
  size = 136,
  accent = 'cyan',
}) => {
  const uid = useId().replace(/:/g, '');
  const clamped = Math.max(0, Math.min(100, value));
  const strokeWidth = 10;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const stops =
    accent === 'violet'
      ? ['#0284C7', '#2563EB', '#06B6D4']
      : accent === 'emerald'
        ? ['#00D2B8', '#10B981', '#0284C7']
        : ['#00D2B8', '#0284C7', '#2563EB'];

  return (
    <div className="flex flex-col items-center justify-center">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} className="-rotate-90 overflow-visible">
          <defs>
            <linearGradient id={`ring-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={stops[0]} />
              <stop offset="55%" stopColor={stops[1]} />
              <stop offset="100%" stopColor={stops[2]} />
            </linearGradient>
            <filter id={`glow-${uid}`} x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            className="text-slate-200/80 dark:text-cyan-950/80"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`url(#ring-${uid})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            filter={`url(#glow-${uid})`}
            style={{ transition: 'stroke-dashoffset 650ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-2xl font-bold text-slate-900 dark:text-cyan-50 tabular-nums">
            {clamped}%
          </span>
          {sublabel && (
            <span className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-cyan-200/75">
              {sublabel}
            </span>
          )}
        </div>
      </div>
      <p className="mt-2.5 text-center text-xs font-semibold text-slate-700 dark:text-cyan-100">
        {label}
      </p>
    </div>
  );
};

interface GlowingSplineChartProps {
  data: Array<Record<string, string | number>>;
  xKey: string;
  yKey: string;
  seriesName: string;
  secondaryKey?: string;
  secondaryName?: string;
  height?: number;
  emptyLabel?: string;
}

export const GlowingSplineChart: React.FC<GlowingSplineChartProps> = ({
  data,
  xKey,
  yKey,
  seriesName,
  secondaryKey,
  secondaryName,
  height = 240,
  emptyLabel = 'No recorded telemetry yet.',
}) => {
  const uid = useId().replace(/:/g, '');
  if (data.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex w-full items-center justify-center rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-4 text-center text-xs text-slate-500 dark:border-cyan-500/20 dark:bg-slate-900/40 dark:text-slate-400"
      >
        {emptyLabel}
      </div>
    );
  }
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id={`stroke-${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#00D2B8" />
              <stop offset="55%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
            <linearGradient id={`fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.32} />
              <stop offset="55%" stopColor="#0284C7" stopOpacity={0.14} />
              <stop offset="100%" stopColor="#2563EB" stopOpacity={0.02} />
            </linearGradient>
            <filter id={`splineglow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(14, 165, 233, 0.2)" />
          <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#64748b' }} />
          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip
            contentStyle={{
              backgroundColor: 'rgba(7, 25, 34, 0.94)',
              borderColor: 'rgba(6, 182, 212, 0.35)',
              borderRadius: '12px',
              color: '#ecfeff',
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey={yKey}
            name={seriesName}
            stroke={`url(#stroke-${uid})`}
            strokeWidth={3}
            fill={`url(#fill-${uid})`}
            filter={`url(#splineglow-${uid})`}
            activeDot={{ r: 5, fill: '#00D2B8', stroke: '#ffffff', strokeWidth: 2 }}
          />
          {secondaryKey && (
            <Area
              type="monotone"
              dataKey={secondaryKey}
              name={secondaryName || secondaryKey}
              stroke="#10B981"
              strokeWidth={2}
              fill="rgba(16, 185, 129, 0.12)"
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

interface GlowingBarChartProps {
  data: Array<Record<string, string | number>>;
  xKey: string;
  barKey: string;
  barName: string;
  secondaryKey?: string;
  secondaryName?: string;
  height?: number;
  emptyLabel?: string;
}

export const GlowingBarChart: React.FC<GlowingBarChartProps> = ({
  data,
  xKey,
  barKey,
  barName,
  secondaryKey,
  secondaryName,
  height = 240,
  emptyLabel = 'No distribution records logged yet.',
}) => {
  const uid = useId().replace(/:/g, '');
  if (data.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex w-full items-center justify-center rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-4 text-center text-xs text-slate-500 dark:border-cyan-500/20 dark:bg-slate-900/40 dark:text-slate-400"
      >
        {emptyLabel}
      </div>
    );
  }
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id={`bar1-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00D2B8" />
              <stop offset="65%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
            <linearGradient id={`bar2-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(14, 165, 233, 0.2)" />
          <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#64748b' }} />
          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip
            contentStyle={{
              backgroundColor: 'rgba(7, 25, 34, 0.94)',
              borderColor: 'rgba(6, 182, 212, 0.35)',
              borderRadius: '12px',
              color: '#ecfeff',
              fontSize: '12px',
            }}
          />
          <Bar
            dataKey={barKey}
            name={barName}
            fill={`url(#bar1-${uid})`}
            radius={[6, 6, 0, 0]}
          />
          {secondaryKey && (
            <Bar
              dataKey={secondaryKey}
              name={secondaryName || secondaryKey}
              fill={`url(#bar2-${uid})`}
              radius={[6, 6, 0, 0]}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

interface GlowingRiskRadarProps {
  data: Array<{ metric: string; score: number }>;
  height?: number;
}

export const GlowingRiskRadar: React.FC<GlowingRiskRadarProps> = ({
  data,
  height = 240,
}) => {
  const hasSignal = data.length > 0 && data.some((d) => d.score > 0);
  if (!hasSignal) {
    return (
      <div
        style={{ height }}
        className="flex w-full items-center justify-center rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-4 text-center text-xs text-slate-500 dark:border-cyan-500/20 dark:bg-slate-900/40 dark:text-slate-400"
      >
        No anomaly or fraud risk vectors detected yet.
      </div>
    );
  }
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data}>
          <PolarGrid stroke="rgba(14, 165, 233, 0.25)" />
          <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip
            contentStyle={{
              backgroundColor: 'rgba(7, 25, 34, 0.94)',
              borderColor: 'rgba(6, 182, 212, 0.35)',
              borderRadius: '12px',
              color: '#ecfeff',
              fontSize: '12px',
            }}
          />
          <Radar
            name="Risk Index"
            dataKey="score"
            stroke="#00D2B8"
            strokeWidth={2.5}
            fill="#0284C7"
            fillOpacity={0.3}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
};
