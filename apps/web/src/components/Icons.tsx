// Small inline SVG icons (avoid glyphs like ◀ ▶ that iOS renders as emoji).
type P = { className?: string };
const base = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const ChevronLeft = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M15 18l-6-6 6-6" />
  </svg>
);
export const ChevronRight = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M9 18l6-6-6-6" />
  </svg>
);
export const ResetIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v5h5" />
  </svg>
);
export const FlipIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M7 4v16" />
    <path d="M3 8l4-4 4 4" />
    <path d="M17 20V4" />
    <path d="M21 16l-4 4-4-4" />
  </svg>
);
export const MenuIcon = ({ className }: P) => (
  <svg {...base} width={20} height={20} className={className}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);
export const HelpIcon = ({ className }: P) => (
  <svg {...base} width={20} height={20} className={className}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M9.4 9.2a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 4" />
    <path d="M12 17.3h.01" strokeWidth={2.8} />
  </svg>
);
export const CloseIcon = ({ className }: P) => (
  <svg {...base} width={20} height={20} className={className}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const CopyIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
  </svg>
);
export const ShareIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M12 3v12" />
    <path d="M7 8l5-5 5 5" />
    <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </svg>
);
