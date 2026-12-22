import { motion } from "motion/react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Crown,
  Flame,
  LockKeyhole,
  Minus,
  ReceiptText,
  Swords,
  Timer,
  Trophy,
} from "lucide-react";
import { Avatar } from "../components/Avatar";
import { CategoryIcon } from "../components/CategoryIcon";
import { MiniBars } from "../components/Charts";
import { Confetti } from "../components/Confetti";
import { CountUp } from "../components/CountUp";
import { CATEGORY_META, clock, firstName, money, monthLabel, relativeDay } from "../lib/format";
import { useNow } from "../lib/useNow";
import type { Profile, Snapshot, SnapshotMember } from "../types";

interface RevealResultProps {
  snapshot: Snapshot;
  profile: Profile;
  clockSkew: number;
  burstKey: number;
  sealing: boolean;
  onSeal: () => void;
}

function dayCount(value: number): string {
  return `${value}d`;
}

export function RevealResult({ snapshot, profile, clockSkew, burstKey, sealing, onSeal }: RevealResultProps) {
  const now = useNow(500, true);
  const serverNow = now + clockSkew;
  const remaining = Math.max(0, snapshot.expiresAt - serverNow);

  const self = snapshot.members.find((m) => m.id === profile.user.id) ?? snapshot.members[0];
  const partner = snapshot.members.find((m) => m.id !== self.id) ?? snapshot.members[1] ?? self;

  const diff = self.totals.monthCents - partner.totals.monthCents;
  const leader = diff === 0 ? null : diff > 0 ? self : partner;
  const iLead = diff > 0;
  const total = self.totals.monthCents + partner.totals.monthCents;
  const selfShare = total > 0 ? (self.totals.monthCents / total) * 100 : 50;
  const partnerShare = 100 - selfShare;
  const tie = diff === 0;

  const headline = tie
    ? "Too close to call."
    : iLead
      ? "You take the lead."
      : `${firstName(partner.name)} takes the lead.`;
  const subline = tie
    ? `Both at ${money(self.totals.monthCents)} this month. Somebody has to blink.`
    : iLead
      ? `${money(self.totals.monthCents)} this month — ${money(diff)} ahead. Keep the pedal down.`
      : `${money(partner.totals.monthCents)} this month — ${money(Math.abs(diff))} ahead. One more receipt can flip this.`;

  const h2h: Array<{
    label: string;
    selfValue: string;
    partnerValue: string;
    selfRaw: number;
    partnerRaw: number;
  }> = [
    {
      label: "This month",
      selfValue: money(self.totals.monthCents),
      partnerValue: money(partner.totals.monthCents),
      selfRaw: self.totals.monthCents,
      partnerRaw: partner.totals.monthCents,
    },
    {
      label: "This week",
      selfValue: money(self.totals.weekCents),
      partnerValue: money(partner.totals.weekCents),
      selfRaw: self.totals.weekCents,
      partnerRaw: partner.totals.weekCents,
    },
    {
      label: "Today",
      selfValue: money(self.totals.todayCents),
      partnerValue: money(partner.totals.todayCents),
      selfRaw: self.totals.todayCents,
      partnerRaw: partner.totals.todayCents,
    },
    {
      label: "Deals",
      selfValue: String(self.totals.dealsMonth),
      partnerValue: String(partner.totals.dealsMonth),
      selfRaw: self.totals.dealsMonth,
      partnerRaw: partner.totals.dealsMonth,
    },
    {
      label: "Avg. sale",
      selfValue: money(self.totals.avgSaleCents),
      partnerValue: money(partner.totals.avgSaleCents),
      selfRaw: self.totals.avgSaleCents,
      partnerRaw: partner.totals.avgSaleCents,
    },
    {
      label: "Best day",
      selfValue: money(self.totals.bestDayCents),
      partnerValue: money(partner.totals.bestDayCents),
      selfRaw: self.totals.bestDayCents,
      partnerRaw: partner.totals.bestDayCents,
    },
    {
      label: "Streak",
      selfValue: dayCount(self.totals.streak),
      partnerValue: dayCount(partner.totals.streak),
      selfRaw: self.totals.streak,
      partnerRaw: partner.totals.streak,
    },
  ];

  const renderCard = (member: SnapshotMember, tone: "self" | "partner", index: number) => {
    const isLeader = leader?.id === member.id;
    const memberDiff = member.totals.monthCents - (tone === "self" ? partner.totals.monthCents : self.totals.monthCents);
    return (
      <motion.article
        className={`score-card score-card-${tone}`}
        initial={{ opacity: 0, y: 26, rotateX: 6 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{ delay: 0.16 + index * 0.12, type: "spring", stiffness: 150, damping: 20 }}
      >
        <div className="score-card-glow" aria-hidden="true" />
        <header className="score-card-head">
          <Avatar name={member.name} tone={tone} size="md" />
          <div className="score-card-who">
            <h3>{firstName(member.name)}{tone === "self" ? " (you)" : ""}</h3>
            <span>{monthLabel(snapshot.openedAt)}</span>
          </div>
          <span className={`score-badge ${isLeader ? "is-leader" : tie ? "is-level" : "is-chasing"}`}>
            {isLeader ? (
              <>
                <Crown size={13} /> Leader
              </>
            ) : tie ? (
              "Level"
            ) : (
              <>
                <ArrowDownRight size={13} /> {money(Math.abs(memberDiff))} back
              </>
            )}
          </span>
        </header>

        <div className="score-main">
          <span className="score-main-label">This month</span>
          <div className="score-amount">
            <CountUp value={member.totals.monthCents} format={(value) => money(value)} duration={1100} />
          </div>
        </div>

        <div className="score-spark">
          <MiniBars data={member.daily} tone={tone === "self" ? "volt" : "coral"} />
          <div className="score-spark-foot">
            <span>Last 7 days</span>
            <span>
              <Flame size={12} /> {member.totals.streak}-day streak
            </span>
          </div>
        </div>

        <div className="score-stats">
          <div>
            <span>Today</span>
            <strong>{money(member.totals.todayCents)}</strong>
          </div>
          <div>
            <span>This week</span>
            <strong>{money(member.totals.weekCents)}</strong>
          </div>
          <div>
            <span>Deals</span>
            <strong>{member.totals.dealsMonth}</strong>
          </div>
          <div>
            <span>Avg. sale</span>
            <strong>{money(member.totals.avgSaleCents)}</strong>
          </div>
        </div>

        <div className="score-recent">
          <span className="score-recent-title">Latest receipts</span>
          {member.recent.length === 0 ? (
            <p className="score-empty">
              <ReceiptText size={15} /> No sales logged yet.
            </p>
          ) : (
            <ul>
              {member.recent.slice(0, 4).map((sale) => (
                <li key={sale.id}>
                  <span className={`recent-cat recent-cat-${tone}`}>
                    <CategoryIcon category={sale.category} size={14} />
                  </span>
                  <span className="recent-info">
                    <strong>{sale.note || CATEGORY_META[sale.category].label}</strong>
                    <span>
                      {CATEGORY_META[sale.category].short} · {relativeDay(sale.occurredAt, snapshot.openedAt)}
                    </span>
                  </span>
                  <span className="recent-amount">+{money(sale.amountCents, { exact: true })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </motion.article>
    );
  };

  return (
    <motion.div
      className="result"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
    >
      <Confetti burstKey={burstKey} />

      <div className="result-bar">
        <span className="live-pill">
          <span className="live-dot" /> Live<span className="live-suffix"> reveal</span>
        </span>
        <span className="result-timer" role="timer" aria-label={`Vaults seal in ${clock(remaining)}`}>
          <Timer size={15} />
          <span className="timer-prefix">Vaults seal in </span>
          <strong>{remaining > 0 ? clock(remaining) : "0:00"}</strong>
        </span>
        <button type="button" className="btn btn-seal" onClick={onSeal} disabled={sealing}>
          <LockKeyhole size={14} /> {sealing ? "Sealing…" : <>Seal<span className="seal-suffix"> now</span></>}
        </button>
      </div>

      <section className={`result-hero ${tie ? "is-tie" : iLead ? "is-self" : "is-partner"}`}>
        <span className="result-hero-glow" aria-hidden="true" />
        <div className="result-hero-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" /> Both keys turned
          </span>
          <h1>{headline}</h1>
          <p>{subline}</p>
        </div>
        <motion.div
          className="result-medal"
          initial={{ scale: 0.4, rotate: -18, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ delay: 0.25, type: "spring", stiffness: 190, damping: 15 }}
          aria-hidden="true"
        >
          <span className="medal-ring" />
          {tie ? <Swords size={38} /> : iLead ? <Crown size={40} /> : <Trophy size={38} />}
          <span>{tie ? "Level" : iLead ? "You lead" : "Chasing"}</span>
        </motion.div>
      </section>

      <section className="race-card" aria-label="Monthly race">
        <div className="race-head">
          <div>
            <span>You</span>
            <strong>{money(self.totals.monthCents)}</strong>
          </div>
          <div className="race-mid">
            {tie ? (
              <Minus size={15} />
            ) : iLead ? (
              <ArrowUpRight size={15} />
            ) : (
              <ArrowDownRight size={15} />
            )}
            <span>{money(Math.abs(diff))} gap</span>
          </div>
          <div className="race-right">
            <span>{firstName(partner.name)}</span>
            <strong>{money(partner.totals.monthCents)}</strong>
          </div>
        </div>
        <div className="race-track">
          <motion.div
            className="race-fill race-fill-self"
            initial={{ width: "50%" }}
            animate={{ width: `${total > 0 ? selfShare : 50}%` }}
            transition={{ delay: 0.25, duration: 1, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.div
            className="race-fill race-fill-partner"
            initial={{ width: "50%" }}
            animate={{ width: `${total > 0 ? partnerShare : 50}%` }}
            transition={{ delay: 0.25, duration: 1, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
        <div className="race-foot">
          <span>{total > 0 ? `${Math.round(selfShare)}% of the combined pot` : "No sales on the board yet"}</span>
          <span>Race resets at the start of each month</span>
        </div>
      </section>

      <section className="versus-grid">
        {renderCard(self, "self", 0)}
        {renderCard(partner, "partner", 1)}
      </section>

      <section className="h2h-card" aria-label="Head to head comparison">
        <header className="h2h-head">
          <div>
            <span className="eyebrow">Head to head</span>
            <h2>Every edge, side by side.</h2>
          </div>
          <div className="h2h-legend">
            <span>
              <i className="legend-dot legend-volt" /> You
            </span>
            <span>
              <i className="legend-dot legend-coral" /> {firstName(partner.name)}
            </span>
          </div>
        </header>

        <div className="h2h-cols" aria-hidden="true">
          <span>You</span>
          <span />
          <span>{firstName(partner.name)}</span>
        </div>

        <div className="h2h-rows">
          {h2h.map((row, index) => {
            const selfWins = row.selfRaw > row.partnerRaw;
            const partnerWins = row.partnerRaw > row.selfRaw;
            return (
              <motion.div
                key={row.label}
                className="h2h-row"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.35 + index * 0.055, duration: 0.32 }}
              >
                <span className={`h2h-val h2h-self ${selfWins ? "is-winning" : ""}`}>
                  {selfWins && <Crown size={12} />}
                  {row.selfValue}
                </span>
                <span className="h2h-label">{row.label}</span>
                <span className={`h2h-val h2h-partner ${partnerWins ? "is-winning" : ""}`}>
                  {row.partnerValue}
                  {partnerWins && <Crown size={12} />}
                </span>
              </motion.div>
            );
          })}
        </div>
      </section>

      <section className="result-seal">
        <div>
          <h3>Seen enough?</h3>
          <p>
            Seal both vaults now, or let the timer run out. Either way, everything goes private again in{" "}
            {clock(remaining)}.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onSeal} disabled={sealing}>
          <LockKeyhole size={17} /> {sealing ? "Sealing…" : "Seal both vaults"}
        </button>
      </section>
    </motion.div>
  );
}
