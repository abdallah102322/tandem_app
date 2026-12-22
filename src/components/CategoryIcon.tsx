import { Briefcase, CircleDollarSign, HandCoins, ReceiptText, Repeat } from "lucide-react";
import type { Category } from "../types";

const ICONS = {
  client: Briefcase,
  receipt: ReceiptText,
  retainer: Repeat,
  commission: HandCoins,
  other: CircleDollarSign,
} as const;

export function CategoryIcon({ category, size = 17 }: { category: Category; size?: number }) {
  const Icon = ICONS[category] ?? CircleDollarSign;
  return <Icon size={size} strokeWidth={1.9} />;
}
