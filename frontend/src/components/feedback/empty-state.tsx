import type * as React from "react"
import type { LucideIcon } from "lucide-react"

import { EmptyStateArt } from "@/components/illustrations/empty-state-art"
import { cn } from "@/lib/utils"

/** What a list shows when it has nothing yet: an illustration of the
 * section, a bold one-line headline and what to do about it. `compact`
 * fits inside a card or panel; the default suits a whole page section. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 text-center",
        compact ? "py-3" : "rounded-2xl bg-card/60 px-5 py-8 ring-1 ring-foreground/10",
        className
      )}
    >
      <EmptyStateArt icon={icon} size={compact ? "sm" : "md"} />
      <div className="max-w-sm space-y-1">
        <p className="font-heading text-lg leading-tight font-bold tracking-wide">{title}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}
