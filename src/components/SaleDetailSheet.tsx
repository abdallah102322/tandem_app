import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { CalendarClock, LoaderCircle, LockKeyhole, Trash2 } from "lucide-react";
import { Sheet } from "./Sheet";
import { CategoryIcon } from "./CategoryIcon";
import { CATEGORY_META, dayLabel, money, timeLabel } from "../lib/format";
import type { Sale } from "../types";

interface SaleDetailSheetProps {
  sale: Sale | null;
  onClose: () => void;
  onDelete: (sale: Sale) => Promise<void>;
}

export function SaleDetailSheet({ sale, onClose, onDelete }: SaleDetailSheetProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sale) return;
    setConfirming(false);
    setBusy(false);
  }, [sale]);

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 7000);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const handleDelete = async () => {
    if (!sale) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    try {
      await onDelete(sale);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={Boolean(sale)} onClose={onClose} title="Sale details" subtitle="Private entry in your vault.">
      {sale && (
        <div className="sale-detail">
          <div className="sale-detail-amount">
            <span className="sale-detail-badge">
              <CategoryIcon category={sale.category} size={14} /> {CATEGORY_META[sale.category].label}
            </span>
            <strong>{money(sale.amountCents, { exact: true })}</strong>
            <p>{sale.note || "No note added"}</p>
          </div>

          <div className="detail-rows">
            <div className="detail-row">
              <span>
                <CalendarClock size={16} /> Logged
              </span>
              <strong>
                {dayLabel(sale.occurredAt)} · {timeLabel(sale.occurredAt)}
              </strong>
            </div>
            <div className="detail-row">
              <span>
                <LockKeyhole size={16} /> Visibility
              </span>
              <strong>Only you</strong>
            </div>
          </div>

          <motion.button
            type="button"
            className={`btn btn-block ${confirming ? "btn-danger" : "btn-ghost-danger"}`}
            onClick={handleDelete}
            disabled={busy}
            whileTap={busy ? undefined : { scale: 0.98 }}
          >
            {busy ? (
              <>
                <LoaderCircle size={17} className="spin" /> Removing…
              </>
            ) : confirming ? (
              <>
                <Trash2 size={17} /> Tap again to remove this sale
              </>
            ) : (
              <>
                <Trash2 size={17} /> Remove sale
              </>
            )}
          </motion.button>
          <button type="button" className="btn btn-ghost btn-block" onClick={onClose} disabled={busy}>
            Keep it
          </button>
        </div>
      )}
    </Sheet>
  );
}
