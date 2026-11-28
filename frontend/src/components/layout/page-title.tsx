import type * as React from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/** A screen's main heading: the section icon in a glowing badge (in the
 * gym's own color) next to the title in the condensed display face, so
 * every screen opens with the same athletic, easy-to-scan header. */
export function PageTitle({
  icon: Icon,
  children,
  className,
}: {
  icon?: LucideIcon
  children: React.ReactNode
  className?: string
}) {
  return (
    <h1
      className={cn(
        "flex min-w-0 items-center gap-3 font-heading text-[28px] leading-tight font-extrabold tracking-wide uppercase sm:text-[32px]",
        className
      )}
    >
      {Icon && (
        <span className="glow-primary grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <Icon className="size-5" strokeWidth={2.25} />
        </span>
      )}
      <span className="min-w-0 break-words">{children}</span>
    </h1>
  )
}
