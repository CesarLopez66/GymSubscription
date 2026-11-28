"use client"

import * as React from "react"
import { toast } from "sonner"
import { CalendarDays, Copy, ExternalLink, Globe, Plus } from "lucide-react"

import { ClassTypesPanel } from "@/components/classes/class-types-panel"
import { SessionDetailDialog } from "@/components/classes/session-detail-dialog"
import { SessionFormDialog } from "@/components/classes/session-form-dialog"
import { WeekCalendar, WeekNavigator } from "@/components/classes/week-calendar"
import { BranchFilter } from "@/components/forms/branch-filter"
import { PageTitle } from "@/components/layout/page-title"
import { FadeIn } from "@/components/motion"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { weekWindow } from "@/lib/classes"
import type { ClassSession } from "@/lib/types"
import { useClassSessions, useClassTypes, useInstructors } from "@/hooks/use-classes"
import { useMyGym } from "@/hooks/use-gyms"
import { useBranchFilterStore } from "@/store/branch-filter-store"

const ALL_INSTRUCTORS = "__all__"

function PublicLinkCard() {
  const { data: gym } = useMyGym()
  const { data: types } = useClassTypes()
  // Only renders once the gym query resolves, i.e. always client-side.
  if (!gym) return null
  const url = `${window.location.origin}/clases/${gym.subdomain}`
  const openTypes = (types ?? []).filter((t) => t.allow_guests).length

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-2 font-semibold">
            <Globe className="size-4 text-primary" /> Inscripción para personas externas
          </p>
          <p className="text-sm text-muted-foreground">
            {openTypes > 0
              ? `Comparte este enlace: ${openTypes} actividad(es) abiertas a externos.`
              : "Marca una actividad como «abierta a externos» para que aparezca en este enlace."}
          </p>
          <p className="truncate font-mono text-xs text-muted-foreground">{url}</p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              navigator.clipboard
                .writeText(url)
                .then(() => toast.success("Enlace copiado"))
                .catch(() => toast.error("No se pudo copiar"))
            }
          >
            <Copy className="size-4" />
            Copiar
          </Button>
          <a href={url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ExternalLink className="size-4" />
            Ver
          </a>
        </div>
      </CardContent>
    </Card>
  )
}

/** The class calendar for whoever runs the gym's schedule: the gym admin
 * (whole gym, plus the activity catalog and the public sign-up link) or a
 * branch manager (their own branch). */
export function ClassesStaffView({ isGymAdmin }: { isGymAdmin: boolean }) {
  const [tab, setTab] = React.useState<"calendar" | "types">("calendar")
  const [weekOffset, setWeekOffset] = React.useState(0)
  const [instructorId, setInstructorId] = React.useState(ALL_INSTRUCTORS)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<ClassSession | null>(null)
  const branchId = useBranchFilterStore((s) => s.branchId)
  const { data: instructors } = useInstructors()

  const week = React.useMemo(() => weekWindow(weekOffset), [weekOffset])
  const { data: sessions, isLoading } = useClassSessions({
    start: week.start,
    end: week.end,
    branchId: isGymAdmin ? branchId : undefined,
    instructorId: instructorId === ALL_INSTRUCTORS ? undefined : instructorId,
  })
  // Looked up by id from the live list so counts refresh after every change.
  const selected = (sessions ?? []).find((s) => s.id === selectedId) ?? null

  const instructorItems = {
    [ALL_INSTRUCTORS]: "Todos los instructores",
    ...Object.fromEntries((instructors ?? []).map((i) => [i.id, i.full_name])),
  }

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  return (
    <div className="space-y-6">
      <FadeIn className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={CalendarDays}>Clases</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          {isGymAdmin && <BranchFilter />}
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-4" />
            Programar clase
          </Button>
        </div>
      </FadeIn>

      {isGymAdmin && (
        <FadeIn delay={0.03}>
          <Tabs value={tab} onValueChange={(v) => setTab(v as "calendar" | "types")}>
            <TabsList>
              <TabsTrigger value="calendar">Calendario</TabsTrigger>
              <TabsTrigger value="types">Actividades</TabsTrigger>
            </TabsList>
          </Tabs>
        </FadeIn>
      )}

      {tab === "types" ? (
        <FadeIn delay={0.05}>
          <ClassTypesPanel />
        </FadeIn>
      ) : (
        <>
          <FadeIn delay={0.05} className="flex flex-wrap items-center justify-between gap-3">
            <WeekNavigator label={week.label} offset={weekOffset} onChange={setWeekOffset} />
            <Select items={instructorItems} value={instructorId} onValueChange={(v) => setInstructorId(String(v))}>
              <SelectTrigger className="w-full sm:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_INSTRUCTORS}>Todos los instructores</SelectItem>
                {(instructors ?? []).map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    {i.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FadeIn>

          <FadeIn delay={0.08}>
            <WeekCalendar
              days={week.days}
              sessions={sessions}
              isLoading={isLoading}
              onSelect={(s) => setSelectedId(s.id)}
              emptyLabel="No hay clases esta semana. Usa «Programar clase» para crear la primera."
            />
          </FadeIn>

          {isGymAdmin && (
            <FadeIn delay={0.1}>
              <PublicLinkCard />
            </FadeIn>
          )}
        </>
      )}

      <SessionDetailDialog
        key={selectedId ?? "none"}
        session={selected}
        onOpenChange={(open) => !open && setSelectedId(null)}
        canManage
        onEdit={(s) => {
          setSelectedId(null)
          setEditing(s)
          setFormOpen(true)
        }}
      />
      <SessionFormDialog open={formOpen} onOpenChange={setFormOpen} session={editing} />
    </div>
  )
}
