export type Category = "client" | "receipt" | "retainer" | "commission" | "other";

export interface Sale {
  id: string;
  amountCents: number;
  note: string;
  category: Category;
  occurredAt: number;
  createdAt: number;
}

export interface DailyPoint {
  dateKey: string;
  label: string;
  dayNumber: number;
  amountCents: number;
  isToday: boolean;
}

export interface Summary {
  todayCents: number;
  weekCents: number;
  monthCents: number;
  allTimeCents: number;
  dealsMonth: number;
  dealsAllTime: number;
  avgSaleCents: number;
  bestDayCents: number;
  bestDayKey: string | null;
  streak: number;
  daily: DailyPoint[];
}

export interface DuoMember {
  id: string;
  name: string;
  isMe: boolean;
  online: boolean;
}

export interface Profile {
  user: {
    id: string;
    name: string;
    email: string;
    createdAt: number;
  };
  duo: {
    id: string;
    name: string;
    inviteCode: string;
    isDemo: boolean;
    complete: boolean;
    members: DuoMember[];
  };
}

export interface RevealState {
  status: "locked" | "one_ready" | "open";
  onlineUserIds: string[];
  serverNow: number;
  readyBy?: "me" | "partner";
  deadline?: number;
  openedAt?: number;
  expiresAt?: number;
  notice?: "window_expired" | "cancelled" | "expired" | "sealed" | string;
}

export interface MemberTotals {
  todayCents: number;
  weekCents: number;
  monthCents: number;
  allTimeCents: number;
  dealsMonth: number;
  avgSaleCents: number;
  bestDayCents: number;
  bestDayKey: string | null;
  streak: number;
}

export interface SnapshotMember {
  id: string;
  name: string;
  totals: MemberTotals;
  daily: DailyPoint[];
  recent: Sale[];
}

export interface Snapshot {
  openedAt: number;
  expiresAt: number;
  serverNow: number;
  tzOffset: number;
  members: SnapshotMember[];
}

export interface AuthResponse {
  profile: Profile;
  revealState: RevealState;
}

export type ToastTone = "default" | "success" | "warn" | "danger" | "nudge";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}
