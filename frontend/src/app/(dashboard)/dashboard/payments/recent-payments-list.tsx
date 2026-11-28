"use client"

import * as React from "react"
import { toast } from "sonner"
import { Ban, Receipt, RotateCcw } from "lucide-react"

import { EmptyState } from "@/components/feedback/empty-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ConfirmDialog } from "@/components/dialogs/confirm-dialog"
import { FadeIn } from "@/components/motion"
import { ApiError } from "@/lib/api-client"
import { PAYMENT_STATUS_BADGE_CLASSES } from "@/lib/badge-colors"
import { formatCurrency } from "@/lib/currency"
import { formatRelativeDate } from "@/lib/format"
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PAYMENT_TYPE_LABELS } from "@/lib/labels"
import type { Payment, PaymentStatus } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useUpdatePaymentStatus } from "@/hooks/use-payments"

export function RecentPaymentsList({ payments, isLoading }: { payments: Payment[]; isLoading: boolean }) {
  const updateStatus = useUpdatePaymentStatus()
  const [refundTarget, setRefundTarget] = React.useState<string | null>(null)

  const handleStatus = (id: string, status: PaymentStatus, successMsg: string) => {
    updateStatus.mutate(
      { id, status },
      {
        onSuccess: () => toast.success(successMsg),
        onError: (error) =>
          toast.error(error instanceof ApiError ? error.detail : "No se pudo actualizar el pago"),
      }
    )
  }

  return (
    <FadeIn delay={0.1}>
      <Card>
        <CardHeader>
          <CardTitle>Transacciones recientes</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : payments.length === 0 ? (
            <EmptyState icon={Receipt} title="Todavía no hay transacciones" compact />
          ) : (
            <ul className="divide-y divide-foreground/6">
              {payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium tabular-nums">{formatCurrency(p.amount)}</p>
                    <p className="truncate text-[13px] text-muted-foreground">
                      {PAYMENT_TYPE_LABELS[p.payment_type]} · {PAYMENT_METHOD_LABELS[p.payment_method]} ·{" "}
                      {formatRelativeDate(p.created_at)}
                    </p>
                  </div>
                  <Badge className={cn("shrink-0", PAYMENT_STATUS_BADGE_CLASSES[p.status])}>
                    {PAYMENT_STATUS_LABELS[p.status]}
                  </Badge>
                  {p.status === "COMPLETED" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={updateStatus.isPending}
                      onClick={() => setRefundTarget(p.id)}
                    >
                      <RotateCcw className="size-3.5" />
                      Reembolsar
                    </Button>
                  )}
                  {p.status === "PENDING" && !p.membership_id && (
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={updateStatus.isPending}
                        onClick={() => handleStatus(p.id, "COMPLETED", "Pago marcado como completado")}
                      >
                        Completar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={updateStatus.isPending}
                        onClick={() => handleStatus(p.id, "FAILED", "Pago marcado como cancelado")}
                      >
                        <Ban className="size-3.5" />
                        Cancelar
                      </Button>
                    </div>
                  )}
                  {p.status === "PENDING" && p.membership_id && (
                    <span className="w-full text-xs text-muted-foreground sm:w-auto">
                      Apruébalo en &quot;Pendientes de aprobación&quot;
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={refundTarget !== null}
        onOpenChange={(open) => !open && setRefundTarget(null)}
        title="Reembolsar pago"
        description="Esta acción marca el pago como reembolsado y no se puede deshacer desde aquí. ¿Confirmas el reembolso?"
        confirmLabel="Reembolsar"
        isPending={updateStatus.isPending}
        onConfirm={() => {
          if (!refundTarget) return
          handleStatus(refundTarget, "REFUNDED", "Pago reembolsado")
          setRefundTarget(null)
        }}
      />
    </FadeIn>
  )
}
