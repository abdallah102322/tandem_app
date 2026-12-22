import { useId, useRef, useState } from "react";

interface PinFieldProps {
  label: string;
  value: string;
  onChange: (digits: string) => void;
  error?: string;
  hint?: string;
  tone?: "volt" | "coral";
  autoFocus?: boolean;
}

/** A six-digit code field styled as tactile boxes, backed by one real numeric input. */
export function PinField({ label, value, onChange, error, hint, tone = "volt", autoFocus }: PinFieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  return (
    <div className={`field pin-field-wrap pin-field-${tone}`}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div
        className={`pin-field ${focused ? "is-focused" : ""} ${error ? "has-error" : ""}`}
        onClick={() => inputRef.current?.focus()}
      >
        {Array.from({ length: 6 }).map((_, index) => {
          const filled = index < value.length;
          const active = focused && index === value.length;
          return (
            <span key={index} className={`pin-box ${filled ? "is-filled" : ""} ${active ? "is-active" : ""}`}>
              {filled ? "•" : ""}
            </span>
          );
        })}
        <input
          ref={inputRef}
          id={id}
          className="pin-field-input"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={6}
          value={value}
          autoFocus={autoFocus}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
      </div>
      {error ? (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
