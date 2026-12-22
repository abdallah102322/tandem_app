import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, Copy, Link2, Share2, UserPlus } from "lucide-react";
import { Sheet } from "./Sheet";
import { copyText } from "../lib/clipboard";
import type { Profile, ToastTone } from "../types";

interface InviteSheetProps {
  open: boolean;
  onClose: () => void;
  profile: Profile;
  notify: (message: string, tone?: ToastTone) => void;
}

export function InviteSheet({ open, onClose, profile, notify }: InviteSheetProps) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const code = profile.duo.inviteCode;
  const link = `${window.location.origin}/?invite=${code}`;

  useEffect(() => {
    if (!open) setCopied(null);
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async (kind: "code" | "link") => {
    const ok = await copyText(kind === "code" ? code : link);
    if (ok) {
      setCopied(kind);
    } else {
      notify("Couldn't copy automatically — select the code and copy it manually.", "warn");
    }
  };

  const share = async () => {
    const shareData = {
      title: "Join my duo on Tandem",
      text: `Join "${profile.duo.name}" on Tandem. Use invite code ${code} or open this link:`,
      url: link,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    await copy("link");
    if (copied !== "link") notify("Invite link copied. Send it to your partner.", "success");
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Bring your partner in"
      subtitle="Tandem is built for exactly two. Share this invite with your friend."
    >
      <div className="invite-visual" aria-hidden="true">
        <div className="invite-avatar invite-avatar-me">{profile.user.name.slice(0, 1).toUpperCase()}</div>
        <div className="invite-link-line">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="invite-avatar invite-avatar-waiting">
          <UserPlus size={24} />
        </div>
      </div>

      <div className="invite-code-card">
        <span className="invite-code-label">Your invite code</span>
        <div className="invite-code" aria-label={`Invite code ${code.split("").join(" ")}`}>
          {code.split("").map((char, index) => (
            <motion.span
              key={`${char}-${index}`}
              initial={{ opacity: 0, y: 12, rotateX: -40 }}
              animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ delay: 0.12 + index * 0.055, type: "spring", stiffness: 320, damping: 22 }}
            >
              {char}
            </motion.span>
          ))}
        </div>
        <button type="button" className="btn btn-soft btn-block" onClick={() => copy("code")}>
          {copied === "code" ? <Check size={17} /> : <Copy size={17} />}
          {copied === "code" ? "Code copied" : "Copy code"}
        </button>
      </div>

      <div className="invite-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={share}>
          <Share2 size={17} /> Share invite
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => copy("link")}>
          {copied === "link" ? <Check size={17} /> : <Link2 size={17} />}
          {copied === "link" ? "Link copied" : "Copy invite link"}
        </button>
      </div>

      <p className="invite-foot">
        <span className="pulse-dot" /> This screen unlocks the moment they join.
      </p>
      <button type="button" className="text-link invite-later" onClick={onClose}>
        I'll invite them later
      </button>
    </Sheet>
  );
}
