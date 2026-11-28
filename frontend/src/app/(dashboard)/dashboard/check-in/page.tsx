"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { QRCodeSVG } from "qrcode.react"
import { toast } from "sonner"
import { CheckCircle2, DoorOpen, Info, Printer, QrCode, ScanLine, ShieldCheck, Smartphone, XCircle } from "lucide-react"

import { StepsGuide, type GuideStep } from "@/components/illustrations/steps-guide"
import { EmptyState } from "@/components/feedback/empty-state"
import { PageTitle } from "@/components/layout/page-title"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { BranchFilter } from "@/components/forms/branch-filter"
import { MemberPicker } from "@/components/forms/member-picker"
import { FadeIn } from "@/components/motion"
import { useAuthStore } from "@/store/auth-store"
import { useBranchFilterStore } from "@/store/branch-filter-store"
import { ApiError } from "@/lib/api-client"
import { canManageGymSettings } from "@/lib/role-permissions"
import { useCheckIns, useVerifyCheckIn } from "@/hooks/use-checkins"
import { useBranchCheckinQr, useRegenerateBranchCheckinQr } from "@/hooks/use-branches"
import { useCheckinQr, useRegenerateCheckinQr } from "@/hooks/use-gyms"
import { useUsers } from "@/hooks/use-users"
import { emerald, red } from "@/lib/badge-colors"
import { cn } from "@/lib/utils"

const CHECKIN_STEPS: GuideStep[] = [
  { icon: Printer, title: "QR en la entrada", description: "Imprime el QR de entrada y colócalo a la vista en la puerta." },
  { icon: Smartphone, title: "El miembro lo escanea", description: "Desde su celular, en la pestaña Inicio de su panel." },
  { icon: ShieldCheck, title: "Se valida la membresía", description: "El sistema revisa al instante que su plan esté vigente." },
  { icon: DoorOpen, title: "Entrada registrada", description: "Aparece aquí en vivo, junto al resultado del acceso." },
]

// html5-qrcode touches `document`/camera APIs at import time, and it's only
// needed on this one page — load it lazily, client-side only, so every
// other route's bundle (and first paint) stays unaffected.
const QrScanner = dynamic(
  () => import("@/components/check-in/qr-scanner").then((m) => m.QrScanner),
  {
    ssr: false,
    loading: () => <Skeleton className="mx-auto aspect-square w-full max-w-xs rounded-lg" />,
  }
)

function EntranceQrCard() {
  // The gym's admin manages the gym-wide entrance QR; a branch manager only
  // has access to (and only regenerates) their own branch's.
  const user = useAuthStore((s) => s.user)
  const isAdmin = canManageGymSettings(user?.roles ?? [])
  const branchId = isAdmin ? "" : (user?.branch_id ?? "")
  const gymQr = useCheckinQr(isAdmin)
  const branchQr = useBranchCheckinQr(branchId)
  const { data, isLoading } = isAdmin ? gymQr : branchQr
  const regenerateGym = useRegenerateCheckinQr()
  const regenerateBranch = useRegenerateBranchCheckinQr()
  const regenerate = isAdmin ? regenerateGym : regenerateBranch

  const handleRegenerate = () => {
    const callbacks = {
      onSuccess: () => toast.success("Código regenerado — el póster impreso anterior ya no funciona"),
      onError: (error: Error) =>
        toast.error(error instanceof ApiError ? error.detail : "No se pudo regenerar el código"),
    }
    if (isAdmin) regenerateGym.mutate(undefined, callbacks)
    else regenerateBranch.mutate(branchId, callbacks)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <QrCode className="size-4 text-primary" />
          {isAdmin ? "QR de entrada" : "QR de entrada de tu sucursal"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-3">
        {isLoading && <Skeleton className="size-44 rounded-lg" />}
        {data && (
          <div className="rounded-xl bg-white p-3 shadow-lg shadow-primary/20">
            <QRCodeSVG value={data.checkin_qr_token} size={176} />
          </div>
        )}
        <p className="max-w-xs text-center text-xs text-muted-foreground">
          Imprime este código y pégalo en la entrada. Los miembros lo escanean con su
          celular para hacer check-in sin pasar por recepción.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRegenerate}
          disabled={regenerate.isPending}
        >
          {regenerate.isPending ? "Regenerando…" : "Regenerar código"}
        </Button>
      </CardContent>
    </Card>
  )
}

export default function CheckInMonitorPage() {
  const [selectedMember, setSelectedMember] = React.useState<string>("")
  const [scanKey, setScanKey] = React.useState(0)
  const lastScannedRef = React.useRef<{ code: string; at: number } | null>(null)
  const branchId = useBranchFilterStore((s) => s.branchId)
  const { data: members } = useUsers("MEMBER", 1, 100)
  const { data: checkIns } = useCheckIns(undefined, { live: true, branchId })
  const verify = useVerifyCheckIn()

  const memberName = (userId: string) => {
    const m = members?.items.find((u) => u.id === userId)
    return m ? `${m.first_name} ${m.last_name}` : userId.slice(0, 8)
  }

  const runVerify = React.useCallback(
    (userId: string) => {
      verify.mutate(userId, {
        onSuccess: (result) => {
          if (result.access_granted) {
            toast.success(`Acceso concedido — ${memberName(userId)}`)
          } else {
            toast.error(`Acceso denegado — ${result.denial_reason ?? "razón desconocida"}`)
          }
        },
        onError: (error) => {
          toast.error(error instanceof ApiError ? error.detail : "Falló el check-in")
        },
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [verify, members]
  )

  const handleManualScan = () => {
    if (!selectedMember) return
    runVerify(selectedMember)
  }

  const handleCameraScan = React.useCallback(
    (decodedText: string) => {
      const now = Date.now()
      // The camera decodes ~10 frames/sec while the code is in view; ignore
      // repeats of the same code within 4s instead of firing a check-in per
      // frame.
      if (
        lastScannedRef.current &&
        lastScannedRef.current.code === decodedText &&
        now - lastScannedRef.current.at < 4000
      ) {
        return
      }
      lastScannedRef.current = { code: decodedText, at: now }
      runVerify(decodedText)
    },
    [runVerify]
  )

  return (
    <div className="space-y-6">
      <FadeIn className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={ScanLine}>Monitor de check-in</PageTitle>
        <BranchFilter />
      </FadeIn>

      <FadeIn delay={0.02}>
        <Card>
          <CardHeader>
            <CardTitle>
              <Info />
              Cómo funciona la entrada
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StepsGuide steps={CHECKIN_STEPS} />
          </CardContent>
        </Card>
      </FadeIn>

      <div className="grid gap-6 lg:grid-cols-2">
        <FadeIn delay={0.05}>
          <EntranceQrCard />
        </FadeIn>

        <FadeIn delay={0.08}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ScanLine className="size-4 text-primary" />
                Verificación manual
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-3 text-xs text-muted-foreground">
                Los miembros ya pueden auto-registrar su entrada escaneando el QR de la
                puerta. Usa esto solo como respaldo (celular sin cámara, sin batería, etc).
              </p>
              <Tabs defaultValue="camera">
                <TabsList>
                  <TabsTrigger value="camera">Cámara</TabsTrigger>
                  <TabsTrigger value="manual">Selección manual</TabsTrigger>
                </TabsList>
                <TabsContent value="camera" className="pt-4">
                  <QrScanner key={scanKey} onScan={handleCameraScan} />
                  <p className="mt-2 text-center text-xs text-muted-foreground">
                    Apunta la cámara al código QR que el miembro muestra en su panel.
                  </p>
                  <Button
                    variant="link"
                    size="sm"
                    className="mx-auto mt-1 block"
                    onClick={() => setScanKey((k) => k + 1)}
                  >
                    Reiniciar cámara
                  </Button>
                </TabsContent>
                <TabsContent value="manual" className="pt-4">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="min-w-0 flex-1">
                      <MemberPicker value={selectedMember} onChange={setSelectedMember} />
                    </div>
                    <Button onClick={handleManualScan} disabled={!selectedMember || verify.isPending}>
                      {verify.isPending ? "Verificando…" : "Verificar acceso"}
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </FadeIn>
      </div>

      <FadeIn delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle>Actividad en vivo</CardTitle>
          </CardHeader>
          <CardContent>
            {(checkIns?.items?.length ?? 0) === 0 ? (
              <EmptyState icon={ScanLine} title="Todavía no hay check-ins hoy" description="Cada entrada aparece aquí en tiempo real." compact />
            ) : (
              <ul className="divide-y divide-foreground/6">
                {(checkIns?.items ?? []).map((c) => (
                  <li
                    key={c.id}
                    className={cn(
                      "-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2.5",
                      !c.access_granted && "bg-red-500/5"
                    )}
                  >
                    <span className="w-12 shrink-0 text-[13px] text-muted-foreground tabular-nums">
                      {new Date(c.timestamp).toLocaleTimeString("es-BO", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hourCycle: "h23",
                      })}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{memberName(c.user_id)}</span>
                    {c.access_granted ? (
                      <Badge className={cn("gap-1", emerald)}>
                        <CheckCircle2 className="size-3" />
                        Concedido
                      </Badge>
                    ) : (
                      <Badge className={cn("gap-1", red)}>
                        <XCircle className="size-3" />
                        {c.denial_reason ?? "Denegado"}
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </FadeIn>
    </div>
  )
}
