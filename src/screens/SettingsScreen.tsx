import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import {
  ArrowLeft,
  BellRing,
  Check,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  Sparkles,
  Ticket,
  UserRound,
  Users,
} from "lucide-react";
import { Avatar } from "../components/Avatar";
import { Brand } from "../components/Brand";
import { PinField } from "../components/PinField";
import { api, errorMessage } from "../lib/api";
import { copyText } from "../lib/clipboard";
import type { Profile, ToastTone } from "../types";

interface SettingsScreenProps {
  profile: Profile;
  onlineIds: string[];
  onBack: () => void;
  onProfileUpdated: (profile: Profile) => void;
  onOpenInvite: () => void;
  onSignedOut: () => void;
  notify: (message: string, tone?: ToastTone) => void;
}

export function SettingsScreen({
  profile,
  onlineIds,
  onBack,
  onProfileUpdated,
  onOpenInvite,
  onSignedOut,
  notify,
}: SettingsScreenProps) {
  const [name, setName] = useState(profile.user.name);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState("");

  const [password, setPassword] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinErrors, setPinErrors] = useState<Record<string, string>>({});
  const [pinError, setPinError] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [pinSaved, setPinSaved] = useState(false);

  const [signingOut, setSigningOut] = useState(false);
  const [copied, setCopied] = useState(false);

  const nameChanged = name.trim() !== profile.user.name && name.trim().length >= 2;

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setNameError("Your name needs at least 2 characters.");
      return;
    }
    if (!nameChanged) return;
    setSavingName(true);
    setNameError("");
    try {
      const response = await api.patch<{ profile: Profile }>("/me", { name: name.trim() });
      onProfileUpdated(response.profile);
      notify("Name updated.", "success");
    } catch (error) {
      setNameError(errorMessage(error));
    } finally {
      setSavingName(false);
    }
  };

  const savePin = async (event: FormEvent) => {
    event.preventDefault();
    setPinError("");
    setPinSaved(false);
    const next: Record<string, string> = {};
    if (!password) next.password = "Enter your login password.";
    if (!/^\d{6}$/.test(newPin)) next.newPin = "Your new reveal key must be exactly 6 digits.";
    if (confirmPin !== newPin) next.confirmPin = "Those keys don't match yet.";
    setPinErrors(next);
    if (Object.keys(next).length > 0) return;

    setSavingPin(true);
    try {
      await api.post("/me/reveal-pin", { password, newPin });
      setPassword("");
      setNewPin("");
      setConfirmPin("");
      setPinSaved(true);
      notify("Reveal key updated. Use the new key at your next reveal.", "success");
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "INVALID_PASSWORD") setPinErrors({ password: "That login password is incorrect." });
      else setPinError(errorMessage(error));
    } finally {
      setSavingPin(false);
    }
  };

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await api.post("/auth/logout");
    } catch {
      /* even if the call fails, clear locally */
    }
    onSignedOut();
  };

  const copyCode = async () => {
    const ok = await copyText(profile.duo.inviteCode);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <motion.div
      className="screen settings-screen"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className="app-header">
        <button type="button" className="text-back" onClick={onBack}>
          <ArrowLeft size={17} /> Back
        </button>
        <Brand size={28} />
        <span className="header-spacer" aria-hidden="true" />
      </header>

      <section className="settings-intro">
        <span className="eyebrow">Settings</span>
        <h1>Your corner of the duo.</h1>
        <p>Manage your name, your duo, and the key that opens your reveals.</p>
      </section>

      <section className="settings-card profile-card">
        <div className="profile-top">
          <Avatar name={profile.user.name} tone="self" size="lg" ring />
          <div>
            <h2>{profile.user.name}</h2>
            <p>{profile.user.email}</p>
          </div>
        </div>
        <form className="inline-name-form" onSubmit={saveName}>
          <div className={`field ${nameError ? "has-error" : ""}`}>
            <label htmlFor="settings-name" className="field-label">
              Display name
            </label>
            <div className="inline-name-row">
              <div className="input-shell">
                <span className="input-icon" aria-hidden="true">
                  <UserRound size={17} />
                </span>
                <input
                  id="settings-name"
                  className="input"
                  value={name}
                  maxLength={32}
                  onChange={(event) => {
                    setName(event.target.value);
                    setNameError("");
                  }}
                  aria-invalid={Boolean(nameError)}
                />
              </div>
              <button
                type="submit"
                className="btn btn-soft btn-compact"
                disabled={!nameChanged || savingName}
              >
                {savingName ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
                Save
              </button>
            </div>
            {nameError && (
              <p className="field-error" role="alert">
                {nameError}
              </p>
            )}
          </div>
        </form>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <span className="settings-icon settings-icon-volt">
            <Users size={17} />
          </span>
          <div>
            <h2>{profile.duo.name}</h2>
            <p>
              {profile.duo.complete ? "Duo complete · 2 of 2 members" : "Waiting for your partner · 1 of 2 members"}
            </p>
          </div>
          {profile.duo.isDemo && (
            <span className="demo-tag">
              <Sparkles size={12} /> Demo
            </span>
          )}
        </div>

        <ul className="member-list">
          {profile.duo.members.map((member) => (
            <li key={member.id}>
              <Avatar
                name={member.name}
                tone={member.isMe ? "self" : "partner"}
                size="sm"
                online={onlineIds.includes(member.id)}
              />
              <div>
                <strong>
                  {member.name} {member.isMe && <span className="you-tag">You</span>}
                </strong>
                <span>{onlineIds.includes(member.id) ? "Online now" : "Offline"}</span>
              </div>
            </li>
          ))}
          {!profile.duo.complete && (
            <li className="member-waiting">
              <span className="avatar avatar-partner avatar-sm avatar-ghost">
                <Ticket size={15} />
              </span>
              <div>
                <strong>Your partner</strong>
                <span>Hasn't joined yet</span>
              </div>
            </li>
          )}
        </ul>

        {!profile.duo.complete ? (
          <>
            <div className="invite-code-strip">
              <span>Invite code</span>
              <strong>{profile.duo.inviteCode}</strong>
              <button type="button" className="icon-btn" onClick={copyCode} aria-label="Copy invite code">
                {copied ? <Check size={16} /> : <Ticket size={16} />}
              </button>
            </div>
            <button type="button" className="btn btn-primary btn-block" onClick={onOpenInvite}>
              <Ticket size={17} /> Share invite
            </button>
          </>
        ) : (
          <p className="settings-note">
            <LockKeyhole size={14} /> Only the two of you can see this duo. Nobody else can join.
          </p>
        )}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <span className="settings-icon settings-icon-coral">
            <KeyRound size={17} />
          </span>
          <div>
            <h2>Reveal key</h2>
            <p>Your half of the two-key unlock. Six digits, only in your head.</p>
          </div>
        </div>

        <form className="pin-change-form" onSubmit={savePin} noValidate>
          {pinError && (
            <div className="form-banner form-banner-error" role="alert">
              {pinError}
            </div>
          )}
          <div className={`field ${pinErrors.password ? "has-error" : ""}`}>
            <label htmlFor="settings-password" className="field-label">
              Login password
            </label>
            <div className="input-shell">
              <span className="input-icon" aria-hidden="true">
                <LockKeyhole size={17} />
              </span>
              <input
                id="settings-password"
                className="input"
                type="password"
                autoComplete="current-password"
                placeholder="Confirm it's you"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setPinErrors((prev) => ({ ...prev, password: "" }));
                  setPinSaved(false);
                }}
                aria-invalid={Boolean(pinErrors.password)}
              />
            </div>
            {pinErrors.password && (
              <p className="field-error" role="alert">
                {pinErrors.password}
              </p>
            )}
          </div>
          <PinField
            label="New reveal key"
            value={newPin}
            onChange={(digits) => {
              setNewPin(digits);
              setPinErrors((prev) => ({ ...prev, newPin: "" }));
              setPinSaved(false);
            }}
            error={pinErrors.newPin}
            tone="volt"
          />
          <PinField
            label="Confirm new key"
            value={confirmPin}
            onChange={(digits) => {
              setConfirmPin(digits);
              setPinErrors((prev) => ({ ...prev, confirmPin: "" }));
              setPinSaved(false);
            }}
            error={pinErrors.confirmPin}
            tone="volt"
          />
          <button type="submit" className="btn btn-soft btn-block" disabled={savingPin}>
            {savingPin ? (
              <>
                <LoaderCircle size={17} className="spin" /> Updating key…
              </>
            ) : pinSaved ? (
              <>
                <Check size={17} /> Reveal key updated
              </>
            ) : (
              <>
                <KeyRound size={17} /> Update my reveal key
              </>
            )}
          </button>
          <p className="settings-note">
            Changing your key seals any live reveal immediately. Your partner's key never changes.
          </p>
        </form>
      </section>

      <section className="settings-card how-card">
        <div className="settings-card-head">
          <span className="settings-icon settings-icon-blue">
            <ShieldCheck size={17} />
          </span>
          <div>
            <h2>How your privacy works</h2>
            <p>The house rules, built into the server — not just the screen.</p>
          </div>
        </div>
        <ul className="how-list">
          <li>
            <span>
              <LockKeyhole size={14} />
            </span>
            <p>
              <strong>Your vault is owner-only.</strong> While locked, Tandem's API never sends your partner a single
              sale or total.
            </p>
          </li>
          <li>
            <span>
              <KeyRound size={14} />
            </span>
            <p>
              <strong>Two keys, one 90-second window.</strong> The first correct key arms the room; the second opens
              both vaults. One key alone reveals nothing.
            </p>
          </li>
          <li>
            <span>
              <BellRing size={14} />
            </span>
            <p>
              <strong>Reveals are temporary.</strong> Shared view seals itself after ten minutes, or sooner if either
              of you taps Seal.
            </p>
          </li>
        </ul>
      </section>

      {profile.duo.isDemo && (
        <p className="settings-demo-note">
          <Sparkles size={14} /> You're in the demo duo. Its sample sales refresh daily. Sign out to create your own
          private duo.
        </p>
      )}

      <button type="button" className="btn btn-ghost-danger btn-block signout-btn" onClick={signOut} disabled={signingOut}>
        {signingOut ? <LoaderCircle size={17} className="spin" /> : <LogOut size={17} />}
        {signingOut ? "Signing out…" : "Sign out"}
      </button>

      <p className="settings-foot">Tandem · Keep your wins close. Reveal them together.</p>
    </motion.div>
  );
}
