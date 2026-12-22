import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BellRing,
  Check,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { Avatar } from "../components/Avatar";
import { Brand } from "../components/Brand";
import { PinPad } from "../components/PinPad";
import { ProgressRing } from "../components/Charts";
import { ApiError, errorMessage } from "../lib/api";
import { haptics } from "../lib/haptics";
import { clock, firstName } from "../lib/format";
import { useNow } from "../lib/useNow";
import { RevealResult } from "./RevealResult";
import type { Profile, RevealState, Snapshot } from "../types";

interface RevealScreenProps {
  profile: Profile;
  revealState: RevealState;
  clockSkew: number;
  snapshot: Snapshot | null;
  burstKey: number;
  onArm: (pin: string) => Promise<void>;
  onCancel: () => Promise<void>;
  onSeal: () => Promise<void>;
  onNudge: () => Promise<void>;
  onOpenSettings: () => void;
  onOpenInvite: () => void;
}

const ARM_WINDOW_MS = 90_000;

export function RevealScreen({
  profile,
  revealState,
  clockSkew,
  snapshot,
  burstKey,
  onArm,
  onCancel,
  onSeal,
  onNudge,
  onOpenSettings,
  onOpenInvite,
}: RevealScreenProps) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shakeKey, setShakeKey] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [nudging, setNudging] = useState(false);
  const clearTimer = useRef<number | null>(null);
  const mounted = useRef(true);

  const partner = profile.duo.members.find((m) => !m.isMe) ?? null;
  const partnerFirst = partner ? firstName(partner.name) : "your partner";
  const partnerOnline = partner ? revealState.onlineUserIds.includes(partner.id) : false;

  const now = useNow(500, revealState.status === "one_ready");
  const serverNow = now + clockSkew;
  const oneReady = revealState.status === "one_ready";
  const partnerReady = oneReady && revealState.readyBy === "partner";
  const meReady = oneReady && revealState.readyBy === "me";
  const timeLeft = revealState.deadline ? Math.max(0, revealState.deadline - serverNow) : 0;
  const windowClosed = oneReady && timeLeft <= 0;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (clearTimer.current) window.clearTimeout(clearTimer.current);
    };
  }, []);

  // Reset entry whenever the room changes shape.
  useEffect(() => {
    if (clearTimer.current) window.clearTimeout(clearTimer.current);
    setPin("");
    setError("");
    setBusy(false);
  }, [revealState.status, revealState.readyBy, revealState.deadline]);

  const handleComplete = async (entered: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onArm(entered);
      if (mounted.current) {
        setPin("");
        setBusy(false);
      }
    } catch (err) {
      if (!mounted.current) return;
      setError(errorMessage(err));
      setShakeKey((k) => k + 1);
      haptics.error();
      // Let the dots shake with the wrong code, then clear them.
      clearTimer.current = window.setTimeout(() => {
        if (!mounted.current) return;
        setPin("");
        setBusy(false);
      }, 460);
    }
  };

  const handlePinChange = (digits: string) => {
    if (error) setError("");
    if (clearTimer.current) {
      window.clearTimeout(clearTimer.current);
      clearTimer.current = null;
    }
    setPin(digits);
  };

  const handleCancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      await onCancel();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      if (mounted.current) setCancelling(false);
    }
  };

  const handleSeal = async () => {
    if (sealing) return;
    setSealing(true);
    try {
      await onSeal();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      if (mounted.current) setSealing(false);
    }
  };

  const handleNudge = async () => {
    if (nudging) return;
    setNudging(true);
    try {
      await onNudge();
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
    } finally {
      if (mounted.current) setNudging(false);
    }
  };

  const settingsAvatar = (
    <button type="button" className="avatar-btn" onClick={onOpenSettings} aria-label="Open settings and profile">
      <Avatar name={profile.user.name} tone="self" size="sm" ring />
    </button>
  );

  if (revealState.status === "open" && snapshot) {
    return (
      <motion.div
        className="screen reveal-screen is-result"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.28 }}
      >
        <header className="app-header result-app-header">
          <Brand size={30} />
          {settingsAvatar}
        </header>
        <RevealResult
          snapshot={snapshot}
          profile={profile}
          clockSkew={clockSkew}
          burstKey={burstKey}
          sealing={sealing}
          onSeal={handleSeal}
        />
      </motion.div>
    );
  }

  if (revealState.status === "open" && !snapshot) {
    return (
      <motion.div className="screen reveal-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <header className="app-header">
          <Brand size={30} />
          {settingsAvatar}
        </header>
        <div className="result-loading" role="status" aria-live="polite">
          <motion.span
            className="result-loading-ring"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}
          >
            <KeyRound size={28} />
          </motion.span>
          <h2>Opening both vaults…</h2>
          <p>Both keys turned. Pulling the scorecards together.</p>
        </div>
      </motion.div>
    );
  }

  const meTurned = meReady;
  const partnerTurned = partnerReady;

  return (
    <motion.div
      className="screen reveal-screen"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className="app-header">
        <Brand size={30} />
        {settingsAvatar}
      </header>

      <section className="reveal-intro">
        <span className="eyebrow">
          <span className="eyebrow-dot" /> The reveal room
        </span>
        <h1>
          Two keys. <em>One moment.</em>
        </h1>
        <p>No key alone opens anything. Turn yours while your partner turns theirs — then both vaults open for ten minutes.</p>
      </section>

      <section className="key-stage" aria-label="Reveal key status">
        <div className={`key-pod key-pod-self ${meTurned ? "is-turned" : ""}`}>
          <div className="key-pod-ring">
            <Avatar name={profile.user.name} tone="self" size="xl" />
            <motion.span
              className="key-pod-badge"
              animate={meTurned ? { scale: [1, 1.18, 1] } : { scale: 1 }}
              transition={{ duration: 0.5 }}
            >
              {meTurned ? <Check size={14} strokeWidth={3} /> : <LockKeyhole size={13} />}
            </motion.span>
          </div>
          <strong>You</strong>
          <span className={`key-pod-status ${meTurned ? "is-on" : ""}`}>{meTurned ? "Key turned" : "Locked"}</span>
        </div>

        <div className={`key-bridge ${oneReady ? "is-armed" : ""}`} aria-hidden="true">
          <span className="bridge-line">
            <span className="bridge-pulse" />
          </span>
          <span className="bridge-lock">
            {oneReady ? <KeyRound size={17} /> : <LockKeyhole size={16} />}
          </span>
          <span className="bridge-line">
            <span className="bridge-pulse" />
          </span>
        </div>

        <div className={`key-pod key-pod-partner ${partnerTurned ? "is-turned" : ""}`}>
          <div className="key-pod-ring">
            {partner ? (
              <Avatar name={partner.name} tone="partner" size="xl" />
            ) : (
              <span className="avatar avatar-partner avatar-xl avatar-ghost">
                <UserPlus size={24} />
              </span>
            )}
            <motion.span
              className="key-pod-badge"
              animate={partnerTurned ? { scale: [1, 1.18, 1] } : { scale: 1 }}
              transition={{ duration: 0.5 }}
            >
              {partnerTurned ? <Check size={14} strokeWidth={3} /> : <LockKeyhole size={13} />}
            </motion.span>
          </div>
          <strong>{partner ? partnerFirst : "Partner"}</strong>
          <span className={`key-pod-status ${partnerTurned ? "is-on" : ""}`}>
            {partnerTurned ? "Key turned" : !partner ? "Not joined" : partnerOnline ? "Locked · online" : "Locked · offline"}
          </span>
        </div>
      </section>

      {!partner ? (
        <section className="reveal-panel missing-panel">
          <span className="missing-icon">
            <UserPlus size={24} />
          </span>
          <h2>Reveals need both of you.</h2>
          <p>Your partner hasn't joined yet. Share your invite code and this room will wake up the moment they do.</p>
          <button type="button" className="btn btn-primary btn-block" onClick={onOpenInvite}>
            <UserPlus size={17} /> Invite my partner
          </button>
        </section>
      ) : meReady ? (
        <motion.section
          className="reveal-panel armed-panel"
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 220, damping: 24 }}
          aria-live="polite"
        >
          <div className="armed-top">
            <ProgressRing
              progress={Math.min(1, timeLeft / ARM_WINDOW_MS)}
              size={92}
              stroke={6}
              tone="volt"
            >
              <strong>{clock(timeLeft)}</strong>
            </ProgressRing>
            <div>
              <span className="armed-eyebrow">
                <Check size={13} /> Your key is turned
              </span>
              <h2>Waiting for {partnerFirst}.</h2>
              <p>
                {partnerOnline
                  ? "They're online. The second they enter their key, both vaults swing open automatically."
                  : `They're offline right now. If they open Tandem and turn their key before the window closes, the vaults open.`}
              </p>
            </div>
          </div>
          <div className="armed-actions">
            {partnerOnline && (
              <button type="button" className="btn btn-soft" onClick={handleNudge} disabled={nudging || windowClosed}>
                {nudging ? <LoaderCircle size={16} className="spin" /> : <BellRing size={16} />}
                {nudging ? "Nudging…" : `Nudge ${partnerFirst}`}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? <LoaderCircle size={16} className="spin" /> : <LockKeyhole size={16} />}
              {cancelling ? "Withdrawing…" : "Withdraw my key"}
            </button>
          </div>
          {error && (
            <p className="pin-error" role="alert">
              {error}
            </p>
          )}
        </motion.section>
      ) : (
        <section className={`reveal-panel pin-panel ${partnerReady ? "is-urgent" : ""}`}>
          {partnerReady ? (
            <div className="pin-head is-urgent">
              <span className="pin-head-icon">
                <KeyRound size={19} />
              </span>
              <div>
                <h2>{partnerFirst}'s key is turned.</h2>
                <p>
                  Your key is the last one. Turn it in the next <strong>{clock(timeLeft)}</strong> to open both vaults.
                </p>
              </div>
            </div>
          ) : (
            <div className="pin-head">
              <span className="pin-head-icon">
                <LockKeyhole size={19} />
              </span>
              <div>
                <h2>Enter your reveal key</h2>
                <p>6 digits, known only to you. Nothing opens until {partnerFirst} turns theirs too.</p>
              </div>
            </div>
          )}

          <PinPad
            value={pin}
            onChange={handlePinChange}
            onComplete={handleComplete}
            shakeKey={shakeKey}
            disabled={windowClosed}
            busy={busy}
            tone={partnerReady ? "coral" : "volt"}
          />

          <div className="pin-error-slot">
            <AnimatePresence mode="wait">
              {error ? (
                <motion.p
                  key={error}
                  className="pin-error"
                  role="alert"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                >
                  {error}
                </motion.p>
              ) : windowClosed ? (
                <motion.p key="closed" className="pin-error" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  That window just closed. The room is resetting…
                </motion.p>
              ) : null}
            </AnimatePresence>
          </div>

          <div className="reveal-nudge-row">
            {partnerOnline ? (
              <button type="button" className="link-btn" onClick={handleNudge} disabled={nudging}>
                {nudging ? <LoaderCircle size={14} className="spin" /> : <BellRing size={14} />}
                {nudging ? "Nudging…" : `Nudge ${partnerFirst} to meet you here`}
              </button>
            ) : (
              <span className="offline-note">
                <WifiOff size={14} /> {partnerFirst} is offline. You can still turn your key — they have 90 seconds to
                match it.
              </span>
            )}
          </div>
        </section>
      )}

      <p className="reveal-foot">
        <ShieldCheck size={13} /> Both keys must be turned within 90 seconds. Shared view locks itself after 10
        minutes, or seal it early anytime. Forgot your key? Reset it in Settings with your login password.
      </p>
    </motion.div>
  );
}

/** Exported for tests/documentation: only 400/429 API failures are user-correctable key errors. */
export function isKeyRejected(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "INVALID_KEY" || error.status === 429);
}
