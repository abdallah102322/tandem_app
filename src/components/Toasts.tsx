import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, BellRing, CheckCircle2, Info, X } from "lucide-react";
import type { ToastItem } from "../types";

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon =
            toast.tone === "success"
              ? CheckCircle2
              : toast.tone === "danger"
                ? AlertTriangle
                : toast.tone === "warn"
                  ? AlertTriangle
                  : toast.tone === "nudge"
                    ? BellRing
                    : Info;
          return (
            <motion.div
              key={toast.id}
              layout
              className={`toast toast-${toast.tone}`}
              initial={{ opacity: 0, y: -22, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 460, damping: 32 }}
              role="status"
            >
              <span className="toast-icon">
                <Icon size={17} strokeWidth={2.1} />
              </span>
              <span className="toast-message">{toast.message}</span>
              <button
                type="button"
                className="toast-close"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
