import { useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { CalendarDays, Check, LoaderCircle, LockKeyhole, Plus, StickyNote } from "lucide-react";
import { Sheet } from "./Sheet";
import { CategoryIcon } from "./CategoryIcon";
import { api, errorMessage } from "../lib/api";
import { CATEGORY_META, CATEGORY_ORDER, fromDateInputValue, money, parseAmount, toDateInputValue } from "../lib/format";
import { haptics } from "../lib/haptics";
import type { Category, Sale } from "../types";

interface AddSaleSheetProps {
  open: boolean;
  onClose: () => void;
  onAdded: (sale: Sale) => void;
}

const QUICK_AMOUNTS = [100, 250, 500, 1000];

export function AddSaleSheet({ open, onClose, onAdded }: AddSaleSheetProps) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<Category>("client");
  const [note, setNote] = useState("");
  const [dateValue, setDateValue] = useState(() => toDateInputValue(Date.now()));
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const todayValue = toDateInputValue(Date.now());
  const parsed = useMemo(() => parseAmount(amount), [amount]);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setCategory("client");
    setNote("");
    setDateValue(toDateInputValue(Date.now()));
    setAttempted(false);
    setServerError("");
    setBusy(false);
    setJustAdded(false);
  }, [open]);

  // parseAmount treats an empty field as "not yet filled" for live typing; on
  // submit we still owe the person a clear nudge instead of silently doing nothing.
  const amountError = amount.trim() === "" ? "Enter an amount greater than zero." : parsed.error;
  const showAmountError = attempted && Boolean(amountError);

  const quickAdd = (dollars: number) => {
    const current = parsed.cents ?? 0;
    const next = current + dollars * 100;
    const whole = Math.floor(next / 100);
    const frac = next % 100;
    setAmount(frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0")}`);
    setAttempted(false);
    haptics.tap();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    setServerError("");
    if (parsed.error || parsed.cents === null) return;
    if (parsed.cents > 99_999_999_999) {
      setServerError("That amount is too large.");
      return;
    }

    setBusy(true);
    try {
      const occurredAt = fromDateInputValue(dateValue || todayValue);
      const response = await api.post<{ sale: Sale }>("/sales", {
        amountCents: parsed.cents,
        note: note.trim(),
        category,
        occurredAt,
      });
      setJustAdded(true);
      haptics.success();
      onAdded(response.sale);
      window.setTimeout(() => onClose(), 260);
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log a sale"
      subtitle="Add it to your private vault. Only you can see it."
      size="tall"
    >
      <form className="sale-form" onSubmit={submit} noValidate>
        <div className={`amount-card ${showAmountError ? "has-error" : ""}`}>
          <label htmlFor="sale-amount" className="amount-label">
            How much did you make?
          </label>
          <div className="amount-input-row">
            <span className="amount-currency" aria-hidden="true">
              $
            </span>
            <input
              id="sale-amount"
              data-autofocus
              className="amount-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value.replace(/[^\d.,]/g, "").slice(0, 15));
                setServerError("");
              }}
              aria-invalid={Boolean(showAmountError)}
              aria-describedby={showAmountError ? "sale-amount-error" : undefined}
            />
          </div>
          {showAmountError ? (
            <p className="field-error amount-error" id="sale-amount-error" role="alert">
              {amountError}
            </p>
          ) : (
            <div className="quick-amounts">
              {QUICK_AMOUNTS.map((dollars) => (
                <button key={dollars} type="button" onClick={() => quickAdd(dollars)}>
                  <Plus size={12} /> ${dollars.toLocaleString("en-US")}
                </button>
              ))}
              {parsed.cents !== null && !parsed.error && (
                <span className="amount-preview">
                  <Check size={12} /> {money(parsed.cents, { exact: true })}
                </span>
              )}
            </div>
          )}
        </div>

        {serverError && (
          <div className="form-banner form-banner-error" role="alert">
            {serverError}
          </div>
        )}

        <fieldset className="category-field">
          <legend className="field-label">What kind of sale?</legend>
          <div className="category-chips">
            {CATEGORY_ORDER.map((item) => (
              <button
                key={item}
                type="button"
                className={`category-chip ${category === item ? "is-active" : ""}`}
                onClick={() => setCategory(item)}
                aria-pressed={category === item}
              >
                <CategoryIcon category={item} size={15} />
                {CATEGORY_META[item].label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor="sale-note" className="field-label">
            Note <span className="optional">optional</span>
          </label>
          <div className="input-shell">
            <span className="input-icon" aria-hidden="true">
              <StickyNote size={17} />
            </span>
            <input
              id="sale-note"
              className="input"
              type="text"
              placeholder="e.g. Northwind — brand sprint"
              value={note}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="sale-date" className="field-label">
            When did it land?
          </label>
          <div className="input-shell">
            <span className="input-icon" aria-hidden="true">
              <CalendarDays size={17} />
            </span>
            <input
              id="sale-date"
              className="input input-date"
              type="date"
              value={dateValue}
              max={todayValue}
              onChange={(event) => setDateValue(event.target.value)}
            />
          </div>
        </div>

        <motion.button
          type="submit"
          className={`btn btn-primary btn-block btn-add ${justAdded ? "is-added" : ""}`}
          disabled={busy || justAdded}
          whileTap={busy ? undefined : { scale: 0.98 }}
        >
          {busy ? (
            <>
              <LoaderCircle size={18} className="spin" /> Adding…
            </>
          ) : justAdded ? (
            <>
              <Check size={18} /> Added to your vault
            </>
          ) : (
            <>
              <LockKeyhole size={17} /> Add to my vault
            </>
          )}
        </motion.button>
        <p className="form-privacy">
          <LockKeyhole size={13} /> Private until you both turn your reveal keys.
        </p>
      </form>
    </Sheet>
  );
}
