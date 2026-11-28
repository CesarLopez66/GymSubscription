"use client"

import dynamic from "next/dynamic"
import { CalendarClock, CreditCard, LayoutDashboard, ScanLine, TrendingUp, Wallet } from "lucide-react"

import { EmptyState } from "@/components/feedback/empty-state"
import { PageTitle } from "@/components/layout/page-title"
import { Badge } from "@/components/ui/badge"
import { BranchFilter } from "@/components/forms/branch-filter"
import { KpiCard } from "@/components/data-display/kpi-card"
import { FadeIn } from "@/components/motion"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuthStore } from "@/store/auth-store"
import { useBranchFilterStore } from "@/store/branch-filter-store"
import { PAYMENT_STATUS_BADGE_CLASSES, urgencyBadgeClass } from "@/lib/badge-colors"
import { formatCurrency } from "@/lib/currency"
import { daysUntil, formatDayMonth, formatRelativeDate, formatToday } from "@/lib/format"
import { PAYMENT_STATUS_LABELS, PAYMENT_TYPE_LABELS } from "@/lib/labels"
import { cn } from "@/lib/utils"
import { localDateKey } from "@/lib/week"
import { useUsers } from "@/hooks/use-users"
import { useDailyRevenue, usePayments, useRevenueSummary } from "@/hooks/use-payments"
import { useCheckIns } from "@/hooks/use-checkins"
import { useSubscriptions } from "@/hooks/use-subscriptions"
import { useMemberships } from "@/hooks/use-memberships"
import { usePromotions } from "@/hooks/use-promotions"

// recharts is ~340 KB: loaded after the page's own numbers have painted,
// with a same-size placeholder so nothing jumps when it arrives.
const RevenueChart = dynamic(
  () => import("@/components/data-display/revenue-chart").then((m) => m.RevenueChart),
  { ssr: false, loading: () => <Skeleton className="h-56 w-full rounded-xl" /> }
)

const panelClass = "rounded-2xl bg-card/88 p-5 shadow-lg shadow-black/25 ring-1 ring-foreground/10"

export default function DashboardOverviewPage() {
  const user = useAuthStore((s) => s.user)
  const branchId = useBranchFilterStore((s) => s.branchId)
  const { data: members } = useUsers("MEMBER", 1, 1, branchId)
  const { data: trainers } = useUsers("TRAINER", 1, 1, branchId)
  const { data: nutritionists } = useUsers("NUTRITIONIST", 1, 1, branchId)
  const { data: revenue } = useRevenueSummary(branchId)
  const { data: dailyRevenue } = useDailyRevenue(30, branchId)
  const { data: payments } = usePayments(undefined, 1, 100, branchId)
  const { data: checkIns } = useCheckIns(undefined, { pageSize: 100, branchId })
  const { data: subscriptions } = useSubscriptions(undefined, 1, 100, branchId)
  const { data: plans } = useMemberships()
  const { data: promotions } = usePromotions(1, 100)

  const today = localDateKey(new Date())
  const activeSubs = (subscriptions?.items ?? []).filter((s) => s.status === "ACTIVE")
  const expiringSoon = activeSubs
    .filter((s) => {
      const d = daysUntil(s.end_date)
      return d >= 0 && d <= 7
    })
    .sort((a, b) => a.end_date.localeCompare(b.end_date))

  const checkInsToday = (checkIns?.items ?? []).filter(
    (c) => c.access_granted && localDateKey(new Date(c.timestamp)) === today
  ).length

  const promotionsLive = (promotions?.items ?? []).filter(
    (p) => p.is_active && p.start_date <= today && p.end_date >= today
  ).length

  const planNameById = new Map((plans?.items ?? []).map((p) => [p.id, p.name]))
  const planDistribution = (plans?.items ?? [])
    .map((plan) => ({
      name: plan.name,
      count: activeSubs.filter((s) => s.membership_id === plan.id).length,
    }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count)
  const topPlanCount = Math.max(1, ...planDistribution.map((p) => p.count))

  // Daily revenue for the last 30 days, aggregated server-side (GROUP BY
  // day over every COMPLETED payment) — no longer built by paging through
  // a fixed-size client-side payments list, which under-counted once a gym
  // did more than 100 transactions in the window.
  const revenuePoints = (dailyRevenue ?? []).map((d) => ({ date: d.date, amount: d.total }))
  const revenue30d = revenuePoints.reduce((sum, d) => sum + Number(d.amount), 0)

  const recentPayments = (payments?.items ?? []).slice(0, 6)

  const team = [
    trainers && `${trainers.total} ${trainers.total === 1 ? "entrenador" : "entrenadores"}`,
    nutritionists && `${nutritionists.total} ${nutritionists.total === 1 ? "nutricionista" : "nutricionistas"}`,
    `${promotionsLive} ${promotionsLive === 1 ? "promoción vigente" : "promociones vigentes"}`,
  ].filter(Boolean)

  return (
    <div className="space-y-6">
      <FadeIn>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <PageTitle icon={LayoutDashboard}>
              Hola, {user?.first_name ?? "Admin"}
            </PageTitle>
            <p className="text-sm text-muted-foreground">
              {formatToday()} · {team.join(" · ")}
            </p>
          </div>
          <BranchFilter />
        </div>
      </FadeIn>

      <FadeIn delay={0.02}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <KpiCard
            label="Membresías activas"
            icon={CreditCard}
            value={String(activeSubs.length)}
            suffix={members ? `de ${members.total}` : undefined}
            detail="Miembros con plan vigente"
          />
          <KpiCard
            label="Ingresos 30 días"
            icon={TrendingUp}
            value={formatCurrency(revenue30d)}
            detail={revenue ? `Total histórico ${formatCurrency(revenue.total_revenue)}` : undefined}
          />
          <KpiCard label="Check-ins hoy" icon={ScanLine} value={String(checkInsToday)} detail="Entradas con acceso concedido" />
          <KpiCard
            label="Vencen en 7 días"
            icon={CalendarClock}
            value={String(expiringSoon.length)}
            tone={expiringSoon.length > 0 ? "warning" : undefined}
            detail={expiringSoon.length > 0 ? "Recuérdales renovar" : "Nadie por vencer"}
          />
        </div>
      </FadeIn>

      <FadeIn delay={0.04}>
        <div className="flex flex-wrap items-start gap-3">
          <section className={cn(panelClass, "min-w-0 flex-[2_1_480px] space-y-4")}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-heading text-lg font-bold tracking-wide">Ingresos de los últimos 30 días</h2>
              <span className="text-[13px] text-muted-foreground">Pagos completados</span>
            </div>
            <RevenueChart data={revenuePoints} days={30} />
          </section>

          <section className={cn(panelClass, "min-w-0 flex-[1_1_320px] space-y-3")}>
            <div className="flex items-baseline justify-between">
              <h2 className="font-heading text-lg font-bold tracking-wide">Por vencer pronto</h2>
              <span className="text-[13px] text-muted-foreground">Próximos 7 días</span>
            </div>
            {expiringSoon.length === 0 ? (
              <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-400">
                Ninguna membresía vence esta semana.
              </p>
            ) : (
              <ul className="divide-y divide-foreground/6">
                {expiringSoon.slice(0, 6).map((s) => {
                  const days = daysUntil(s.end_date)
                  return (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{planNameById.get(s.membership_id) ?? "Plan"}</p>
                        <p className="text-[13px] text-muted-foreground">Vence el {formatDayMonth(s.end_date)}</p>
                      </div>
                      <Badge className={cn("shrink-0", urgencyBadgeClass(days))}>
                        {days === 0 ? "Hoy" : days === 1 ? "Mañana" : `${days} días`}
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </FadeIn>

      <FadeIn delay={0.06}>
        <div className="flex flex-wrap items-start gap-3">
          <section className={cn(panelClass, "min-w-0 flex-[1_1_360px] space-y-3.5")}>
            <h2 className="font-heading text-lg font-bold tracking-wide">Membresías activas por plan</h2>
            {planDistribution.length === 0 ? (
              <EmptyState icon={CreditCard} title="Sin membresías activas" compact />
            ) : (
              <ul className="space-y-3">
                {planDistribution.map((row) => (
                  <li key={row.name} className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span>{row.name}</span>
                      <span className="font-semibold tabular-nums">{row.count}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${(row.count / topPlanCount) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={cn(panelClass, "min-w-0 flex-[1_1_360px] space-y-2")}>
            <h2 className="font-heading text-lg font-bold tracking-wide">Pagos recientes</h2>
            {recentPayments.length === 0 ? (
              <EmptyState icon={Wallet} title="Todavía no hay pagos" compact />
            ) : (
              <ul className="divide-y divide-foreground/6">
                {recentPayments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-medium tabular-nums">{formatCurrency(p.amount)}</p>
                      <p className="text-[13px] text-muted-foreground">
                        {PAYMENT_TYPE_LABELS[p.payment_type]} · {formatRelativeDate(p.created_at)}
                      </p>
                    </div>
                    <Badge className={cn("shrink-0", PAYMENT_STATUS_BADGE_CLASSES[p.status])}>
                      {PAYMENT_STATUS_LABELS[p.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </FadeIn>
    </div>
  )
}
