"use client"

import * as React from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { CalendarDays, CheckCircle2, Clock, Hourglass, MapPin, User as UserIcon, Users } from "lucide-react"

import { PublicClassesShell } from "@/components/classes/public-shell"
import { EmptyState } from "@/components/feedback/empty-state"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api-client"
import { DEFAULT_CLASS_COLOR, formatClassWhen, formatLongDay, formatTimeRange, sessionsByDay } from "@/lib/classes"
import type { PublicBooking, PublicClassSession } from "@/lib/types"
import { usePublicBook, usePublicSchedule } from "@/hooks/use-classes"

const guestSchema = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre completo"),
  email: z.string().email("Ingresa un correo válido"),
  phone: z.string().optional(),
})

type GuestValues = z.infer<typeof guestSchema>

function SignUpDialog({
  subdomain,
  session,
  onClose,
}: {
  subdomain: string
  session: PublicClassSession | null
  onClose: () => void
}) {
  const book = usePublicBook(subdomain)
  const [booking, setBooking] = React.useState<PublicBooking | null>(null)
  const form = useForm<GuestValues>({
    resolver: zodResolver(guestSchema),
    defaultValues: { name: "", email: "", phone: "" },
  })

  if (!session) return null

  const onSubmit = (values: GuestValues) =>
    book.mutate(
      { sessionId: session.id, guest: { ...values, phone: values.phone || undefined } },
      { onSuccess: setBooking }
    )

  return (
    <Dialog open={!!session} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{session.class_type_name}</DialogTitle>
          <DialogDescription>{formatClassWhen(session.starts_at)}</DialogDescription>
        </DialogHeader>
        {booking ? (
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
              {booking.status === "WAITLISTED" ? <Hourglass className="size-7" /> : <CheckCircle2 className="size-7" />}
            </span>
            <p className="font-semibold">
              {booking.status === "WAITLISTED"
                ? `Estás en lista de espera (puesto ${booking.waitlist_position ?? "?"})`
                : "¡Tu lugar está confirmado!"}
            </p>
            <p className="text-sm text-muted-foreground">
              Te enviamos un correo con los detalles. También te recordaremos un día antes y 2 horas antes de la
              clase{booking.status === "WAITLISTED" ? ", y te avisaremos si se libera un lugar" : ""}.
            </p>
            <Link
              href={`/clases/${subdomain}/reserva/${booking.access_token}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Ver o cancelar mi reserva
            </Link>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nombre completo</FormLabel>
                    <FormControl>
                      <Input autoComplete="name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Correo electrónico</FormLabel>
                    <FormControl>
                      <Input type="email" autoComplete="email" placeholder="tu@ejemplo.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Teléfono (opcional)</FormLabel>
                    <FormControl>
                      <Input type="tel" autoComplete="tel" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {book.error && (
                <p className="text-sm text-destructive">
                  {book.error instanceof ApiError ? book.error.detail : "No se pudo completar la inscripción"}
                </p>
              )}
              <Button type="submit" disabled={book.isPending}>
                {book.isPending
                  ? "Enviando…"
                  : session.spots_left > 0
                    ? "Confirmar inscripción"
                    : "Unirme a la lista de espera"}
              </Button>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function PublicSessionCard({ session, onSelect }: { session: PublicClassSession; onSelect: () => void }) {
  const full = session.spots_left === 0
  return (
    <article
      className="flex flex-col gap-3 rounded-2xl border-l-4 bg-card/80 p-4 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between"
      style={{ borderLeftColor: session.class_type_color ?? DEFAULT_CLASS_COLOR }}
    >
      <div className="min-w-0 space-y-1">
        <h3 className="font-heading text-lg font-bold tracking-wide">{session.class_type_name}</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock className="size-3.5" /> {formatTimeRange(session.starts_at, session.ends_at)}
          </span>
          {session.instructor_name && (
            <span className="flex items-center gap-1.5">
              <UserIcon className="size-3.5" /> {session.instructor_name}
            </span>
          )}
          {(session.branch_name || session.room) && (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-3.5" /> {[session.branch_name, session.room].filter(Boolean).join(" · ")}
            </span>
          )}
          <span className={full ? "flex items-center gap-1.5 text-amber-400" : "flex items-center gap-1.5"}>
            <Users className="size-3.5" />
            {full ? "Llena — lista de espera" : `${session.spots_left} lugar(es) libre(s)`}
          </span>
        </div>
        {session.description && <p className="text-sm text-foreground/80">{session.description}</p>}
      </div>
      <Button onClick={onSelect} variant={full ? "outline" : "default"} className="shrink-0">
        {full ? "Lista de espera" : "Inscribirme"}
      </Button>
    </article>
  )
}

export default function PublicClassesPage() {
  const { subdomain } = useParams<{ subdomain: string }>()
  const { data, isLoading, error } = usePublicSchedule(subdomain)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const sessions = React.useMemo(() => data?.sessions ?? [], [data])
  const byDay = React.useMemo(() => [...sessionsByDay(sessions).entries()], [sessions])
  const selected = sessions.find((s) => s.id === selectedId) ?? null

  return (
    <PublicClassesShell gymName={data?.gym_name}>
      <div className="space-y-1">
        <h1 className="flex items-center gap-3 font-heading text-[28px] leading-tight font-extrabold tracking-wide uppercase sm:text-[32px]">
          <CalendarDays className="size-7 text-primary" />
          Clases abiertas
        </h1>
        <p className="text-sm text-muted-foreground">
          Inscríbete sin necesidad de ser miembro. Te enviaremos la confirmación y recordatorios por correo.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : error ? (
        <EmptyState icon={CalendarDays} title="Gimnasio no encontrado" description="Revisa el enlace que te compartieron." />
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No hay clases abiertas por ahora"
          description="Vuelve pronto: el gimnasio publica sus clases con hasta dos semanas de anticipación."
        />
      ) : (
        byDay.map(([day, daySessions]) => (
          <section key={day} className="space-y-3">
            <h2 className="border-b pb-1.5 text-sm font-semibold text-muted-foreground">
              {formatLongDay(daySessions[0].starts_at)}
            </h2>
            {daySessions.map((s) => (
              <PublicSessionCard key={s.id} session={s} onSelect={() => setSelectedId(s.id)} />
            ))}
          </section>
        ))
      )}

      {/* Keyed so each class opens a fresh form and confirmation. */}
      <SignUpDialog key={selectedId ?? "none"} subdomain={subdomain} session={selected} onClose={() => setSelectedId(null)} />
    </PublicClassesShell>
  )
}
