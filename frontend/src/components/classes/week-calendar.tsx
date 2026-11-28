"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CLASS_BOOKING_STATUS_BADGE_CLASSES, zinc } from "@/lib/badge-colors"
import {
  DEFAULT_CLASS_COLOR,
  formatLongDay,
  formatShortWeekday,
  formatTimeRange,
  isPast,
  sessionsByDay,
} from "@/lib/classes"
import { CLASS_BOOKING_STATUS_LABELS } from "@/lib/labels"
import type { ClassSession } from "@/lib/types"
import { cn } from "@/lib/utils"
import { localDateKey } from "@/lib/week"

export function WeekNavigator({
  label,
  offset,
  onChange,
}: {
  label: string
  offset: number
  onChange: (offset: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button variant="outline" size="icon" onClick={() => onChange(offset - 1)} aria-label="Semana anterior">
        <ChevronLeft className="size-4" />
      </Button>
      <Button variant="outline" size="sm" onClick={() => onChange(0)} disabled={offset === 0}>
        Hoy
      </Button>
      <Button variant="outline" size="icon" onClick={() => onChange(offset + 1)} aria-label="Semana siguiente">
        <ChevronRight className="size-4" />
      </Button>
      <span className="ml-2 text-sm font-semibold">{label}</span>
    </div>
  )
}

/** One class on the calendar: color stripe of its activity, time, who
 * teaches it and how full it is. */
export function SessionChip({
  session,
  onSelect,
  showMyBooking = false,
}: {
  session: ClassSession
  onSelect?: (session: ClassSession) => void
  showMyBooking?: boolean
}) {
  const cancelled = session.status === "CANCELLED"
  const full = session.booked_count >= session.capacity
  const past = isPast(session)
  const color = session.class_type_color ?? DEFAULT_CLASS_COLOR

  return (
    <button
      type="button"
      onClick={() => onSelect?.(session)}
      disabled={!onSelect}
      className={cn(
        "group flex w-full min-w-0 flex-col gap-1 rounded-xl border-l-4 bg-card/80 p-2.5 text-left ring-1 ring-foreground/10 transition-colors enabled:hover:bg-accent/40",
        (cancelled || past) && "opacity-60"
      )}
      style={{ borderLeftColor: color }}
    >
      <span className="text-xs font-medium text-muted-foreground">
        {formatTimeRange(session.starts_at, session.ends_at)}
      </span>
      <span className={cn("truncate text-sm font-semibold", cancelled && "line-through")}>
        {session.class_type_name}
      </span>
      {(session.instructor || session.room) && (
        <span className="truncate text-xs text-muted-foreground">
          {[session.instructor?.full_name, session.room].filter(Boolean).join(" · ")}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {cancelled ? (
          <Badge className={zinc}>Cancelada</Badge>
        ) : (
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs font-medium",
              full ? "text-amber-400" : "text-muted-foreground"
            )}
          >
            <Users className="size-3" />
            {session.booked_count}/{session.capacity}
            {session.waitlist_count > 0 && ` +${session.waitlist_count}`}
          </span>
        )}
        {showMyBooking && session.my_booking_status && (
          <Badge className={CLASS_BOOKING_STATUS_BADGE_CLASSES[session.my_booking_status]}>
            {session.my_booking_status === "WAITLISTED" && session.my_waitlist_position
              ? `Espera #${session.my_waitlist_position}`
              : CLASS_BOOKING_STATUS_LABELS[session.my_booking_status]}
          </Badge>
        )}
      </span>
    </button>
  )
}

/** A week of classes. Wide screens get 7 day columns; narrower ones stack
 * the days (skipping empty ones) so nothing ever scrolls sideways. */
export function WeekCalendar({
  days,
  sessions,
  isLoading,
  onSelect,
  showMyBooking = false,
  stacked = false,
  emptyLabel = "No hay clases programadas esta semana.",
}: {
  days: Date[]
  sessions: ClassSession[] | undefined
  isLoading?: boolean
  onSelect?: (session: ClassSession) => void
  showMyBooking?: boolean
  /** Always one day under another — for narrow containers (the member
   * app) whose width doesn't follow the viewport breakpoints. */
  stacked?: boolean
  emptyLabel?: string
}) {
  const byDay = React.useMemo(() => sessionsByDay(sessions ?? []), [sessions])
  const todayKey = localDateKey(new Date())

  if (isLoading && !sessions) {
    return (
      <div className={cn("grid gap-3", !stacked && "xl:grid-cols-7")}>
        {Array.from({ length: stacked ? 3 : 7 }).map((_, i) => (
          <Skeleton key={i} className="h-32 w-full" />
        ))}
      </div>
    )
  }

  if ((sessions ?? []).length === 0) {
    return <p className="rounded-xl bg-card/60 p-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
  }

  return (
    <div className={cn("grid gap-3", !stacked && "sm:grid-cols-2 xl:grid-cols-7")}>
      {days.map((day) => {
        const key = localDateKey(day)
        const daySessions = byDay.get(key) ?? []
        const isToday = key === todayKey
        return (
          <section
            key={key}
            aria-label={formatLongDay(day)}
            className={cn(
              "min-w-0 space-y-2",
              daySessions.length === 0 && (stacked ? "hidden" : "hidden xl:block")
            )}
          >
            <h3
              className={cn(
                "flex items-baseline gap-1.5 border-b pb-1.5 text-sm font-semibold",
                isToday && "border-primary text-primary"
              )}
            >
              <span className={cn(!stacked && "xl:hidden")}>{formatLongDay(day)}</span>
              {!stacked && (
                <>
                  <span className="hidden xl:inline">{formatShortWeekday(day)}</span>
                  <span className="hidden text-muted-foreground xl:inline">{day.getDate()}</span>
                </>
              )}
            </h3>
            {daySessions.map((session) => (
              <SessionChip key={session.id} session={session} onSelect={onSelect} showMyBooking={showMyBooking} />
            ))}
            {daySessions.length === 0 && <p className="text-xs text-muted-foreground/70">Sin clases</p>}
          </section>
        )
      })}
    </div>
  )
}
