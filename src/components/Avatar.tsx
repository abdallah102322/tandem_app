import { initials } from "../lib/format";

interface AvatarProps {
  name: string;
  tone?: "self" | "partner" | "neutral";
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
  ring?: boolean;
}

export function Avatar({ name, tone = "neutral", size = "md", online, ring = false }: AvatarProps) {
  return (
    <span className={`avatar avatar-${tone} avatar-${size} ${ring ? "avatar-ring" : ""}`}>
      <span aria-hidden="true">{initials(name)}</span>
      {online !== undefined && (
        <span
          className={`avatar-presence ${online ? "is-online" : ""}`}
          title={online ? "Online" : "Offline"}
        />
      )}
    </span>
  );
}
