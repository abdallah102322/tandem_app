import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import { Delete, LoaderCircle } from "lucide-react";
import { haptics } from "../lib/haptics";

interface PinPadProps {
  value: string;
  onChange: (next: string) => void;
  onComplete: (pin: string) => void;
  shakeKey?: number;
  disabled?: boolean;
  busy?: boolean;
  tone?: "volt" | "coral";
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

export function PinPad({
  value,
  onChange,
  onComplete,
  shakeKey = 0,
  disabled = false,
  busy = false,
  tone = "volt",
}: PinPadProps) {
  const controls = useAnimationControls();
  const valueRef = useRef(value);
  const completeRef = useRef(onComplete);
  const submittedRef = useRef<string | null>(null);
  valueRef.current = value;
  completeRef.current = onComplete;

  // Shake on a wrong key.
  useEffect(() => {
    if (shakeKey > 0) {
      controls.start({ x: [0, -10, 10, -7, 7, -3, 0], transition: { duration: 0.42 } });
    }
  }, [shakeKey, controls]);

  // Auto-submit the moment the sixth digit lands (once per entry).
  useEffect(() => {
    if (value.length < 6) {
      submittedRef.current = null;
      return;
    }
    if (value.length === 6 && !disabled && !busy && submittedRef.current !== value) {
      submittedRef.current = value;
      completeRef.current(value);
    }
  }, [value, disabled, busy]);

  // Allow a physical keyboard too.
  useEffect(() => {
    if (disabled) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const current = valueRef.current;
      if (/^\d$/.test(event.key)) {
        if (current.length < 6) onChange(current + event.key);
      } else if (event.key === "Backspace") {
        onChange(current.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled, onChange]);

  const press = (key: string) => {
    if (disabled || busy || !key) return;
    haptics.tap();
    if (key === "⌫") {
      onChange(value.slice(0, -1));
    } else if (value.length < 6) {
      onChange(value + key);
    }
  };

  const locked = disabled || busy;

  return (
    <div className={`pinpad pinpad-${tone}`}>
      <motion.div
        className="pin-dots"
        animate={controls}
        role="status"
        aria-label={`Reveal key, ${value.length} of 6 digits entered`}
      >
        {Array.from({ length: 6 }).map((_, index) => {
          const filled = index < value.length;
          const active = index === value.length;
          return (
            <motion.span
              key={index}
              className={`pin-dot ${filled ? "is-filled" : ""} ${active ? "is-active" : ""}`}
              animate={{ scale: filled ? 1 : 0.86 }}
              transition={{ type: "spring", stiffness: 520, damping: 24 }}
            >
              <AnimatePresence>
                {filled && (
                  <motion.span
                    className="pin-dot-core"
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                  />
                )}
              </AnimatePresence>
            </motion.span>
          );
        })}
        {busy && (
          <motion.span
            className="pin-busy"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            aria-hidden="true"
          >
            <LoaderCircle size={16} className="spin" />
          </motion.span>
        )}
      </motion.div>

      <div className="pin-keys" role="group" aria-label="Reveal key keypad">
        {KEYS.map((key, index) =>
          key === "" ? (
            <span key={`gap-${index}`} className="pin-key pin-key-gap" aria-hidden="true" />
          ) : (
            <motion.button
              key={key}
              type="button"
              className={`pin-key ${key === "⌫" ? "pin-key-back" : ""}`}
              onClick={() => press(key)}
              disabled={locked}
              whileTap={{ scale: 0.9 }}
              transition={{ type: "spring", stiffness: 600, damping: 26 }}
              aria-label={key === "⌫" ? "Delete last digit" : `Digit ${key}`}
            >
              {key === "⌫" ? <Delete size={22} strokeWidth={1.8} /> : key}
            </motion.button>
          ),
        )}
      </div>
    </div>
  );
}
