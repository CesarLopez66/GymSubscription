"use client"

import * as React from "react"
import { toast } from "sonner"
import { Ban, Check, Clock, MapPin, Pencil, User as UserIcon, UserPlus, Users, X } from "lucide-react"

import { MemberPicker } from "@/components/forms/member-picker"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ApiError } from "@/lib/api-client"
import { CLASS_BOOKING_STATUS_BADGE_CLASSES, zinc } from "@/lib/badge-colors"
import { DEFAULT_CLASS_COLOR, formatClassWhen, formatTimeRange, isPast } from "@/lib/classes"
import { CLASS_BOOKING_STATUS_LABELS } from "@/lib/labels"
import type { ClassBooking, ClassSession } from "@/lib/types"
import {
  useAddBooking,
  useCancelBooking,
  useCancelClassSession,
  useSessionBookings,
  useSetAttendance,
} from "@/hooks/use-classes"

function errorText(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.detail : fallback
}

// Mirrors group_class_service.set_attendance: attendance opens 30 min early.
function attendanceOpen(session: ClassSession) {
  return new Date(session.starts_at).getTime() - 30 * 60_000 <= Date.now()
}

function RosterRow({ booking, session }: { booking: ClassBooking; session: ClassSession }) {
  const setAttendance = useSetAttendance()
  const cancelBooking = useCancelBooking()
  const seated = ["CONFIRMED", "ATTENDED", "NO_SHOW"].includes(booking.status)
  const live = booking.status === "CONFIRMED" || booking.status === "WAITLISTED"
  const canMark = seated && session.status === "SCHEDULED" && attendanceOpen(session)

  const mark = (status: "ATTENDED" | "NO_SHOW" | "CONFIRMED") =>
    setAttendance.mutate(
      { bookingId: booking.id, status },
      { onError: (e) => toast.error(errorText(e, "No se pudo registrar la asistencia")) }
    )

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card/60 px-3 py-2 ring-1 ring-foreground/10">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span className="truncate">{booking.display_name}</span>
          {booking.is_guest && <Badge className={zinc}>Externo</Badge>}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {[booking.email, booking.phone].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Badge className={CLASS_BOOKING_STATUS_BADGE_CLASSES[booking.status]}>
          {booking.status === "WAITLISTED" && booking.waitlist_position
            ? `Espera #${booking.waitlist_position}`
            : CLASS_BOOKING_STATUS_LABELS[booking.status]}
        </Badge>
        {canMark && (
          <>
            <Button
              size="icon-sm"
              variant={booking.status === "ATTENDED" ? "default" : "outline"}
              aria-label="Marcar asistió"
              title="Asistió"
              disabled={setAttendance.isPending}
              onClick={() => mark(booking.status === "ATTENDED" ? "CONFIRMED" : "ATTENDED")}
            >
              <Check className="size-3.5" />
            </Button>
            <Button
              size="icon-sm"
              variant={booking.status === "NO_SHOW" ? "destructive" : "outline"}
              aria-label="Marcar no asistió"
              title="No asistió"
              disabled={setAttendance.isPending}
              onClick={() => mark(booking.status === "NO_SHOW" ? "CONFIRMED" : "NO_SHOW")}
            >
              <X className="size-3.5" />
            </Button>
          </>
        )}
        {live && session.status === "SCHEDULED" && !isPast(session) && (
          <Button
            size="sm"
            variant="ghost"
            disabled={cancelBooking.isPending}
            onClick={() =>
              cancelBooking.mutate(booking.id, {
                onSuccess: () => toast.success(`Se quitó a ${booking.display_name}; le avisamos.`),
                onError: (e) => toast.error(errorText(e, "No se pudo quitar la reserva")),
              })
            }
          >
            Quitar
          </Button>
        )}
      </div>
    </li>
  )
}

function AddPersonForm({ session }: { session: ClassSession }) {
  const [mode, setMode] = React.useState<"member" | "guest">("member")
  const [memberId, setMemberId] = React.useState("")
  const [guest, setGuest] = React.useState({ name: "", email: "", phone: "" })
  const addBooking = useAddBooking()

  const submit = () => {
    const payload =
      mode === "member"
        ? { sessionId: session.id, userId: memberId }
        : { sessionId: session.id, guest: { ...guest, phone: guest.phone || undefined } }
    addBooking.mutate(payload, {
      onSuccess: (booking) => {
        toast.success(
          booking.status === "WAITLISTED"
            ? `${booking.display_name} quedó en lista de espera`
            : `${booking.display_name} inscrito`
        )
        setMemberId("")
        setGuest({ name: "", email: "", phone: "" })
      },
      onError: (e) => toast.error(errorText(e, "No se pudo inscribir")),
    })
  }

  const ready = mode === "member" ? !!memberId : guest.name.trim().length >= 2 && guest.email.includes("@")

  return (
    <div className="space-y-3 rounded-xl bg-muted/40 p-3">
      <Tabs value={mode} onValueChange={(v) => setMode(v as "member" | "guest")}>
        <TabsList>
          <TabsTrigger value="member">Miembro</TabsTrigger>
          <TabsTrigger value="guest">Externo</TabsTrigger>
        </TabsList>
      </Tabs>
      {mode === "member" ? (
        <MemberPicker value={memberId} onChange={setMemberId} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            placeholder="Nombre completo"
            value={guest.name}
            onChange={(e) => setGuest((g) => ({ ...g, name: e.target.value }))}
            className="sm:col-span-2"
          />
          <Input
            type="email"
            placeholder="Correo"
            value={guest.email}
            onChange={(e) => setGuest((g) => ({ ...g, email: e.target.value }))}
          />
          <Input
            placeholder="Teléfono (opcional)"
            value={guest.phone}
            onChange={(e) => setGuest((g) => ({ ...g, phone: e.target.value }))}
          />
        </div>
      )}
      <Button size="sm" onClick={submit} disabled={!ready || addBooking.isPending}>
        <UserPlus className="size-4" />
        Inscribir
      </Button>
    </div>
  )
}

function CancelSessionForm({ session, onDone }: { session: ClassSession; onDone: () => void }) {
  const [reason, setReason] = React.useState("")
  const [includeFollowing, setIncludeFollowing] = React.useState(false)
  const cancelSession = useCancelClassSession()

  return (
    <div className="space-y-3 rounded-xl bg-red-500/10 p-3 ring-1 ring-red-500/30">
      <p className="text-sm font-medium">
        Se avisará a {session.booked_count + session.waitlist_count} persona(s) inscrita(s) y al instructor.
      </p>
      <Textarea placeholder="Motivo (opcional, se incluye en el aviso)" value={reason} onChange={(e) => setReason(e.target.value)} />
      {session.series_id && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={includeFollowing} onCheckedChange={(v) => setIncludeFollowing(!!v)} />
          Cancelar también las siguientes clases de esta serie semanal
        </label>
      )}
      <Button
        variant="destructive"
        size="sm"
        disabled={cancelSession.isPending}
        onClick={() =>
          cancelSession.mutate(
            { id: session.id, reason, includeFollowing },
            {
              onSuccess: (cancelled) => {
                toast.success(cancelled.length > 1 ? `${cancelled.length} clases canceladas` : "Clase cancelada")
                onDone()
              },
              onError: (e) => toast.error(errorText(e, "No se pudo cancelar la clase")),
            }
          )
        }
      >
        <Ban className="size-4" />
        Confirmar cancelación
      </Button>
    </div>
  )
}

/** Everything about one class for staff: details, roster with attendance,
 * signing someone up by hand and (for whoever schedules) edit/cancel.
 * Callers key it by session id so switching classes starts from scratch. */
export function SessionDetailDialog({
  session,
  onOpenChange,
  canManage,
  onEdit,
}: {
  session: ClassSession | null
  onOpenChange: (open: boolean) => void
  /** Admin / branch manager: may edit and cancel the class. */
  canManage: boolean
  onEdit?: (session: ClassSession) => void
}) {
  const [cancelling, setCancelling] = React.useState(false)
  const { data: bookings, isLoading } = useSessionBookings(session?.id ?? null)

  if (!session) return null
  const cancelled = session.status === "CANCELLED"
  const open = !cancelled && !isPast(session)

  return (
    <Dialog open={!!session} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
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
          <p className="flex items-center gap-2">
            <UserIcon className="size-4" /> {session.instructor?.full_name ?? "Sin instructor asignado"}
          </p>
          {(session.branch_name || session.room) && (
            <p className="flex items-center gap-2">
              <MapPin className="size-4" /> {[session.branch_name, session.room].filter(Boolean).join(" · ")}
            </p>
          )}
          <p className="flex items-center gap-2">
            <Users className="size-4" /> {session.booked_count}/{session.capacity} inscritos
            {session.waitlist_count > 0 && ` · ${session.waitlist_count} en espera`}
          </p>
          {session.allow_guests && <p className="text-xs">Abierta a personas externas.</p>}
          {session.notes && <p className="text-foreground/80">{session.notes}</p>}
        </div>

        {cancelled && (
          <p className="rounded-xl bg-zinc-500/15 p-3 text-sm">
            Clase cancelada{session.cancel_reason ? `: ${session.cancel_reason}` : "."}
          </p>
        )}

        {canManage && open && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => onEdit?.(session)}>
              <Pencil className="size-4" />
              Editar
            </Button>
            <Button size="sm" variant="outline" onClick={() => setCancelling((v) => !v)}>
              <Ban className="size-4" />
              Cancelar clase
            </Button>
          </div>
        )}
        {cancelling && <CancelSessionForm session={session} onDone={() => onOpenChange(false)} />}

        <div className="space-y-2">
          <h3 className="font-heading text-lg font-bold tracking-wide">Lista de inscritos</h3>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (bookings ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía nadie se inscribió.</p>
          ) : (
            <ul className="space-y-2">
              {(bookings ?? []).map((b) => (
                <RosterRow key={b.id} booking={b} session={session} />
              ))}
            </ul>
          )}
        </div>

        {open && <AddPersonForm session={session} />}
      </DialogContent>
    </Dialog>
  )
}
