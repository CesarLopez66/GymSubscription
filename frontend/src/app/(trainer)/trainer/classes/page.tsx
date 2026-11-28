"use client"

import * as React from "react"
import { CalendarDays } from "lucide-react"

import { SessionDetailDialog } from "@/components/classes/session-detail-dialog"
import { WeekCalendar, WeekNavigator } from "@/components/classes/week-calendar"
import { PageTitle } from "@/components/layout/page-title"
import { FadeIn } from "@/components/motion"
import { weekWindow } from "@/lib/classes"
import { useClassSessions } from "@/hooks/use-classes"

/** The classes this person teaches: their week, each class's roster, and
 * attendance taken at the door. */
export default function InstructorClassesPage() {
  const [weekOffset, setWeekOffset] = React.useState(0)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const week = React.useMemo(() => weekWindow(weekOffset), [weekOffset])
  const { data: sessions, isLoading } = useClassSessions({ start: week.start, end: week.end, mine: true })
  const selected = (sessions ?? []).find((s) => s.id === selectedId) ?? null

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageTitle icon={CalendarDays}>Mis clases</PageTitle>
      </FadeIn>
      <FadeIn delay={0.05}>
        <WeekNavigator label={week.label} offset={weekOffset} onChange={setWeekOffset} />
      </FadeIn>
      <FadeIn delay={0.08}>
        <WeekCalendar
          days={week.days}
          sessions={sessions}
          isLoading={isLoading}
          onSelect={(s) => setSelectedId(s.id)}
          emptyLabel="No tienes clases asignadas esta semana."
        />
      </FadeIn>
      <SessionDetailDialog
        key={selectedId ?? "none"}
        session={selected}
        onOpenChange={(open) => !open && setSelectedId(null)}
        canManage={false}
      />
    </div>
  )
}
