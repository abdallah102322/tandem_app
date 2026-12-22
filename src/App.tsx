import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { Brand, BrandMark } from "./components/Brand";
import { BottomNav, type Tab } from "./components/BottomNav";
import { AddSaleSheet } from "./components/AddSaleSheet";
import { InviteSheet } from "./components/InviteSheet";
import { SaleDetailSheet } from "./components/SaleDetailSheet";
import { ToastStack } from "./components/Toasts";
import { AuthScreen } from "./screens/AuthScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { RevealScreen } from "./screens/RevealScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ApiError, api, errorMessage } from "./lib/api";
import { firstName, money } from "./lib/format";
import { haptics } from "./lib/haptics";
import type {
  AuthResponse,
  Profile,
  RevealState,
  Sale,
  Snapshot,
  Summary,
  ToastItem,
  ToastTone,
} from "./types";

const LOCKED_STATE: RevealState = { status: "locked", onlineUserIds: [], serverNow: Date.now() };

function noticeMessage(notice: string): { message: string; tone: ToastTone } | null {
  switch (notice) {
    case "window_expired":
      return { message: "The 90-second window expired. Take a breath and turn your keys together again.", tone: "warn" };
    case "cancelled":
      return { message: "A reveal key was withdrawn. Both vaults are locked again.", tone: "default" };
    case "expired":
      return { message: "Time's up — both vaults are sealed again.", tone: "default" };
    case "sealed":
      return { message: "Vaults sealed. Your numbers are private again.", tone: "success" };
    default:
      return null;
  }
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [demoEnabled, setDemoEnabled] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [revealState, setRevealState] = useState<RevealState>(LOCKED_STATE);
  const [clockSkew, setClockSkew] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [burstKey, setBurstKey] = useState(0);

  const [sales, setSales] = useState<Sale[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);

  const [tab, setTab] = useState<Tab>("vault");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const initialInvite = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get("invite") ?? "";
    return /^[a-zA-Z0-9]{6}$/.test(raw) ? raw.toUpperCase() : "";
  }, []);

  const profileRef = useRef<Profile | null>(null);
  const toastId = useRef(0);
  const lastOpenedAtRef = useRef<number | null>(null);
  const fetchedOpenRef = useRef<number | null>(null);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = "default") => {
      toastId.current += 1;
      const id = toastId.current;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismissToast(id), tone === "nudge" ? 5400 : 4400);
    },
    [dismissToast],
  );

  const clearSession = useCallback((message?: string) => {
    profileRef.current = null;
    lastOpenedAtRef.current = null;
    fetchedOpenRef.current = null;
    setProfile(null);
    setRevealState(LOCKED_STATE);
    setSnapshot(null);
    setSales([]);
    setSummary(null);
    setSettingsOpen(false);
    setAddOpen(false);
    setInviteOpen(false);
    setSelectedSale(null);
    setTab("vault");
    setBurstKey(0);
    if (message) showToast(message, "warn");
  }, [showToast]);

  /**
   * Apply a reveal state from any source (REST or SSE). When a reveal just
   * opened, pull both people to the scorecard and fire the confetti.
   */
  const applyRevealState = useCallback(
    (next: RevealState, options: { live?: boolean } = {}) => {
      setRevealState(next);
      setClockSkew(next.serverNow - Date.now());

      if (next.status === "open") {
        const isNewOpen = next.openedAt !== lastOpenedAtRef.current;
        if (isNewOpen) {
          lastOpenedAtRef.current = next.openedAt ?? null;
          setTab("reveal");
          setSettingsOpen(false);
          setAddOpen(false);
          setInviteOpen(false);
          setSelectedSale(null);
          setBurstKey((key) => key + 1);
          haptics.unlock();
        }
      } else {
        lastOpenedAtRef.current = null;
        if (next.status === "locked") {
          setSnapshot(null);
          fetchedOpenRef.current = null;
        }
      }

      if (options.live && next.status === "locked" && next.notice) {
        const info = noticeMessage(next.notice);
        if (info) showToast(info.message, info.tone);
      }
    },
    [showToast],
  );

  const refreshSales = useCallback(async () => {
    if (!profileRef.current) return;
    try {
      const response = await api.get<{ sales: Sale[]; summary: Summary }>("/sales");
      if (!profileRef.current) return;
      setSales(response.sales);
      setSummary(response.summary);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession("Your session expired. Please sign in again.");
      } else if (profileRef.current) {
        showToast(errorMessage(error), "danger");
      }
    }
  }, [clearSession, showToast]);

  const refreshProfile = useCallback(
    async (announce: boolean) => {
      if (!profileRef.current) return;
      try {
        const response = await api.get<{ profile: Profile; revealState: RevealState }>("/auth/me");
        const previous = profileRef.current;
        const wasComplete = previous?.duo.complete ?? false;
        profileRef.current = response.profile;
        setProfile(response.profile);
        applyRevealState(response.revealState, { live: false });
        if (announce && !wasComplete && response.profile.duo.complete) {
          const partner = response.profile.duo.members.find((member) => !member.isMe);
          showToast(
            `${partner ? firstName(partner.name) : "Your partner"} joined your duo. Let the duel begin!`,
            "success",
          );
          setInviteOpen(false);
        }
      } catch {
        /* transient — SSE reconnect will refresh again */
      }
    },
    [applyRevealState, showToast],
  );

  // ---------- boot ----------
  const bootstrap = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    try {
      const response = await api.get<{ profile: Profile; revealState: RevealState }>("/auth/me");
      profileRef.current = response.profile;
      setProfile(response.profile);
      setTab("vault");
      fetchedOpenRef.current = null;
      applyRevealState(response.revealState, { live: false });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
        // Best-effort flag check so self-hosted DEMO_MODE=false deployments hide demo buttons.
        api
          .get<{ demoEnabled?: boolean }>("/health")
          .then((health) => {
            if (typeof health.demoEnabled === "boolean") setDemoEnabled(health.demoEnabled);
          })
          .catch(() => {
            /* keep default */
          });
      } else {
        setBootError(errorMessage(error));
      }
    } finally {
      setBooting(false);
    }
  }, [applyRevealState, clearSession]);

  useEffect(() => {
    void bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- load private sales whenever the signed-in user changes ----------
  const profileId = profile?.user.id ?? null;
  useEffect(() => {
    if (!profileId) return;
    void refreshSales();
  }, [profileId, refreshSales]);

  // ---------- fetch the shared snapshot once a reveal is open ----------
  useEffect(() => {
    if (revealState.status !== "open" || !revealState.openedAt) {
      fetchedOpenRef.current = null;
      setSnapshot(null);
      return;
    }
    if (fetchedOpenRef.current === revealState.openedAt) return;
    fetchedOpenRef.current = revealState.openedAt;
    let cancelled = false;
    api
      .get<{ snapshot: Snapshot }>("/reveal/current")
      .then((response) => {
        if (cancelled) return;
        setSnapshot(response.snapshot);
      })
      .catch(async (error) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 409) {
          fetchedOpenRef.current = null;
          try {
            const fresh = await api.get<{ state: RevealState }>("/reveal/state");
            if (!cancelled) applyRevealState(fresh.state, { live: false });
          } catch {
            /* SSE will catch up */
          }
        } else {
          showToast(errorMessage(error), "danger");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [revealState.status, revealState.openedAt, applyRevealState, showToast]);

  // ---------- realtime stream (presence, reveal state, nudges) ----------
  useEffect(() => {
    if (!profileId) return;
    let disposed = false;
    const source = new EventSource("/api/events");

    source.addEventListener("state", (event) => {
      if (disposed) return;
      try {
        const next = JSON.parse((event as MessageEvent).data) as RevealState;
        applyRevealState(next, { live: true });
      } catch {
        /* ignore malformed event */
      }
    });

    source.addEventListener("directory", () => {
      if (!disposed) void refreshProfile(true);
    });

    source.addEventListener("nudge", (event) => {
      if (disposed) return;
      try {
        const data = JSON.parse((event as MessageEvent).data) as { from: { name: string } };
        const who = firstName(data.from.name);
        showToast(`${who} nudged you — let's open the reveal room 👀`, "nudge");
        haptics.nudge();
      } catch {
        /* ignore malformed event */
      }
    });

    source.onopen = () => {
      if (disposed) return;
      void refreshSales();
      void refreshProfile(false);
    };

    return () => {
      disposed = true;
      source.close();
    };
  }, [profileId, applyRevealState, refreshProfile, refreshSales, showToast]);

  // ---------- refresh on returning to the tab ----------
  useEffect(() => {
    if (!profileId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshSales();
        void refreshProfile(false);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [profileId, refreshProfile, refreshSales]);

  // ---------- auth ----------
  const handleAuthed = useCallback(
    (payload: AuthResponse) => {
      profileRef.current = payload.profile;
      fetchedOpenRef.current = null;
      lastOpenedAtRef.current = null;
      setProfile(payload.profile);
      setSales([]);
      setSummary(null);
      setSettingsOpen(false);
      setTab("vault");
      applyRevealState(payload.revealState, { live: false });
      setInviteOpen(!payload.profile.duo.complete);
      if (window.location.search) window.history.replaceState({}, "", window.location.pathname);
    },
    [applyRevealState],
  );

  const handleSignedOut = useCallback(() => {
    clearSession();
    if (window.location.search) window.history.replaceState({}, "", window.location.pathname);
    showToast("Signed out. Your vault is locked.", "success");
  }, [clearSession, showToast]);

  // ---------- reveal actions ----------
  const armReveal = useCallback(
    async (pin: string) => {
      const response = await api.post<{ state: RevealState; snapshot: Snapshot | null }>("/reveal/arm", { pin });
      applyRevealState(response.state, { live: false });
      if (response.snapshot) {
        fetchedOpenRef.current = response.snapshot.openedAt;
        setSnapshot(response.snapshot);
      }
    },
    [applyRevealState],
  );

  const cancelReveal = useCallback(async () => {
    const response = await api.post<{ state: RevealState }>("/reveal/cancel");
    applyRevealState(response.state, { live: false });
  }, [applyRevealState]);

  const sealReveal = useCallback(async () => {
    const response = await api.post<{ state: RevealState }>("/reveal/close");
    applyRevealState(response.state, { live: false });
  }, [applyRevealState]);

  const nudgePartner = useCallback(async () => {
    const partner = profileRef.current?.duo.members.find((member) => !member.isMe);
    try {
      await api.post("/nudge");
      showToast(`Nudge sent to ${partner ? firstName(partner.name) : "your partner"}.`, "success");
    } catch (error) {
      showToast(errorMessage(error), "warn");
    }
  }, [showToast]);

  // ---------- sales actions ----------
  const handleAdded = useCallback(
    (sale: Sale) => {
      showToast(`${money(sale.amountCents, { exact: true })} added to your private vault.`, "success");
      void refreshSales();
    },
    [refreshSales, showToast],
  );

  const handleDeleteSale = useCallback(
    async (sale: Sale) => {
      try {
        await api.delete<void>(`/sales/${sale.id}`);
        setSelectedSale(null);
        setSales((current) => current.filter((item) => item.id !== sale.id));
        showToast("Sale removed from your vault.", "success");
        void refreshSales();
      } catch (error) {
        showToast(errorMessage(error), "danger");
      }
    },
    [refreshSales, showToast],
  );

  // ---------- render ----------
  if (booting) {
    return (
      <div className="boot-screen">
        <div className="ambient" aria-hidden="true">
          <span className="ambient-blob blob-volt" />
          <span className="ambient-blob blob-coral" />
        </div>
        <motion.div
          className="boot-mark"
          initial={{ scale: 0.86, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 18 }}
        >
          <BrandMark size={62} />
        </motion.div>
        <Brand size={28} word />
        <p className="boot-copy">
          <LoaderCircle size={15} className="spin" /> Opening your vault…
        </p>
      </div>
    );
  }

  const isNativeShell = useMemo(() => {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  }, []);

  if (bootError) {
    return (
      <div className="boot-screen">
        <div className="ambient" aria-hidden="true">
          <span className="ambient-blob blob-volt" />
          <span className="ambient-blob blob-coral" />
        </div>
        <Brand size={34} />
        <h1 className="boot-error-title">
          {isNativeShell ? "Connect your server." : "Can't reach your vault."}
        </h1>
        <p className="boot-error-copy">
          {isNativeShell
            ? "This APK is ready, but it isn't pointed at a live Tandem server yet. Deploy the backend and rebuild with TANDEM_SERVER_URL set to your HTTPS origin."
            : bootError}
        </p>
        <button type="button" className="btn btn-primary" onClick={() => void bootstrap()}>
          <RefreshCw size={17} /> Try again
        </button>
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <AuthScreen initialInvite={initialInvite} demoEnabled={demoEnabled} onAuthed={handleAuthed} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const revealOpen = revealState.status === "open";
  const revealAlert = revealOpen
    ? "open"
    : revealState.status === "one_ready"
      ? revealState.readyBy === "partner"
        ? "ready"
        : "waiting"
      : "none";

  return (
    <div className={`app ${revealOpen && tab === "reveal" && !settingsOpen ? "is-wide" : ""}`}>
      <div className="ambient" aria-hidden="true">
        <span className="ambient-blob blob-volt" />
        <span className="ambient-blob blob-coral" />
        <span className="ambient-grid" />
      </div>

      <main className="app-inner">
        {!summary ? (
          <div className="result-loading app-loading" role="status" aria-live="polite">
            <motion.span
              className="result-loading-ring"
              animate={{ rotate: 360 }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
            >
              <BrandMark size={34} />
            </motion.span>
            <h2>Opening your vault…</h2>
            <p>Fetching your private numbers.</p>
          </div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            {settingsOpen ? (
              <SettingsScreen
                key="settings"
                profile={profile}
                onlineIds={revealState.onlineUserIds}
                onBack={() => setSettingsOpen(false)}
                onProfileUpdated={(updated) => {
                  profileRef.current = updated;
                  setProfile(updated);
                }}
                onOpenInvite={() => setInviteOpen(true)}
                onSignedOut={handleSignedOut}
                notify={showToast}
              />
            ) : tab === "vault" ? (
              <HomeScreen
                key="vault"
                profile={profile}
                summary={summary}
                sales={sales}
                revealState={revealState}
                clockSkew={clockSkew}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenAdd={() => setAddOpen(true)}
                onOpenReveal={() => setTab("reveal")}
                onOpenInvite={() => setInviteOpen(true)}
                onNudge={nudgePartner}
                onSelectSale={setSelectedSale}
              />
            ) : (
              <RevealScreen
                key="reveal"
                profile={profile}
                revealState={revealState}
                clockSkew={clockSkew}
                snapshot={snapshot}
                burstKey={burstKey}
                onArm={armReveal}
                onCancel={cancelReveal}
                onSeal={sealReveal}
                onNudge={nudgePartner}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenInvite={() => setInviteOpen(true)}
              />
            )}
          </AnimatePresence>
        )}
      </main>

      <AnimatePresence>
        {!settingsOpen && (
          <motion.div
            className="bottom-nav-wrap"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
          >
            <BottomNav
              tab={tab}
              onTab={(next) => {
                setTab(next);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onAdd={() => setAddOpen(true)}
              addOpen={addOpen}
              revealAlert={revealAlert}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AddSaleSheet open={addOpen} onClose={() => setAddOpen(false)} onAdded={handleAdded} />
      <SaleDetailSheet sale={selectedSale} onClose={() => setSelectedSale(null)} onDelete={handleDeleteSale} />
      <InviteSheet open={inviteOpen} onClose={() => setInviteOpen(false)} profile={profile} notify={showToast} />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
