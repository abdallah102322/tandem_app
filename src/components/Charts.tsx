import type { ReactNode } from "react";
import { motion } from "motion/react";
import type { DailyPoint } from "../types";
import { money, moneyShort } from "../lib/format";

interface BarChartProps {
  data: DailyPoint[];
  tone?: "volt" | "coral";
  height?: number;
  compact?: boolean;
}

/** Seven-day bar chart with a soft highlight on today and tap/hover tooltips. */
export function BarChart({ data, tone = "volt", height = 128, compact = false }: BarChartProps) {
  const max = Math.max(...data.map((d) => d.amountCents), 1);
  return (
    <div className={`bars bars-${tone} ${compact ? "bars-compact" : ""}`} style={{ height }} role="img" aria-label="Sales over the last seven days">
      {data.map((point, index) => {
        const ratio = point.amountCents / max;
        const barHeight = point.amountCents > 0 ? Math.max(7, Math.round(ratio * 100)) : 3;
        return (
          <div className="bar-col" key={point.dateKey} title={`${point.label}: ${money(point.amountCents)}`}>
            <div className="bar-track">
              <motion.div
                className={`bar-fill ${point.isToday ? "is-today" : ""} ${point.amountCents === 0 ? "is-empty" : ""}`}
                initial={{ height: 0, opacity: 0.4 }}
                animate={{ height: `${barHeight}%`, opacity: 1 }}
                transition={{ delay: 0.08 * index, type: "spring", stiffness: 180, damping: 22 }}
              >
                {point.isToday && point.amountCents > 0 && !compact && (
                  <span className="bar-tip">{moneyShort(point.amountCents)}</span>
                )}
              </motion.div>
            </div>
            <span className={`bar-label ${point.isToday ? "is-today" : ""}`}>
              {point.isToday ? "Today" : point.label.slice(0, 1)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface MiniBarsProps {
  data: DailyPoint[];
  tone?: "volt" | "coral";
}

/** Tiny seven-column sparkline used on reveal cards. */
export function MiniBars({ data, tone = "volt" }: MiniBarsProps) {
  const max = Math.max(...data.map((d) => d.amountCents), 1);
  return (
    <div className={`mini-bars mini-bars-${tone}`} aria-hidden="true">
      {data.map((point, index) => (
        <motion.span
          key={point.dateKey}
          className={point.isToday ? "is-today" : ""}
          initial={{ height: 2 }}
          animate={{ height: `${Math.max(8, Math.round((point.amountCents / max) * 100))}%` }}
          transition={{ delay: 0.25 + index * 0.05, type: "spring", stiffness: 160, damping: 20 }}
        />
      ))}
    </div>
  );
}

/** Thin progress ring (0..1) for countdowns and score shares. */
export function ProgressRing({
  progress,
  size = 44,
  stroke = 4,
  tone = "volt",
  children,
}: {
  progress: number;
  size?: number;
  stroke?: number;
  tone?: "volt" | "coral" | "cream";
  children?: ReactNode;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className={`ring ring-${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="ring-track" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className="ring-value"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - clamped) }}
          transition={{ duration: 0.35, ease: "linear" }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="ring-content">{children}</span>
    </span>
  );
}
