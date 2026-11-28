import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/** A headline number for the top row of an overview screen: label, value
 * (with an optional "de 24"-style suffix) and one line of context below.
 * The value uses the condensed display face, like a scoreboard; a card
 * whose number is the alert (tone="warning") glows so it's seen first. */
export function KpiCard({
  label,
  value,
  suffix,
  detail,
  icon: Icon,
  tone,
}: {
  label: string
  value: string
  suffix?: string
  detail?: string
  icon?: LucideIcon
  /** Colors the value when the number itself is the alert (e.g. memberships about to expire). */
  tone?: "warning"
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-2xl bg-card/88 p-4 shadow-lg shadow-black/25 ring-1 ring-foreground/10 sm:p-4.5",
        tone === "warning" && "glow-warning"
      )}
    >
      <span className="flex items-center justify-between gap-2 text-[13px] font-semibold text-muted-foreground sm:text-sm">
        <span className="min-w-0 truncate">{label}</span>
        {Icon && (
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg",
              tone === "warning" ? "bg-amber-400/15 text-amber-400" : "bg-primary/15 text-primary"
            )}
          >
            <Icon className="size-4" strokeWidth={2.25} />
          </span>
        )}
      </span>
      <span
        className={cn(
          "font-heading text-[28px] leading-8 font-extrabold tracking-wide tabular-nums sm:text-[36px] sm:leading-10",
          tone === "warning" && "text-amber-400"
        )}
      >
        {value}
        {suffix && (
          <span className="ml-1.5 font-sans text-base font-semibold tracking-normal text-muted-foreground">
            {suffix}
          </span>
        )}
      </span>
      {detail && <span className="text-[13px] text-muted-foreground">{detail}</span>}
    </div>
  )
}
