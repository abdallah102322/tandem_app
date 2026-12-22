interface BrandProps {
  size?: number;
  word?: boolean;
  className?: string;
}

/** Two interlocking rings: two people, two keys, one shared moment. */
export function BrandMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="16" cy="22" r="10.5" stroke="var(--volt)" strokeWidth="3.4" />
      <circle cx="28" cy="22" r="10.5" stroke="var(--coral)" strokeWidth="3.4" />
      <path
        d="M22 14.3c2.3 1.1 4.2 3.2 4.2 7.7s-1.9 6.6-4.2 7.7c-2.3-1.1-4.2-3.2-4.2-7.7s1.9-6.6 4.2-7.7Z"
        fill="var(--cream)"
      />
      <circle cx="22" cy="22" r="1.9" fill="var(--ink)" />
    </svg>
  );
}

export function Brand({ size = 34, word = true, className }: BrandProps) {
  return (
    <span className={`brand ${className ?? ""}`}>
      <BrandMark size={size} />
      {word && <span className="brand-word">tandem</span>}
    </span>
  );
}
