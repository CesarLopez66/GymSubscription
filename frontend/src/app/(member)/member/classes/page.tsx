"use client"

import * as React from "react"
import { toast } from "sonner"
import { BellRing, CalendarDays, Clock, MapPin, User as UserIcon, Users } from "lucide-react"

import { WeekCalendar, WeekNavigator } from "@/components/classes/week-calendar"
import { PageTitle } from "@/components/layout/page-title"
import { FadeIn } from "@/components/motion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api-client"
import { CLASS_BOOKING_STATUS_BADGE_CLASSES, zinc } from "@/lib/badge-colors"
import { DEFAULT_CLASS_COLOR, formatClassWhen, formatTimeRange, isPast, spotsLeft, weekWindow } from "@/lib/classes"
import { CLASS_BOOKING_STATUS_LABELS } from "@/lib/labels"
import type { ClassBookingStatus, ClassSession } from "@/lib/types"
import { useBookSession, useCancelBooking, useClassSessions, useMyClassBookings } from "@/hooks/use-classes"

function errorText(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.detail : fallback
}

function bookingBadge(status: ClassBookingStatus, position: number | null) {
  const label = status === "WAITLISTED" && position ? `Lista de espera #${position}` : CLASS_BOOKING_STATUS_LABELS[status]
  return <Badge className={CLASS_BOOKING_STATUS_BADGE_CLASSES[status]}>{label}</Badge>
}

function CancelMyBookingButton({ bookingId, size = "sm" }: { bookingId: string; size?: "sm" | "default" }) {
  const cancelBooking = useCancelBooking()
  return (
    <Button
      variant="outline"
      size={size}
      disabled={cancelBooking.isPending}
      onClick={() =>
        cancelBooking.mutate(bookingId, {
          onSuccess: () => toast.success("Reserva cancelada. ¡Gracias por liberar el lugar!"),
          onError: (e) => toast.error(errorText(e, "No se pudo cancelar")),
        })
      }
    >
      Cancelar reserva
    </Button>
  )
}

function MyBookings() {
  const { data, isLoading } = useMyClassBookings()

  if (isLoading) return <Skeleton className="h-24 w-full" />
  const bookings = data ?? []

  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-bold tracking-wide">Mis reservas</h2>
      {bookings.length === 0 ? (
        <p className="rounded-xl bg-card/60 p-4 text-sm text-muted-foreground ring-1 ring-foreground/10">
          No tienes clases reservadas. Elige una en el calendario de abajo.
        </p>
      ) : (
        <ul className="space-y-2">
          {bookings.map((b) => {
            const cancelled = b.session.status === "CANCELLED"
            return (
              <li
                key={b.id}
                className="flex flex-col gap-2 rounded-xl border-l-4 bg-card/80 p-3 ring-1 ring-foreground/10"
                style={{ borderLeftColor: b.session.class_type_color ?? DEFAULT_CLASS_COLOR }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className={cancelled ? "font-semibold line-through" : "font-semibold"}>
                      {b.session.class_type_name}
                    </p>
                    <p className="text-sm text-muted-foreground">{formatClassWhen(b.session.starts_at)}</p>
                    {b.session.instructor && (
                      <p className="text-xs text-muted-foreground">Con {b.session.instructor.full_name}</p>
                    )}
                  </div>
                  {cancelled ? <Badge className={zinc}>Clase cancelada</Badge> : bookingBadge(b.status, b.waitlist_position)}
                </div>
                {cancelled && b.session.cancel_reason && (
                  <p className="text-xs text-muted-foreground">Motivo: {b.session.cancel_reason}</p>
                )}
                {!cancelled && !isPast(b.session) && (
                  <div className="flex justify-end">
                    <CancelMyBookingButton bookingId={b.id} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function SessionDialog({ session, onClose }: { session: ClassSession | null; onClose: () => void }) {
  const book = useBookSession()
  if (!session) return null

  const cancelled = session.status === "CANCELLED"
  const past = isPast(session)
  const left = spotsLeft(session)
  const mine = session.my_booking_status

  return (
    <Dialog open={!!session} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: session.class_type_color ?? DEFAULT_CLASS_COLOR }}
            />
            {session.class_type_name}
          </DialogTitle>
          <DialogDescription>{formatClassWhen(session.starts_at)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5 text-sm text-muted-foreground">
          <p className="flex items-center gap-2">
            <Clock className="size-4" /> {formatTimeRange(session.starts_at, session.ends_at)}
          </p>
          {session.instructor && (
            <p className="flex items-center gap-2">
              <UserIcon className="size-4" /> {session.instructor.full_name}
            </p>
          )}
          {(session.branch_name || session.room) && (
            <p className="flex items-center gap-2">
              <MapPin className="size-4" /> {[session.branch_name, session.room].filter(Boolean).join(" · ")}
            </p>
          )}
          <p className="flex items-center gap-2">
            <Users className="size-4" />
            {left > 0 ? `${left} lugar(es) libre(s) de ${session.capacity}` : `Llena · ${session.waitlist_count} en espera`}
          </p>
          {session.notes && <p className="text-foreground/80">{session.notes}</p>}
        </div>

        {cancelled ? (
          <p className="rounded-xl bg-zinc-500/15 p-3 text-sm">
            Clase cancelada{session.cancel_reason ? `: ${session.cancel_reason}` : "."}
          </p>
        ) : past ? (
          <p className="text-sm text-muted-foreground">Esta clase ya comenzó.</p>
        ) : mine && session.my_booking_id ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              Tu reserva: {bookingBadge(mine, session.my_waitlist_position)}
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <BellRing className="mt-0.5 size-3.5 shrink-0" />
              {mine === "WAITLISTED"
                ? "Si se libera un lugar pasas a confirmado automáticamente y te avisamos."
                : "Te enviaremos un recordatorio un día antes y 2 horas antes de la clase."}
            </p>
            <CancelMyBookingButton bookingId={session.my_booking_id} size="default" />
          </div>
        ) : (
          <Button
            disabled={book.isPending}
            onClick={() =>
              book.mutate(session.id, {
                onSuccess: (updated) => {
                  toast.success(
                    updated.my_booking_status === "WAITLISTED"
                      ? `Estás en lista de espera (#${updated.my_waitlist_position ?? "?"})`
                      : "¡Lugar reservado! Te recordaremos antes de la clase."
                  )
                },
                onError: (e) => toast.error(errorText(e, "No se pudo reservar")),
              })
            }
          >
            {left > 0 ? "Reservar mi lugar" : "Unirme a la lista de espera"}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default function MemberClassesPage() {
  const [weekOffset, setWeekOffset] = React.useState(0)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const week = React.useMemo(() => weekWindow(weekOffset), [weekOffset])
  const { data: sessions, isLoading } = useClassSessions({ start: week.start, end: week.end })
  const selected = (sessions ?? []).find((s) => s.id === selectedId) ?? null

  return (
    <>
      <FadeIn>
        <PageTitle icon={CalendarDays}>Clases</PageTitle>
      </FadeIn>
      <FadeIn delay={0.05}>
        <MyBookings />
      </FadeIn>
      <FadeIn delay={0.08} className="space-y-3">
        <h2 className="font-heading text-lg font-bold tracking-wide">Calendario</h2>
        <WeekNavigator label={week.label} offset={weekOffset} onChange={setWeekOffset} />
        <WeekCalendar
          days={week.days}
          sessions={sessions}
          isLoading={isLoading}
          onSelect={(s) => setSelectedId(s.id)}
          showMyBooking
          stacked
          emptyLabel="No hay clases programadas esta semana."
        />
      </FadeIn>
      <SessionDialog session={selected} onClose={() => setSelectedId(null)} />
    </>
  )
}
