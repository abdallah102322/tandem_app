import { motion } from "motion/react";
import { LockKeyhole, Plus, Wallet } from "lucide-react";

export type Tab = "vault" | "reveal";

interface BottomNavProps {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onAdd: () => void;
  addOpen: boolean;
  revealAlert: "none" | "waiting" | "ready" | "open";
}

export function BottomNav({ tab, onTab, onAdd, addOpen, revealAlert }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary">
      <button
        type="button"
        className={`nav-item ${tab === "vault" ? "is-active" : ""}`}
        onClick={() => onTab("vault")}
        aria-current={tab === "vault" ? "page" : undefined}
      >
        {tab === "vault" && (
          <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: "spring", stiffness: 480, damping: 36 }} />
        )}
        <span className="nav-icon">
          <Wallet size={21} strokeWidth={1.9} />
        </span>
        <span className="nav-label">Vault</span>
      </button>

      <motion.button
        type="button"
        className="nav-add"
        onClick={onAdd}
        aria-label="Log a sale"
        whileTap={{ scale: 0.9 }}
        animate={{ rotate: addOpen ? 45 : 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 24 }}
      >
        <Plus size={27} strokeWidth={2.4} />
      </motion.button>

      <button
        type="button"
        className={`nav-item ${tab === "reveal" ? "is-active" : ""}`}
        onClick={() => onTab("reveal")}
        aria-current={tab === "reveal" ? "page" : undefined}
      >
        {tab === "reveal" && (
          <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: "spring", stiffness: 480, damping: 36 }} />
        )}
        <span className="nav-icon">
          <LockKeyhole size={20} strokeWidth={1.9} />
          {revealAlert !== "none" && (
            <span className={`nav-dot nav-dot-${revealAlert}`} aria-hidden="true" />
          )}
        </span>
        <span className="nav-label">Reveal</span>
      </button>
    </nav>
  );
}
