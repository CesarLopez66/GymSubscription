"use client"

import * as React from "react"
import { toast } from "sonner"
import { Dumbbell, Pencil, Plus, Search, Trash2 } from "lucide-react"

import { canManageExercises } from "@/lib/role-permissions"
import { EmptyState } from "@/components/feedback/empty-state"
import { PageTitle } from "@/components/layout/page-title"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ConfirmDialog } from "@/components/dialogs/confirm-dialog"
import { FadeIn } from "@/components/motion"
import { MUSCLE_LABELS } from "@/components/data-display/muscle-map"
import { ApiError } from "@/lib/api-client"
import { muscleGroupBadgeClass } from "@/lib/badge-colors"
import type { Exercise } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useDeleteExercise, useExercises } from "@/hooks/use-exercises"
import { useAuthStore } from "@/store/auth-store"
import { ExerciseFormDialog } from "./exercise-form-dialog"

export default function ExercisesPage() {
  const roles = useAuthStore((s) => s.user?.roles) ?? []
  const canManage = canManageExercises(roles)

  const { data, isLoading } = useExercises()
  const deleteExercise = useDeleteExercise()
  const [formTarget, setFormTarget] = React.useState<Exercise | "new" | null>(null)
  const [deleteTarget, setDeleteTarget] = React.useState<Exercise | null>(null)

  const [query, setQuery] = React.useState("")
  const [muscle, setMuscle] = React.useState<string>("all")

  const exercises = data?.items ?? []
  // Groups in a fixed, body-ordered sequence; any custom group a gym typed
  // in goes after, alphabetically.
  const muscleGroups = [...new Set(exercises.map((ex) => ex.muscle_group))].sort((a, b) => {
    const order = Object.keys(MUSCLE_LABELS)
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b)
  })
  const visible = exercises.filter((ex) => {
    if (muscle !== "all" && ex.muscle_group !== muscle) return false
    const q = query.trim().toLowerCase()
    return !q || ex.name.toLowerCase().includes(q) || (ex.equipment ?? "").toLowerCase().includes(q)
  })

  const handleDelete = () => {
    if (!deleteTarget) return
    deleteExercise.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.success(`${deleteTarget.name} eliminado`)
        setDeleteTarget(null)
      },
      onError: (error) => {
        toast.error(error instanceof ApiError ? error.detail : "No se pudo eliminar el ejercicio")
        setDeleteTarget(null)
      },
    })
  }

  return (
    <div className="space-y-6">
      <FadeIn className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <PageTitle icon={Dumbbell}>Ejercicios</PageTitle>
          <p className="text-sm text-muted-foreground">
            {exercises.length} ejercicios en el catálogo para armar rutinas.
          </p>
        </div>
        {canManage && (
          <Button size="lg" onClick={() => setFormTarget("new")}>
            <Plus className="size-4" />
            Nuevo ejercicio
          </Button>
        )}
      </FadeIn>

      <FadeIn delay={0.03} className="space-y-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre o equipo…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
            aria-label="Buscar ejercicio"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por músculo">
          {["all", ...muscleGroups].map((group) => {
            const selected = muscle === group
            return (
              <button
                key={group}
                type="button"
                aria-pressed={selected}
                onClick={() => setMuscle(group)}
                className={cn(
                  "h-8 rounded-full px-3 text-[13px] font-medium ring-1 transition-colors",
                  selected
                    ? "bg-primary/18 text-foreground ring-primary/50"
                    : "text-muted-foreground ring-foreground/10 hover:text-foreground"
                )}
              >
                {group === "all" ? "Todos" : (MUSCLE_LABELS[group] ?? group)}
                <span className="ml-1.5 text-muted-foreground tabular-nums">
                  {group === "all" ? exercises.length : exercises.filter((ex) => ex.muscle_group === group).length}
                </span>
              </button>
            )
          })}
        </div>
      </FadeIn>

      <FadeIn delay={0.05}>
        {isLoading ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Dumbbell}
            title={exercises.length === 0 ? "Catálogo vacío" : "Sin coincidencias"}
            description={exercises.length === 0 ? "Todavía no hay ejercicios en el catálogo." : "Ningún ejercicio coincide con el filtro."}
          />
        ) : (
          // Compact one-line rows in up to three columns: a 50-exercise
          // catalog fits on roughly one screen instead of a long scroll.
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map((ex) => (
              <li
                key={ex.id}
                className="group flex h-12 min-w-0 items-center gap-2 rounded-xl bg-card/75 pr-1 pl-3.5 ring-1 ring-foreground/10 transition-colors hover:ring-foreground/20"
              >
                <p className="min-w-0 flex-1 truncate text-sm">
                  <span className="font-medium">{ex.name}</span>
                  {ex.equipment && <span className="text-muted-foreground"> · {ex.equipment}</span>}
                </p>
                <Badge className={cn("shrink-0", muscleGroupBadgeClass(ex.muscle_group))}>
                  {MUSCLE_LABELS[ex.muscle_group] ?? ex.muscle_group}
                </Badge>
                {/* Global-catalog entries (gym_id null) belong to the platform:
                    only the gym's own exercises can be edited here. */}
                {canManage && ex.gym_id !== null && (
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar ${ex.name}`}
                      onClick={() => setFormTarget(ex)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Eliminar ${ex.name}`}
                      className="hover:text-destructive"
                      onClick={() => setDeleteTarget(ex)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </FadeIn>

      {formTarget && (
        <ExerciseFormDialog
          exercise={formTarget === "new" ? undefined : formTarget}
          open={!!formTarget}
          onOpenChange={(open) => !open && setFormTarget(null)}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Eliminar ${deleteTarget?.name ?? "ejercicio"}`}
        description="Esta acción no se puede deshacer. Si el ejercicio está asignado a algún plan de entrenamiento, no se podrá eliminar."
        confirmLabel="Eliminar"
        isPending={deleteExercise.isPending}
        onConfirm={handleDelete}
      />
    </div>
  )
}
