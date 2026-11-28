"use client"

import * as React from "react"
import { toast } from "sonner"
import { Lock, QrCode, Trash2, Upload } from "lucide-react"

import { UploadExample } from "@/components/illustrations/upload-example"
import { ConfirmDialog } from "@/components/dialogs/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FadeIn } from "@/components/motion"
import { ApiError } from "@/lib/api-client"
import { canManageGymSettings } from "@/lib/role-permissions"
import { useMyGym, useUpdatePaymentQr } from "@/hooks/use-gyms"
import { useAuthStore } from "@/store/auth-store"

const MAX_QR_BYTES = 1_500_000

export function PaymentQrCard() {
  const { data: myGym } = useMyGym()
  const updateQr = useUpdatePaymentQr()
  const qrInputRef = React.useRef<HTMLInputElement>(null)
  const [confirmRemove, setConfirmRemove] = React.useState(false)
  // Only the gym's admin may change it (PATCH /gyms/me/payment-qr); a branch
  // manager sees it read-only, to show at the counter.
  const canEdit = canManageGymSettings(useAuthStore((s) => s.user?.roles ?? []))

  const handleRemove = () => {
    updateQr.mutate(null, {
      onSuccess: () => {
        setConfirmRemove(false)
        toast.success("QR de cobro quitado")
      },
      onError: (error) =>
        toast.error(error instanceof ApiError ? error.detail : "No se pudo quitar el QR"),
    })
  }

  const handleQrFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    if (!file.type.startsWith("image/")) {
      toast.error("Selecciona un archivo de imagen")
      return
    }
    if (file.size > MAX_QR_BYTES) {
      toast.error("La imagen es muy grande (máximo 1.5 MB)")
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      updateQr.mutate(reader.result as string, {
        onSuccess: () => toast.success("QR de cobro actualizado"),
        onError: (error) =>
          toast.error(error instanceof ApiError ? error.detail : "No se pudo subir el QR"),
      })
    }
    reader.readAsDataURL(file)
  }

  return (
    <FadeIn delay={0.02}>
      <Card className="overflow-hidden border-primary/30 bg-gym-radial">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <QrCode className="size-5" />
            QR de cobro del gimnasio
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          {myGym?.payment_qr_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={myGym.payment_qr_image}
              alt="QR de cobro"
              className="size-40 rounded-xl bg-white p-3 object-contain shadow-lg shadow-primary/20"
            />
          ) : (
            <div className="flex size-40 shrink-0 items-center justify-center rounded-xl border border-dashed border-muted-foreground/40 p-3 text-center text-xs text-muted-foreground">
              {canEdit ? "Todavía no has subido un QR de cobro" : "El gimnasio todavía no cargó su QR de cobro"}
            </div>
          )}
          <div className="flex flex-1 flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              Los pagos ahora se cobran solo mostrando este código para que el miembro
              transfiera desde su banco o billetera digital. Súbelo una vez y muéstralo en
              cada venta; luego registra el pago aquí para llevar el control.
            </p>
            {canEdit ? (
              <>
                <UploadExample kind="payment-qr" />
                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleQrFile}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={updateQr.isPending}
                    onClick={() => qrInputRef.current?.click()}
                  >
                    <Upload className="size-4" />
                    {updateQr.isPending ? "Subiendo…" : myGym?.payment_qr_image ? "Cambiar QR" : "Subir QR"}
                  </Button>
                  {myGym?.payment_qr_image && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={updateQr.isPending}
                      onClick={() => setConfirmRemove(true)}
                    >
                      <Trash2 className="size-4" />
                      Quitar QR
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <Lock className="size-3.5 shrink-0" />
                Solo el administrador del gimnasio puede cambiar este QR.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Quitar QR de cobro"
        description="Los miembros dejarán de ver el QR para pagar su membresía hasta que subas uno nuevo. ¿Confirmas?"
        confirmLabel="Quitar QR"
        isPending={updateQr.isPending}
        onConfirm={handleRemove}
      />
    </FadeIn>
  )
}
