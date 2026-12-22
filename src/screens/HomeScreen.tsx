import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  CalendarDays,
  ChevronDown,
  Flame,
  KeyRound,
  LockKeyhole,
  Plus,
  ReceiptText,
  Sparkles,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { Avatar } from "../components/Avatar";
import { Brand } from "../components/Brand";
import { BarChart } from "../components/Charts";
import { CategoryIcon } from "../components/CategoryIcon";
import { CountUp } from "../components/CountUp";
import { CATEGORY_META, clock, dayLabel, firstName, money, monthLabel } from "../lib/format";
import { useNow } from "../lib/useNow";
import type { Profile, RevealState, Sale, Summary } from "../types";

interface HomeScreenProps {
  profile: Profile;
  summary: Summary;
  sales: Sale[];
  revealState: RevealState;
  clockSkew: number;
  onOpenSettings: () => void;
  onOpenAdd: () => void;
  onOpenReveal: () => void;
  onOpenInvite: () => void;
  onNudge: () => Promise<void>;
  onSelectSale: (sale: Sale) => void;
}

function greetingFor(hour: number): string {
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function HomeScreen({
  profile,
  summary,
  sales,
  revealState,
  clockSkew,
  onOpenSettings,
  onOpenAdd,
  onOpenReveal,
  onOpenInvite,
  onNudge,
  onSelectSale,
}: HomeScreenProps) {
  const [showAll, setShowAll] = useState(false);
  const [nudging, setNudging] = useState(false);
  const now = useNow(1000, revealState.status !== "locked");
  const serverNow = now + clockSkew;

  const me = profile.user;
  const partner = profile.duo.members.find((m) => !m.isMe) ?? null;
  const partnerOnline = partner ? revealState.onlineUserIds.includes(partner.id) : false;
  const visibleSales = showAll ? sales : sales.slice(0, 5);
  const dateLine = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  const nudge = async () => {
    if (nudging) return;
    setNudging(true);
    try {
      await onNudge();
    } finally {
      setNudging(false);
    }
  };

  const oneReady = revealState.status === "one_ready";
  const partnerReady = oneReady && revealState.readyBy === "partner";
  const meReady = oneReady && revealState.readyBy === "me";
  const timeLeft = revealState.deadline ? Math.max(0, revealState.deadline - serverNow) : 0;
  const openLeft = revealState.expiresAt ? Math.max(0, revealState.expiresAt - serverNow) : 0;

  return (
    <motion.div
      className="screen vault-screen"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className="app-header">
        <Brand size={30} />
        <button type="button" className="avatar-btn" onClick={onOpenSettings} aria-label="Open settings and profile">
          <Avatar name={me.name} tone="self" size="sm" ring />
        </button>
      </header>

      <section className="vault-intro">
        <span className="eyebrow">{dateLine}</span>
        <h1>
          {greetingFor(new Date().getHours())}, {firstName(me.name)}.
        </h1>
        <p>Your numbers stay yours. Log today's win and keep building.</p>
      </section>

      <motion.section
        className="vault-hero"
        initial={{ opacity: 0, y: 16, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 0.05, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="hero-orb" aria-hidden="true" />
        <div className="hero-top">
          <span className="hero-label">
            <CalendarDays size={14} /> This month
          </span>
          <span className="private-pill">
            <LockKeyhole size={12} /> Only you
          </span>
        </div>
        <div className="hero-amount">
          <CountUp value={summary.monthCents} format={(value) => money(value)} />
        </div>
        <p className="hero-sub">
          {monthLabel()} · {summary.dealsMonth} {summary.dealsMonth === 1 ? "sale" : "sales"}
          {summary.dealsMonth > 0 && <> · avg {money(summary.avgSaleCents)}</>}
        </p>

        <div className="hero-chart">
          <BarChart data={summary.daily} tone="volt" height={132} />
        </div>
        <div className="hero-foot">
          <span>Last 7 days</span>
          <span className="hero-today">
            <ArrowUpRight size={13} /> {money(summary.todayCents)} today
          </span>
        </div>
      </motion.section>

      <div className="stat-grid">
        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.4 }}
        >
          <span className="stat-icon stat-icon-volt">
            <Sparkles size={15} />
          </span>
          <span className="stat-label">Today</span>
          <strong className="stat-value">
            <CountUp value={summary.todayCents} format={(value) => money(value)} />
          </strong>
          <span className="stat-hint">Since midnight</span>
        </motion.div>
        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.4 }}
        >
          <span className="stat-icon stat-icon-blue">
            <TrendingUp size={15} />
          </span>
          <span className="stat-label">This week</span>
          <strong className="stat-value">
            <CountUp value={summary.weekCents} format={(value) => money(value)} />
          </strong>
          <span className="stat-hint">Monday to today</span>
        </motion.div>
        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.4 }}
        >
          <span className="stat-icon stat-icon-coral">
            <Flame size={15} />
          </span>
          <span className="stat-label">Streak</span>
          <strong className="stat-value">
            {summary.streak} {summary.streak === 1 ? "day" : "days"}
          </strong>
          <span className="stat-hint">{summary.streak > 0 ? "Keep it alive" : "Log one to start"}</span>
        </motion.div>
      </div>

      <motion.section
        className={`sealed-card ${
          partnerReady ? "is-urgent" : revealState.status === "open" ? "is-live" : meReady ? "is-waiting" : ""
        }`}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.22, duration: 0.42 }}
      >
        {!partner ? (
          <>
            <div className="sealed-glow" aria-hidden="true" />
            <div className="sealed-head">
              <div className="sealed-avatar sealed-avatar-empty">
                <UserPlus size={22} />
              </div>
              <div>
                <span className="status-line">Duo incomplete</span>
                <h3>Your duo is half-built.</h3>
              </div>
            </div>
            <p className="sealed-copy">
              Invite your partner with code <code className="inline-code">{profile.duo.inviteCode}</code>. The duel
              begins the moment they join.
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={onOpenInvite}>
              <UserPlus size={17} /> Invite my partner
            </button>
          </>
        ) : (
          <>
            <div className="sealed-glow" aria-hidden="true" />
            <div className="sealed-head">
              <Avatar name={partner.name} tone="partner" size="md" />
              <div className="sealed-who">
                <span className="status-line">
                  <span className={`presence-dot ${partnerOnline ? "is-online" : ""}`} />
                  {partnerOnline ? "Online now" : "Offline"}
                </span>
                <h3>{firstName(partner.name)}'s vault</h3>
              </div>
              <span className="sealed-lock" aria-hidden="true">
                <LockKeyhole size={20} />
              </span>
            </div>

            {revealState.status === "open" ? (
              <>
                <div className="sealed-mask sealed-mask-open">
                  <span className="live-dot" /> Reveal is live
                  <strong>{clock(openLeft)}</strong>
                </div>
                <p className="sealed-copy">Both vaults are open side by side. Make it count.</p>
                <button type="button" className="btn btn-primary btn-block" onClick={onOpenReveal}>
                  View the scorecard <ArrowRight size={17} />
                </button>
              </>
            ) : partnerReady ? (
              <>
                <div className="sealed-mask sealed-mask-urgent">
                  <KeyRound size={15} /> {firstName(partner.name)}'s key is turned
                  <strong>{clock(timeLeft)}</strong>
                </div>
                <p className="sealed-copy">
                  Your key is the last one. Enter it before the window closes and both vaults swing open.
                </p>
                <button type="button" className="btn btn-primary btn-block" onClick={onOpenReveal}>
                  Turn my key <ArrowRight size={17} />
                </button>
              </>
            ) : meReady ? (
              <>
                <div className="sealed-mask sealed-mask-waiting">
                  <KeyRound size={15} /> Your key is turned
                  <strong>{clock(timeLeft)}</strong>
                </div>
                <p className="sealed-copy">
                  Waiting for {firstName(partner.name)} to turn theirs within the window.
                </p>
                <button type="button" className="btn btn-soft btn-block" onClick={onOpenReveal}>
                  Open the reveal room
                </button>
              </>
            ) : (
              <>
                <div className="sealed-mask" aria-hidden="true">
                  <span>$</span>
                  <span className="sealed-blob" />
                  <span className="sealed-comma">,</span>
                  <span className="sealed-blob sealed-blob-short" />
                  <span className="sealed-blob sealed-blob-tiny" />
                  <span className="sealed-seal">
                    <LockKeyhole size={13} /> Sealed
                  </span>
                </div>
                <p className="sealed-copy">
                  No peeking — not even a hint. When you both turn your reveal keys together, both scorecards open
                  side by side.
                </p>
                <div className="sealed-actions">
                  <button
                    type="button"
                    className="btn btn-soft"
                    onClick={nudge}
                    disabled={nudging || !partnerOnline}
                    title={partnerOnline ? `Nudge ${firstName(partner.name)}` : `${firstName(partner.name)} is offline`}
                  >
                    <BellRing size={16} /> {nudging ? "Nudging…" : "Nudge"}
                  </button>
                  <button type="button" className="btn btn-primary sealed-main-btn" onClick={onOpenReveal}>
                    <KeyRound size={16} /> Start a reveal
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </motion.section>

      <section className="section sales-section">
        <div className="section-head">
          <h2>Recent sales</h2>
          <span>{sales.length > 0 ? `${summary.dealsAllTime} logged` : "Nothing yet"}</span>
        </div>

        {sales.length === 0 ? (
          <div className="empty-sales">
            <div className="empty-icon">
              <ReceiptText size={26} />
            </div>
            <h3>Your first receipt goes here.</h3>
            <p>Closed a deal? Landed a retainer? Log it and watch your private total climb.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenAdd}>
              <Plus size={17} /> Log your first sale
            </button>
          </div>
        ) : (
          <>
            <div className="sale-list">
              <AnimatePresence initial={false}>
                {visibleSales.map((sale) => (
                  <motion.button
                    key={sale.id}
                    type="button"
                    className="sale-row"
                    layout
                    initial={{ opacity: 0, y: -10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -20, height: 0, marginBottom: 0 }}
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    onClick={() => onSelectSale(sale)}
                  >
                    <span className={`sale-cat sale-cat-${sale.category}`}>
                      <CategoryIcon category={sale.category} />
                    </span>
                    <span className="sale-info">
                      <strong>{sale.note || CATEGORY_META[sale.category].label}</strong>
                      <span>
                        {sale.note ? `${CATEGORY_META[sale.category].short} · ` : ""}
                        {dayLabel(sale.occurredAt)}
                      </span>
                    </span>
                    <span className="sale-amount">+{money(sale.amountCents, { exact: true })}</span>
                  </motion.button>
                ))}
              </AnimatePresence>
            </div>
            {sales.length > 5 && (
              <button type="button" className="btn btn-ghost btn-block show-all" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show fewer" : `Show all ${sales.length} sales`}
                <ChevronDown size={16} style={{ transform: showAll ? "rotate(180deg)" : undefined, transition: "transform .2s" }} />
              </button>
            )}
          </>
        )}
      </section>

      <p className="vault-footnote">
        <LockKeyhole size={13} /> Every entry is encrypted in transit and visible only to you until a joint reveal.
      </p>
    </motion.div>
  );
}
