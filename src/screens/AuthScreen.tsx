import { useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  Ticket,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { Brand } from "../components/Brand";
import { PinField } from "../components/PinField";
import { api, errorMessage } from "../lib/api";
import { monthLabel } from "../lib/format";
import type { AuthResponse } from "../types";

type Mode = "landing" | "create" | "join" | "login";

interface AuthScreenProps {
  initialInvite?: string;
  demoEnabled?: boolean;
  onAuthed: (payload: AuthResponse) => void;
}

interface FieldProps {
  id: string;
  label: string;
  icon: ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  error?: string;
  hint?: string;
  autoComplete?: string;
  inputMode?: "text" | "email" | "numeric";
  autoFocus?: boolean;
  maxLength?: number;
  transform?: (value: string) => string;
  trailing?: ReactNode;
}

function Field({
  id,
  label,
  icon,
  value,
  onChange,
  placeholder,
  type = "text",
  error,
  hint,
  autoComplete,
  inputMode,
  autoFocus,
  maxLength,
  transform,
  trailing,
}: FieldProps) {
  return (
    <div className={`field ${error ? "has-error" : ""}`}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="input-shell">
        <span className="input-icon" aria-hidden="true">
          {icon}
        </span>
        <input
          id={id}
          className="input"
          type={type}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          autoFocus={autoFocus}
          maxLength={maxLength}
          onChange={(event) => onChange(transform ? transform(event.target.value) : event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
        {trailing}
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

function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <motion.div
      className="form-banner form-banner-error"
      role="alert"
      initial={{ opacity: 0, y: -6, height: 0 }}
      animate={{ opacity: 1, y: 0, height: "auto" }}
    >
      {message}
    </motion.div>
  );
}

function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <motion.button type="submit" className="btn btn-primary btn-block" disabled={busy} whileTap={busy ? undefined : { scale: 0.98 }}>
      {busy ? (
        <>
          <LoaderCircle size={18} className="spin" /> Just a moment…
        </>
      ) : (
        <>
          {children} <ArrowRight size={18} />
        </>
      )}
    </motion.button>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({ initialInvite = "", demoEnabled = true, onAuthed }: AuthScreenProps) {
  const [mode, setMode] = useState<Mode>(initialInvite ? "join" : "landing");
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [duoName, setDuoName] = useState("");
  const [inviteCode, setInviteCode] = useState(initialInvite.toUpperCase().slice(0, 6));
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  const go = (next: Mode) => {
    setMode(next);
    setFormError("");
    setErrors({});
    setStep(1);
    setShowPassword(false);
    if (next !== "join") {
      setPin("");
      setConfirmPin("");
    }
  };

  const setFieldError = (key: string, message: string) => {
    setErrors((prev) => ({ ...prev, [key]: message }));
  };

  const validateAccount = () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Tell us your name (2+ characters).";
    if (!EMAIL_RE.test(email.trim())) next.email = "Enter a valid email address.";
    if (password.length < 8) next.password = "Use at least 8 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleCreateNext = (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (validateAccount()) setStep(2);
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    const baseErrors: Record<string, string> = {};
    if (duoName.trim().length < 2) baseErrors.duoName = "Give your duo a name (2+ characters).";
    if (!/^\d{6}$/.test(pin)) baseErrors.pin = "Your reveal key must be exactly 6 digits.";
    if (confirmPin !== pin) baseErrors.confirmPin = "Those keys don't match yet.";
    setErrors(baseErrors);
    if (Object.keys(baseErrors).length > 0) return;

    setBusy("form");
    try {
      const payload = await api.post<AuthResponse>("/auth/register", {
        mode: "create",
        name: name.trim(),
        email: email.trim(),
        password,
        duoName: duoName.trim(),
        pin,
      });
      onAuthed(payload);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "EMAIL_TAKEN") setFieldError("email", "That email already has an account. Try signing in.");
      else setFormError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const handleJoin = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    const next: Record<string, string> = {};
    if (inviteCode.length !== 6) next.inviteCode = "Invite codes are 6 characters.";
    if (name.trim().length < 2) next.name = "Tell us your name (2+ characters).";
    if (!EMAIL_RE.test(email.trim())) next.email = "Enter a valid email address.";
    if (password.length < 8) next.password = "Use at least 8 characters.";
    if (!/^\d{6}$/.test(pin)) next.pin = "Choose a 6-digit reveal key.";
    if (confirmPin !== pin) next.confirmPin = "Those keys don't match yet.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy("form");
    try {
      const payload = await api.post<AuthResponse>("/auth/register", {
        mode: "join",
        name: name.trim(),
        email: email.trim(),
        password,
        inviteCode: inviteCode.toUpperCase(),
        pin,
      });
      onAuthed(payload);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "EMAIL_TAKEN") setFieldError("email", "That email already has an account. Try signing in.");
      else if (code === "INVALID_CODE") setFieldError("inviteCode", "We couldn't find that code. Double-check it with your partner.");
      else if (code === "DUO_FULL") setFieldError("inviteCode", "That duo already has two members.");
      else setFormError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    const next: Record<string, string> = {};
    if (!email.trim()) next.email = "Enter your email.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy("form");
    try {
      const payload = await api.post<AuthResponse>("/auth/login", {
        email: email.trim(),
        password,
      });
      onAuthed(payload);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const enterDemo = async (role: "alex" | "sam") => {
    setFormError("");
    setBusy(`demo-${role}`);
    try {
      const payload = await api.post<AuthResponse>("/auth/demo", { role });
      onAuthed(payload);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const passwordToggle = (
    <button
      type="button"
      className="input-reveal"
      onClick={() => setShowPassword((v) => !v)}
      aria-label={showPassword ? "Hide password" : "Show password"}
      tabIndex={-1}
    >
      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  const formKey = `${mode}-${step}`;

  return (
    <div className={`auth-page ${mode !== "landing" ? "is-form" : ""}`}>
      <div className="ambient" aria-hidden="true">
        <span className="ambient-blob blob-volt" />
        <span className="ambient-blob blob-coral" />
        <span className="ambient-grid" />
      </div>

      <div className="auth-shell">
        <section className="auth-story">
          <Brand size={38} />
          <div className="story-copy">
            <span className="eyebrow">
              <span className="eyebrow-dot" /> Private sales duel
            </span>
            <h1>
              Keep your wins close.
              <br />
              <em>Reveal them together.</em>
            </h1>
            <p className="story-lede">
              A private sales ledger for two. Log every deal and receipt, keep your numbers under lock and key,
              and only see each other's progress when you both turn your keys at the same moment.
            </p>
            <ul className="story-points">
              <li>
                <span className="story-point-icon">
                  <Wallet size={15} />
                </span>
                <span>
                  <strong>Owner-only vaults</strong>
                  Your partner never sees a number until the reveal.
                </span>
              </li>
              <li>
                <span className="story-point-icon">
                  <KeyRound size={15} />
                </span>
                <span>
                  <strong>Dual-key reveal</strong>
                  Two private keys, turned together, open both books.
                </span>
              </li>
              <li>
                <span className="story-point-icon">
                  <ShieldCheck size={15} />
                </span>
                <span>
                  <strong>Seals itself again</strong>
                  The shared view locks automatically after ten minutes.
                </span>
              </li>
            </ul>
          </div>

          <div className="duo-preview" aria-hidden="true">
            <div className="preview-card preview-mine">
              <div className="preview-card-top">
                <span className="preview-owner">
                  <span className="preview-dot" /> Your vault
                </span>
                <LockKeyhole size={14} />
              </div>
              <span className="preview-period">{monthLabel()}</span>
              <span className="preview-amount">
                $8,4<span className="preview-mask">•••</span>
              </span>
              <div className="preview-bars">
                {[36, 62, 44, 78, 52, 92, 68].map((h, i) => (
                  <span key={i} style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>

            <div className="preview-bridge">
              <motion.span
                className="preview-bridge-ring"
                animate={{ rotate: 360 }}
                transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
              >
                <KeyRound size={17} />
              </motion.span>
              <span>Turn together</span>
            </div>

            <div className="preview-card preview-theirs">
              <div className="preview-card-top">
                <span className="preview-owner">
                  <span className="preview-dot" /> Sam's vault
                </span>
                <LockKeyhole size={14} />
              </div>
              <span className="preview-period">{monthLabel()}</span>
              <span className="preview-amount">
                $9,1<span className="preview-mask">•••</span>
              </span>
              <div className="preview-bars">
                {[58, 40, 72, 48, 86, 60, 96].map((h, i) => (
                  <span key={i} style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="auth-card-wrap">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={formKey}
              className="auth-card"
              initial={{ opacity: 0, y: 18, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.99 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {mode === "landing" && (
                <>
                  <span className="card-eyebrow">
                    <Sparkles size={14} /> Two people. Two keys.
                  </span>
                  <h2 className="card-title">Start your private duel.</h2>
                  <p className="card-sub">
                    Create a duo, invite your friend with one code, and keep every sale between the two of you.
                  </p>
                  <div className="auth-actions">
                    <motion.button type="button" className="btn btn-primary btn-block" onClick={() => go("create")} whileTap={{ scale: 0.98 }}>
                      Create your duo <ArrowRight size={18} />
                    </motion.button>
                    <motion.button type="button" className="btn btn-ghost btn-block" onClick={() => go("join")} whileTap={{ scale: 0.98 }}>
                      <Ticket size={18} /> Join with an invite code
                    </motion.button>
                  </div>
                  <p className="auth-switch">
                    Already have an account?{" "}
                    <button type="button" onClick={() => go("login")}>
                      Sign in
                    </button>
                  </p>

                  {demoEnabled && (
                    <>
                      <div className="auth-divider">
                        <span>or peek at the live demo</span>
                      </div>
                      <div className="demo-panel">
                        <div className="demo-head">
                          <span className="demo-head-icon">
                            <Sparkles size={15} />
                          </span>
                          <div>
                            <strong>Studio Showdown</strong>
                            <span>A demo duo with dummy sales</span>
                          </div>
                        </div>
                        <div className="demo-actions">
                          <button type="button" onClick={() => enterDemo("alex")} disabled={busy !== null}>
                            {busy === "demo-alex" ? <LoaderCircle size={15} className="spin" /> : <span className="demo-dot demo-dot-volt" />}
                            Enter as Alex
                          </button>
                          <button type="button" onClick={() => enterDemo("sam")} disabled={busy !== null}>
                            {busy === "demo-sam" ? <LoaderCircle size={15} className="spin" /> : <span className="demo-dot demo-dot-coral" />}
                            Enter as Sam
                          </button>
                        </div>
                        <p className="demo-note">
                          Open Alex in one tab and Sam in another. Reveal keys: Alex <code>246810</code> · Sam <code>135790</code>.
                        </p>
                        <ErrorBanner message={formError} />
                      </div>
                    </>
                  )}
                  {!demoEnabled && <ErrorBanner message={formError} />}
                </>
              )}

              {mode === "create" && step === 1 && (
                <form onSubmit={handleCreateNext} noValidate>
                  <div className="card-topline">
                    <button type="button" className="text-back" onClick={() => go("landing")}>
                      <ArrowLeft size={16} /> Back
                    </button>
                    <div className="step-dots" aria-label="Step 1 of 2">
                      <span className="is-active" />
                      <span />
                    </div>
                  </div>
                  <h2 className="card-title">Make it yours.</h2>
                  <p className="card-sub">First, your side of the duo. You'll add your partner on the next step.</p>
                  <ErrorBanner message={formError} />
                  <div className="form-stack">
                    <Field
                      id="create-name"
                      label="Your name"
                      icon={<User size={17} />}
                      value={name}
                      onChange={setName}
                      placeholder="Alex Rivera"
                      autoComplete="name"
                      error={errors.name}
                      autoFocus
                    />
                    <Field
                      id="create-email"
                      label="Email"
                      icon={<Mail size={17} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="you@example.com"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      error={errors.email}
                    />
                    <Field
                      id="create-password"
                      label="Password"
                      icon={<LockKeyhole size={17} />}
                      value={password}
                      onChange={setPassword}
                      placeholder="At least 8 characters"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      error={errors.password}
                      hint="Used to sign in and manage your account."
                      trailing={passwordToggle}
                    />
                  </div>
                  <SubmitButton busy={busy === "form"}>Next: your duo</SubmitButton>
                  <p className="auth-switch">
                    Already have an account?{" "}
                    <button type="button" onClick={() => go("login")}>
                      Sign in
                    </button>
                  </p>
                </form>
              )}

              {mode === "create" && step === 2 && (
                <form onSubmit={handleCreate} noValidate>
                  <div className="card-topline">
                    <button type="button" className="text-back" onClick={() => setStep(1)}>
                      <ArrowLeft size={16} /> Back
                    </button>
                    <div className="step-dots" aria-label="Step 2 of 2">
                      <span className="is-done" />
                      <span className="is-active" />
                    </div>
                  </div>
                  <h2 className="card-title">Name your duo.</h2>
                  <p className="card-sub">Then choose your private reveal key. Your partner will choose their own.</p>
                  <ErrorBanner message={formError} />
                  <div className="form-stack">
                    <Field
                      id="create-duo"
                      label="Duo name"
                      icon={<Users size={17} />}
                      value={duoName}
                      onChange={setDuoName}
                      placeholder="e.g. Studio Showdown"
                      error={errors.duoName}
                      maxLength={32}
                      autoFocus
                    />
                    <PinField
                      label="Your reveal key"
                      value={pin}
                      onChange={(digits) => {
                        setPin(digits);
                        setErrors((prev) => ({ ...prev, pin: "" }));
                      }}
                      error={errors.pin}
                      hint="6 digits. Keep it to yourself — it's your key at every reveal."
                      tone="volt"
                    />
                    <PinField
                      label="Confirm reveal key"
                      value={confirmPin}
                      onChange={(digits) => {
                        setConfirmPin(digits);
                        setErrors((prev) => ({ ...prev, confirmPin: "" }));
                      }}
                      error={errors.confirmPin}
                      tone="volt"
                    />
                  </div>
                  <div className="info-strip">
                    <ShieldCheck size={16} />
                    <span>One key opens nothing. Both keys, turned within 90 seconds, open both vaults for 10 minutes.</span>
                  </div>
                  <SubmitButton busy={busy === "form"}>Create our duo</SubmitButton>
                </form>
              )}

              {mode === "join" && (
                <form onSubmit={handleJoin} noValidate>
                  <div className="card-topline">
                    <button type="button" className="text-back" onClick={() => go("landing")}>
                      <ArrowLeft size={16} /> Back
                    </button>
                    <span className="card-step-tag">Joining a duo</span>
                  </div>
                  <h2 className="card-title">Join the duel.</h2>
                  <p className="card-sub">Your partner set up the duo. Add your details and pick your own secret key.</p>
                  <ErrorBanner message={formError} />
                  <div className="form-stack">
                    <Field
                      id="join-code"
                      label="Invite code"
                      icon={<Ticket size={17} />}
                      value={inviteCode}
                      onChange={setInviteCode}
                      placeholder="6-character code"
                      autoComplete="off"
                      maxLength={6}
                      transform={(value) => value.toUpperCase().replace(/[^A-Z0-9]/g, "")}
                      error={errors.inviteCode}
                      autoFocus={Boolean(initialInvite)}
                    />
                    <Field
                      id="join-name"
                      label="Your name"
                      icon={<User size={17} />}
                      value={name}
                      onChange={setName}
                      placeholder="Sam Okafor"
                      autoComplete="name"
                      error={errors.name}
                    />
                    <Field
                      id="join-email"
                      label="Email"
                      icon={<Mail size={17} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="you@example.com"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      error={errors.email}
                    />
                    <Field
                      id="join-password"
                      label="Password"
                      icon={<LockKeyhole size={17} />}
                      value={password}
                      onChange={setPassword}
                      placeholder="At least 8 characters"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      error={errors.password}
                      trailing={passwordToggle}
                    />
                    <PinField
                      label="Your reveal key"
                      value={pin}
                      onChange={(digits) => {
                        setPin(digits);
                        setErrors((prev) => ({ ...prev, pin: "" }));
                      }}
                      error={errors.pin}
                      hint="6 digits, known only to you."
                      tone="coral"
                    />
                    <PinField
                      label="Confirm reveal key"
                      value={confirmPin}
                      onChange={(digits) => {
                        setConfirmPin(digits);
                        setErrors((prev) => ({ ...prev, confirmPin: "" }));
                      }}
                      error={errors.confirmPin}
                      tone="coral"
                    />
                  </div>
                  <SubmitButton busy={busy === "form"}>Join the duo</SubmitButton>
                  <p className="auth-switch">
                    Already have an account?{" "}
                    <button type="button" onClick={() => go("login")}>
                      Sign in
                    </button>
                  </p>
                </form>
              )}

              {mode === "login" && (
                <form onSubmit={handleLogin} noValidate>
                  <div className="card-topline">
                    <button type="button" className="text-back" onClick={() => go("landing")}>
                      <ArrowLeft size={16} /> Back
                    </button>
                  </div>
                  <h2 className="card-title">Welcome back.</h2>
                  <p className="card-sub">Your vault is exactly as private as you left it.</p>
                  <ErrorBanner message={formError} />
                  <div className="form-stack">
                    <Field
                      id="login-email"
                      label="Email"
                      icon={<Mail size={17} />}
                      value={email}
                      onChange={setEmail}
                      placeholder="you@example.com"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      error={errors.email}
                      autoFocus
                    />
                    <Field
                      id="login-password"
                      label="Password"
                      icon={<LockKeyhole size={17} />}
                      value={password}
                      onChange={setPassword}
                      placeholder="Your password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      error={errors.password}
                      trailing={passwordToggle}
                    />
                  </div>
                  <SubmitButton busy={busy === "form"}>Unlock my vault</SubmitButton>
                  <p className="auth-switch">
                    New to Tandem?{" "}
                    <button type="button" onClick={() => go("create")}>
                      Create a duo
                    </button>
                  </p>
                </form>
              )}
            </motion.div>
          </AnimatePresence>
          <p className="auth-footnote">
            <ShieldCheck size={13} /> Your sales are visible only to you until you both turn your keys.
          </p>
        </section>
      </div>
    </div>
  );
}
