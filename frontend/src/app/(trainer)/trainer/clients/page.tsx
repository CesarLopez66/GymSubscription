"use client"

import * as React from "react"
import { Apple, CalendarClock, ChevronLeft, ChevronRight, ClipboardList, Dumbbell, Search, Users } from "lucide-react"

import { canEditRoutines } from "@/lib/role-permissions"
import { StepsGuide, type GuideStep } from "@/components/illustrations/steps-guide"
import { PageTitle } from "@/components/layout/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EntityCard } from "@/components/data-display/entity-card"
import { FadeIn, StaggerGroup, StaggerItem } from "@/components/motion"
import { initialsOf } from "@/components/forms/member-picker"
import { EvaluationPanel } from "@/components/trainer/evaluation-panel"
import { RoutinePanel } from "@/components/trainer/routine-panel"
import { MacrosPanel } from "@/components/trainer/macros-panel"
import { FITNESS_GOAL_BADGE_CLASSES, amber } from "@/lib/badge-colors"
import { daysSince, formatRelativeDate } from "@/lib/format"
import { FITNESS_GOAL_LABELS } from "@/lib/labels"
import { useEvaluations } from "@/hooks/use-evaluations"
import { useUsers } from "@/hooks/use-users"
import { useAuthStore } from "@/store/auth-store"
import type { FitnessGoal, User } from "@/lib/types"

const COACHING_STEPS: GuideStep[] = [
  { icon: ClipboardList, title: "Evalúa", description: "Registra peso, altura, objetivo y nivel de actividad del miembro." },
  { icon: Dumbbell, title: "Rutina", description: "Se genera su rutina semanal; ajústala a tu criterio." },
  { icon: Apple, title: "Macros", description: "Se calculan sus calorías y macros diarios a partir de la evaluación." },
]

const STALE_DAYS = 30

export default function TrainerClientsPage() {
  const [selectedMember, setSelectedMember] = React.useState<User | null>(null)
  const [query, setQuery] = React.useState("")
  const [onlyPending, setOnlyPending] = React.useState(false)
  const roles = useAuthStore((s) => s.user?.roles ?? [])
  // A nutritionist-only staff member just prescribes macros — the
  // routine-editing tab is trainer/admin territory and would just clutter
  // their view. Someone holding TRAINER (or GYM_ADMIN) alongside NUTRITIONIST
  // still gets it — multiple roles means seeing every screen those roles
  // grant, not the most restrictive one.
  const showRoutineTab = canEditRoutines(roles)
  // The guide only walks through the steps this viewer can actually take.
  const coachingSteps = showRoutineTab ? COACHING_STEPS : COACHING_STEPS.filter((step) => step.icon !== Dumbbell)
  const { data: members, isLoading } = useUsers("MEMBER", 1, 100)
  // Gym-wide, most-recent-first — enough to read off each member's latest
  // evaluation date without an extra request per card.
  const { data: recentEvaluations } = useEvaluations(undefined, 1, 100)

  const lastEvaluationByMember = React.useMemo(() => {
    const map = new Map<string, { evaluated_at: string; fitness_goal: FitnessGoal }>()
    for (const ev of recentEvaluations?.items ?? []) {
      if (!map.has(ev.user_id)) {
        map.set(ev.user_id, { evaluated_at: ev.evaluated_at, fitness_goal: ev.fitness_goal })
      }
    }
    return map
  }, [recentEvaluations])

  const isPending = (memberId: string) => {
    const lastEval = lastEvaluationByMember.get(memberId)
    return lastEval ? daysSince(lastEval.evaluated_at) >= STALE_DAYS : true
  }
  const allMembers = members?.items ?? []
  const pendingCount = allMembers.filter((m) => isPending(m.id)).length

  // Members who need an evaluation come first: that's the trainer's to-do list.
  const filtered = allMembers
    .filter((m) => {
      if (onlyPending && !isPending(m.id)) return false
      const q = query.trim().toLowerCase()
      if (!q) return true
      return (
        `${m.first_name} ${m.last_name}`.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q)
      )
    })
    .sort((a, b) => Number(isPending(b.id)) - Number(isPending(a.id)))

  if (selectedMember) {
    return (
      <div className="space-y-6">
        <FadeIn className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setSelectedMember(null)}>
            <ChevronLeft className="size-4" />
            Clientes
          </Button>
          <div className="flex items-center gap-2.5">
            <Avatar size="lg">
              <AvatarFallback className="bg-primary/10 font-medium text-primary">
                {initialsOf(selectedMember)}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-semibold leading-tight">
                {selectedMember.first_name} {selectedMember.last_name}
              </p>
              <p className="text-xs text-muted-foreground">{selectedMember.email}</p>
            </div>
          </div>
        </FadeIn>

        <Tabs defaultValue="evaluate">
          <TabsList>
            <TabsTrigger value="evaluate">Evaluar</TabsTrigger>
            {showRoutineTab && <TabsTrigger value="routine">Rutina</TabsTrigger>}
            <TabsTrigger value="macros">Macros</TabsTrigger>
          </TabsList>
          <TabsContent value="evaluate">
            <EvaluationPanel memberId={selectedMember.id} />
          </TabsContent>
          {showRoutineTab && (
            <TabsContent value="routine">
              <RoutinePanel memberId={selectedMember.id} />
            </TabsContent>
          )}
          <TabsContent value="macros">
            <MacrosPanel memberId={selectedMember.id} />
          </TabsContent>
        </Tabs>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <div className="space-y-1">
          <PageTitle icon={Users}>Clientes</PageTitle>
          <p className="text-sm text-muted-foreground">
            {allMembers.length} {allMembers.length === 1 ? "miembro" : "miembros"}
            {pendingCount > 0 && ` · ${pendingCount} por evaluar`}.{" "}
            {showRoutineTab
              ? "Elige uno para evaluarlo, revisar su rutina o ajustar sus macros."
              : "Elige uno para evaluarlo o ajustar sus macros."}
          </p>
        </div>
      </FadeIn>

      <FadeIn delay={0.02}>
        <div className="rounded-2xl bg-card/88 p-5 shadow-lg shadow-black/25 ring-1 ring-foreground/10">
          <StepsGuide steps={coachingSteps} />
        </div>
      </FadeIn>

      <FadeIn delay={0.03} className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre o correo…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
            aria-label="Buscar cliente"
          />
        </div>
        <Tabs value={onlyPending ? "pending" : "all"} onValueChange={(v) => setOnlyPending(v === "pending")}>
          <TabsList className="min-h-9">
            <TabsTrigger value="all" className="px-3">Todos</TabsTrigger>
            <TabsTrigger value="pending" className="px-3">
              Por evaluar
              {pendingCount > 0 && (
                <span className="rounded-full bg-amber-500/20 px-1.5 text-xs text-amber-400 tabular-nums">{pendingCount}</span>
              )}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </FadeIn>

      <StaggerGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((member) => {
          const lastEval = lastEvaluationByMember.get(member.id)
          const stale = isPending(member.id)
          return (
            <StaggerItem key={member.id}>
              <EntityCard
                interactive
                className={stale ? "ring-amber-500/35" : undefined}
                onClick={() => setSelectedMember(member)}
              >
                <div className="flex items-center gap-3">
                  <Avatar size="lg" className="shrink-0">
                    <AvatarFallback className="bg-primary/10 font-medium text-primary">
                      {initialsOf(member)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold leading-tight">
                      {member.first_name} {member.last_name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>

                <div className="flex items-center justify-between gap-2 border-t pt-3">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarClock className="size-3.5 shrink-0" />
                    {lastEval ? formatRelativeDate(lastEval.evaluated_at) : "Sin evaluaciones"}
                  </span>
                  {stale ? (
                    <Badge className={amber}>{lastEval ? "Evaluación vencida" : "Sin evaluar"}</Badge>
                  ) : (
                    lastEval && (
                      <Badge className={FITNESS_GOAL_BADGE_CLASSES[lastEval.fitness_goal]}>
                        {FITNESS_GOAL_LABELS[lastEval.fitness_goal]}
                      </Badge>
                    )
                  )}
                </div>
              </EntityCard>
            </StaggerItem>
          )
        })}
      </StaggerGroup>

      {!isLoading && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {onlyPending && !query ? "Todos tus clientes tienen una evaluación al día." : "No se encontraron miembros."}
        </p>
      )}
    </div>
  )
}
