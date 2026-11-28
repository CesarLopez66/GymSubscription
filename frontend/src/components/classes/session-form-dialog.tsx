"use client"

import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { toast } from "sonner"

import { BranchSelect } from "@/components/forms/branch-select"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ApiError } from "@/lib/api-client"
import { durationMinutes, nextHourLocal, toDateTimeLocal } from "@/lib/classes"
import type { ClassSession } from "@/lib/types"
import { useClassTypes, useCreateClassSessions, useInstructors, useUpdateClassSession } from "@/hooks/use-classes"

const NO_INSTRUCTOR = "__none__"
const REPEAT_OPTIONS = [0, 3, 7, 11, 15, 25]

const sessionSchema = z.object({
  class_type_id: z.string().min(1, "Elige una actividad"),
  starts_at: z.string().min(1, "Indica fecha y hora"),
  duration_minutes: z.coerce.number().int().min(10).max(480),
  capacity: z.coerce.number().int().min(1).max(500),
  instructor_id: z.string(),
  branch_id: z.string().optional(),
  room: z.string().max(100).optional(),
  notes: z.string().optional(),
  repeat_weeks: z.string(),
})

type SessionFormValues = z.infer<typeof sessionSchema>

function repeatLabel(weeks: number) {
  return weeks === 0 ? "Solo esta vez" : `Cada semana, ${weeks + 1} semanas`
}

/** Schedules a new class (optionally repeating weekly) or edits one. */
export function SessionFormDialog({
  open,
  onOpenChange,
  session,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Present = edit mode. */
  session?: ClassSession | null
}) {
  const editing = !!session
  const { data: classTypes } = useClassTypes()
  const { data: instructors } = useInstructors(open)
  const createSessions = useCreateClassSessions()
  const updateSession = useUpdateClassSession()
  const pending = createSessions.isPending || updateSession.isPending

  const defaults = React.useCallback(
    (): z.input<typeof sessionSchema> =>
      session
        ? {
            class_type_id: session.class_type_id,
            starts_at: toDateTimeLocal(session.starts_at),
            duration_minutes: durationMinutes(session),
            capacity: session.capacity,
            instructor_id: session.instructor?.id ?? NO_INSTRUCTOR,
            branch_id: session.branch_id ?? undefined,
            room: session.room ?? "",
            notes: session.notes ?? "",
            repeat_weeks: "0",
          }
        : {
            class_type_id: "",
            starts_at: nextHourLocal(),
            duration_minutes: 60,
            capacity: 15,
            instructor_id: NO_INSTRUCTOR,
            branch_id: undefined,
            room: "",
            notes: "",
            repeat_weeks: "0",
          },
    [session]
  )

  const form = useForm<z.input<typeof sessionSchema>, unknown, SessionFormValues>({
    resolver: zodResolver(sessionSchema),
    defaultValues: defaults(),
  })

  React.useEffect(() => {
    if (open) form.reset(defaults())
  }, [open, defaults, form])

  const activeTypes = classTypes ?? []
  const typeItems = Object.fromEntries(activeTypes.map((t) => [t.id, t.name]))
  const instructorItems = {
    [NO_INSTRUCTOR]: "Sin asignar",
    ...Object.fromEntries((instructors ?? []).map((i) => [i.id, i.full_name])),
  }
  const repeatItems = Object.fromEntries(REPEAT_OPTIONS.map((w) => [String(w), repeatLabel(w)]))

  // Picking an activity pre-fills its usual length and capacity.
  const onTypeChange = (id: string) => {
    form.setValue("class_type_id", id, { shouldValidate: true })
    const type = activeTypes.find((t) => t.id === id)
    if (type && !editing) {
      form.setValue("duration_minutes", type.default_duration_minutes)
      form.setValue("capacity", type.default_capacity)
    }
  }

  const onSubmit = (values: SessionFormValues) => {
    const common = {
      starts_at: new Date(values.starts_at).toISOString(),
      duration_minutes: values.duration_minutes,
      capacity: values.capacity,
      instructor_id: values.instructor_id === NO_INSTRUCTOR ? null : values.instructor_id,
      branch_id: values.branch_id ?? null,
      room: values.room || null,
      notes: values.notes || null,
    }
    const onError = (error: unknown) =>
      toast.error(error instanceof ApiError ? error.detail : "No se pudo guardar la clase")

    if (session) {
      updateSession.mutate(
        { id: session.id, input: common },
        {
          onSuccess: () => {
            toast.success("Clase actualizada. Avisamos a los inscritos si cambió el horario.")
            onOpenChange(false)
          },
          onError,
        }
      )
      return
    }
    createSessions.mutate(
      { ...common, class_type_id: values.class_type_id, repeat_weeks: Number(values.repeat_weeks) },
      {
        onSuccess: (created) => {
          toast.success(created.length > 1 ? `${created.length} clases programadas` : "Clase programada")
          onOpenChange(false)
        },
        onError,
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${session?.class_type_name}` : "Programar clase"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
            {!editing && (
              <FormField
                control={form.control}
                name="class_type_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Actividad</FormLabel>
                    <Select items={typeItems} value={field.value} onValueChange={(v) => onTypeChange(String(v))}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Elige una actividad" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {activeTypes.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {activeTypes.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        Primero crea una actividad (Pilates, Spinning…) en la pestaña «Actividades».
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="starts_at"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Fecha y hora de inicio</FormLabel>
                  <FormControl>
                    <Input type="datetime-local" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="duration_minutes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Duración (min)</FormLabel>
                    <FormControl>
                      <Input type="number" min={10} step={5} {...field} value={field.value as number} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="capacity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cupo</FormLabel>
                    <FormControl>
                      <Input type="number" min={1} {...field} value={field.value as number} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="instructor_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Instructor</FormLabel>
                  <Select items={instructorItems} value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={NO_INSTRUCTOR}>Sin asignar</SelectItem>
                      {(instructors ?? []).map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(instructors ?? []).length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      Registra a tus maestros en Personas → Personal con el rol «Instructor de clases».
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="branch_id"
              render={({ field }) => <BranchSelect value={field.value} onChange={field.onChange} />}
            />

            <FormField
              control={form.control}
              name="room"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Sala (opcional)</FormLabel>
                  <FormControl>
                    <Input placeholder="Sala 2, Estudio de spinning…" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {!editing && (
              <FormField
                control={form.control}
                name="repeat_weeks"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Repetir</FormLabel>
                    <Select items={repeatItems} value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {REPEAT_OPTIONS.map((w) => (
                          <SelectItem key={w} value={String(w)}>
                            {repeatLabel(w)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notas (opcional)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Traer toalla, nivel principiante…" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando…" : editing ? "Guardar cambios" : "Programar"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
