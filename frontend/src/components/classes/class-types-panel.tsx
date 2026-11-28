"use client"

import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { toast } from "sonner"
import { Globe, Pencil, Plus, Shapes } from "lucide-react"

import { EntityCard } from "@/components/data-display/entity-card"
import { EmptyState } from "@/components/feedback/empty-state"
import { ColorInput } from "@/components/forms/color-input"
import { StaggerGroup, StaggerItem } from "@/components/motion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ApiError } from "@/lib/api-client"
import { activeBadgeClass } from "@/lib/badge-colors"
import { DEFAULT_CLASS_COLOR } from "@/lib/classes"
import type { ClassType } from "@/lib/types"
import { useClassTypes, useCreateClassType, useUpdateClassType } from "@/hooks/use-classes"

const typeSchema = z.object({
  name: z.string().min(1, "Ponle un nombre"),
  description: z.string().optional(),
  color: z.string().optional(),
  default_capacity: z.coerce.number().int().min(1).max(500),
  default_duration_minutes: z.coerce.number().int().min(10).max(480),
  allow_guests: z.boolean(),
})

type TypeFormValues = z.infer<typeof typeSchema>

function ClassTypeDialog({
  classType,
  open,
  onOpenChange,
}: {
  classType: ClassType | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const createType = useCreateClassType()
  const updateType = useUpdateClassType()
  const pending = createType.isPending || updateType.isPending

  const defaults = React.useCallback(
    (): z.input<typeof typeSchema> => ({
      name: classType?.name ?? "",
      description: classType?.description ?? "",
      color: classType?.color ?? undefined,
      default_capacity: classType?.default_capacity ?? 15,
      default_duration_minutes: classType?.default_duration_minutes ?? 60,
      allow_guests: classType?.allow_guests ?? false,
    }),
    [classType]
  )

  const form = useForm<z.input<typeof typeSchema>, unknown, TypeFormValues>({
    resolver: zodResolver(typeSchema),
    defaultValues: defaults(),
  })

  React.useEffect(() => {
    if (open) form.reset(defaults())
  }, [open, defaults, form])

  const onSubmit = (values: TypeFormValues) => {
    const input = { ...values, description: values.description || null, color: values.color || null }
    const options = {
      onSuccess: () => {
        toast.success(classType ? "Actividad actualizada" : `Actividad ${values.name} creada`)
        onOpenChange(false)
      },
      onError: (error: unknown) =>
        toast.error(error instanceof ApiError ? error.detail : "No se pudo guardar la actividad"),
    }
    if (classType) updateType.mutate({ id: classType.id, input }, options)
    else createType.mutate(input, options)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{classType ? "Editar actividad" : "Nueva actividad"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nombre</FormLabel>
                  <FormControl>
                    <Input placeholder="Pilates, Spinning, Yoga…" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descripción (opcional)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Se muestra en la página pública de clases" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="default_capacity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cupo habitual</FormLabel>
                    <FormControl>
                      <Input type="number" min={1} {...field} value={field.value as number} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="default_duration_minutes"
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
            </div>
            <FormField
              control={form.control}
              name="color"
              render={({ field }) => (
                <ColorInput
                  label="Color en el calendario"
                  value={field.value}
                  onChange={field.onChange}
                  fallback={DEFAULT_CLASS_COLOR}
                />
              )}
            />
            <FormField
              control={form.control}
              name="allow_guests"
              render={({ field }) => (
                <label className="flex items-start gap-3 rounded-xl bg-muted/40 p-3 text-sm">
                  <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(!!v)} className="mt-0.5" />
                  <span>
                    <span className="font-medium">Abierta a personas externas</span>
                    <span className="block text-muted-foreground">
                      Cualquiera puede inscribirse desde la página pública, sin cuenta ni membresía. Si está
                      apagado, solo pueden reservar miembros con membresía vigente.
                    </span>
                  </span>
                </label>
              )}
            />
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando…" : classType ? "Guardar cambios" : "Crear actividad"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

/** The gym's catalog of group activities — GYM_ADMIN only. */
export function ClassTypesPanel() {
  const { data, isLoading } = useClassTypes(true)
  const updateType = useUpdateClassType()
  const [editing, setEditing] = React.useState<ClassType | null>(null)
  const [open, setOpen] = React.useState(false)

  const openDialog = (classType: ClassType | null) => {
    setEditing(classType)
    setOpen(true)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Las actividades que ofrece tu gimnasio. Cada clase del calendario es de una actividad.
        </p>
        <Button size="sm" onClick={() => openDialog(null)}>
          <Plus className="size-4" />
          Nueva actividad
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : (data ?? []).length === 0 ? (
        <EmptyState
          icon={Shapes}
          title="Todavía no hay actividades"
          description="Crea Pilates, Spinning o la que ofrezcas, y luego prográmala en el calendario."
        />
      ) : (
        <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(data ?? []).map((t) => (
            <StaggerItem key={t.id}>
              <EntityCard>
                <div className="flex items-center justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-2 font-semibold">
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-full"
                      style={{ backgroundColor: t.color ?? DEFAULT_CLASS_COLOR }}
                    />
                    <span className="truncate">{t.name}</span>
                  </p>
                  <Badge className={activeBadgeClass(t.is_active)}>{t.is_active ? "Activa" : "Inactiva"}</Badge>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>
                    Cupo {t.default_capacity} · {t.default_duration_minutes} min
                  </p>
                  {t.allow_guests && (
                    <p className="flex items-center gap-1 text-foreground">
                      <Globe className="size-3" /> Abierta a externos
                    </p>
                  )}
                  {t.description && <p className="line-clamp-2">{t.description}</p>}
                </div>
                <div className="flex items-center justify-end gap-1 border-t pt-3">
                  <Button variant="ghost" size="sm" onClick={() => openDialog(t)}>
                    <Pencil className="size-3.5" />
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={updateType.isPending}
                    onClick={() => updateType.mutate({ id: t.id, input: { is_active: !t.is_active } })}
                  >
                    {t.is_active ? "Desactivar" : "Reactivar"}
                  </Button>
                </div>
              </EntityCard>
            </StaggerItem>
          ))}
        </StaggerGroup>
      )}

      <ClassTypeDialog classType={editing} open={open} onOpenChange={setOpen} />
    </div>
  )
}
