import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/** Gym-themed illustration for an empty list: the section's icon standing
 * on a lit platform, flanked by a dumbbell and weight plates. Drawn in SVG
 * off the theme's CSS variables, so it follows each gym's own colors and
 * weighs nothing to download. */
export function EmptyStateArt({
  icon: Icon,
  size = "md",
  className,
}: {
  icon: LucideIcon
  size?: "sm" | "md"
  className?: string
}) {
  const box = size === "sm" ? "h-24 w-40" : "h-32 w-52"
  return (
    <div className={cn("relative shrink-0", box, className)} aria-hidden="true">
      <svg viewBox="0 0 208 128" className="absolute inset-0 size-full" fill="none">
        <defs>
          <radialGradient id="esa-halo" cx="50%" cy="58%" r="50%">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="esa-platform" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.08" />
          </linearGradient>
        </defs>
        <ellipse cx="104" cy="70" rx="96" ry="58" fill="url(#esa-halo)" />
        {/* platform */}
        <ellipse cx="104" cy="104" rx="62" ry="12" fill="url(#esa-platform)" />
        <ellipse cx="104" cy="104" rx="62" ry="12" stroke="var(--primary)" strokeOpacity="0.6" strokeWidth="1.5" />
        <ellipse cx="104" cy="104" rx="40" ry="7" stroke="var(--primary)" strokeOpacity="0.35" strokeWidth="1" />
        {/* dumbbell, left */}
        <g transform="translate(18 86) rotate(-14)" stroke="var(--muted-foreground)" strokeOpacity="0.7" strokeWidth="2.5" strokeLinecap="round">
          <line x1="8" y1="10" x2="34" y2="10" />
          <rect x="2" y="2" width="7" height="16" rx="2" fill="var(--secondary)" />
          <rect x="33" y="2" width="7" height="16" rx="2" fill="var(--secondary)" />
        </g>
        {/* weight plates, right */}
        <g stroke="var(--muted-foreground)" strokeOpacity="0.7" strokeWidth="2.5">
          <circle cx="178" cy="98" r="13" fill="var(--secondary)" />
          <circle cx="178" cy="98" r="4" />
          <circle cx="163" cy="108" r="8" fill="var(--secondary)" />
        </g>
        {/* sparkles */}
        <g fill="var(--primary)">
          <circle cx="52" cy="30" r="2.5" opacity="0.8" />
          <circle cx="160" cy="24" r="2" opacity="0.6" />
          <circle cx="174" cy="56" r="1.5" opacity="0.7" />
          <circle cx="36" cy="58" r="1.5" opacity="0.6" />
        </g>
      </svg>
      {/* the section icon, on the platform */}
      <span
        className={cn(
          "glow-primary absolute left-1/2 -translate-x-1/2 grid place-items-center rounded-2xl bg-card text-primary ring-1 ring-primary/40",
          size === "sm" ? "top-3 size-14" : "top-4 size-[72px]"
        )}
      >
        <Icon className={size === "sm" ? "size-7" : "size-9"} strokeWidth={2} />
      </span>
    </div>
  )
}
