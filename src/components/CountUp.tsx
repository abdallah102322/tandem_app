import { useEffect, useRef, useState } from "react";

interface CountUpProps {
  value: number;
  format: (value: number) => string;
  duration?: number;
  className?: string;
}

/** Smoothly rolls a number to its new value. Falls back instantly for reduced motion. */
export function CountUp({ value, format, duration = 850, className }: CountUpProps) {
  const [display, setDisplay] = useState(0);
  const shown = useRef(0);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      shown.current = value;
      setDisplay(value);
      return;
    }
    const from = shown.current;
    const to = value;
    if (from === to) {
      setDisplay(to);
      return;
    }
    const startedAt = performance.now();
    if (frame.current !== null) cancelAnimationFrame(frame.current);

    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (to - from) * eased);
      shown.current = next;
      setDisplay(next);
      if (t < 1) {
        frame.current = requestAnimationFrame(tick);
      } else {
        shown.current = to;
      }
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [value, duration]);

  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {format(display)}
    </span>
  );
}
