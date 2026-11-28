"use client"

import * as React from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { CalendarX, Clock, MapPin, User as UserIcon } from "lucide-react"

import { PublicClassesShell } from "@/components/classes/public-shell"
import { EmptyState } from "@/components/feedback/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api-client"
import { CLASS_BOOKING_STATUS_BADGE_CLASSES, zinc } from "@/lib/badge-colors"
import { formatClassWhen, formatTimeRange, isPast } from "@/lib/classes"
import { CLASS_BOOKING_STATUS_LABELS } from "@/lib/labels"
import { usePublicBooking, usePublicCancelBooking } from "@/hooks/use-classes"

/** A guest's own booking, reached from the link in their emails: see the
 * spot's status and give it up if they can't make it. */
export default function PublicBookingPage() {
  const { subdomain, token } = useParams<{ subdomain: string; token: string }>()
  const { data: booking, isLoading, error } = usePublicBooking(subdomain, token)
  const cancel = usePublicCancelBooking(subdomain, token)
  const [confirming, setConfirming] = React.useState(false)

  const live = booking && (booking.status === "CONFIRMED" || booking.status === "WAITLISTED")
  const started = booking && isPast(booking.session)

  return (
    <PublicClassesShell gymName={booking?.gym_name}>
      {isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : error || !booking ? (
        <EmptyState icon={CalendarX} title="Reserva no encontrada" description="Revisa el enlace de tu correo." />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-2xl tracking-wide">{booking.session.class_type_name}</CardTitle>
            <p className="text-sm text-muted-foreground">Reserva de {booking.guest_name}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-1.5 text-sm text-muted-foreground">
              <p className="flex items-center gap-2">
                <Clock className="size-4" /> {formatClassWhen(booking.session.starts_at)} (
                {formatTimeRange(booking.session.starts_at, booking.session.ends_at)})
              </p>
              {booking.session.instructor_name && (
                <p className="flex items-center gap-2">
                  <UserIcon className="size-4" /> {booking.session.instructor_name}
                </p>
              )}
              {(booking.session.branch_name || booking.session.room) && (
                <p className="flex items-center gap-2">
                  <MapPin className="size-4" />
                  {[booking.session.branch_name, booking.session.room].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 text-sm">
              Estado:{" "}
              {booking.session_cancelled ? (
                <Badge className={zinc}>Clase cancelada por el gimnasio</Badge>
              ) : (
                <Badge className={CLASS_BOOKING_STATUS_BADGE_CLASSES[booking.status]}>
                  {booking.status === "WAITLISTED" && booking.waitlist_position
                    ? `Lista de espera, puesto ${booking.waitlist_position}`
                    : CLASS_BOOKING_STATUS_LABELS[booking.status]}
                </Badge>
              )}
            </div>

            {live && !booking.session_cancelled && !started && (
              <div className="space-y-2 border-t pt-4">
                {confirming ? (
                  <>
                    <p className="text-sm">¿Seguro que quieres cancelar? Tu lugar pasará a la siguiente persona.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
                        {cancel.isPending ? "Cancelando…" : "Sí, cancelar"}
                      </Button>
                      <Button variant="outline" onClick={() => setConfirming(false)}>
                        Mantener mi lugar
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button variant="outline" onClick={() => setConfirming(true)}>
                    Cancelar mi reserva
                  </Button>
                )}
                {cancel.error && (
                  <p className="text-sm text-destructive">
                    {cancel.error instanceof ApiError ? cancel.error.detail : "No se pudo cancelar"}
                  </p>
                )}
              </div>
            )}

            <Link href={`/clases/${subdomain}`} className={buttonVariants({ variant: "ghost", className: "px-0" })}>
              Ver otras clases
            </Link>
          </CardContent>
        </Card>
      )}
    </PublicClassesShell>
  )
}
