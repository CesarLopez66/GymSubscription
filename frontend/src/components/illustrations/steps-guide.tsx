import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export interface GuideStep {
  icon: LucideIcon
  title: string
  description: string
}

// Tailwind only ships class names it can see written out in full, so each
// layout (row from `sm` up for 2–3 steps, from `lg` up for 4+) is spelled out.
const LAYOUT = {
  sm: {
    list: "sm:grid-cols-3",
    item: "sm:flex-col sm:items-center sm:text-center",
    line: "sm:top-6 sm:right-[calc(-50%+1.75rem)] sm:bottom-auto sm:left-[calc(50%+1.75rem)] sm:h-0.5 sm:w-auto sm:bg-linear-to-r",
  },
  lg: {
    list: "lg:grid-cols-4",
    item: "lg:flex-col lg:items-center lg:text-center",
    line: "lg:top-6 lg:right-[calc(-50%+1.75rem)] lg:bottom-auto lg:left-[calc(50%+1.75rem)] lg:h-0.5 lg:w-auto lg:bg-linear-to-r",
  },
}

/** A numbered visual walkthrough of a process (how to check in, how a
 * payment gets approved...). Steps sit in a row joined by a glowing line
 * on wide screens and stack vertically on narrow ones — never a sideways
 * scroll. The last step is lit as the goal. */
export function StepsGuide({ steps, className }: { steps: GuideStep[]; className?: string }) {
  const layout = LAYOUT[steps.length >= 4 ? "lg" : "sm"]
  return (
    <ol className={cn("grid gap-4", steps.length === 2 ? "sm:grid-cols-2" : layout.list, className)}>
      {steps.map((step, i) => {
        const Icon = step.icon
        const last = i === steps.length - 1
        return (
          <li key={step.title} className={cn("relative flex gap-3", layout.item)}>
            {/* connector to the next step: vertical when stacked, horizontal in a row */}
            {!last && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-12 bottom-[-1rem] left-6 w-0.5 bg-linear-to-b from-primary/60 to-primary/10",
                  layout.line
                )}
              />
            )}
            <span
              className={cn(
                "relative grid size-12 shrink-0 place-items-center rounded-2xl ring-1",
                last
                  ? "glow-primary bg-primary-solid text-primary-foreground ring-primary/60"
                  : "bg-primary/15 text-primary ring-primary/30"
              )}
            >
              <Icon className="size-5.5" strokeWidth={2.25} />
              <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-background font-heading text-xs font-extrabold text-foreground ring-1 ring-primary/50">
                {i + 1}
              </span>
            </span>
            <span className="min-w-0 space-y-0.5 pt-0.5">
              <span className="block font-heading text-base leading-tight font-bold tracking-wide">{step.title}</span>
              <span className="block text-[13px] leading-snug text-muted-foreground">{step.description}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
