"use client"

import { Building2, TrendingDown, TrendingUp } from "lucide-react"

import { EmptyState } from "@/components/feedback/empty-state"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { GYM_STATUS_BADGE_CLASSES, red } from "@/lib/badge-colors"
import { formatCurrency } from "@/lib/currency"
import { GYM_STATUS_LABELS, PLAN_TIER_LABELS } from "@/lib/labels"
import type { GymBreakdown, PlatformOverview } from "@/lib/types"

const MAX_ROWS = 8

function Trend({ pct }: { pct: number | null }) {
  if (pct === null) return null
  return pct >= 0 ? (
    <TrendingUp className="size-3.5 text-emerald-400" aria-label="En alza" />
  ) : (
    <TrendingDown className="size-3.5 text-red-400" aria-label="En baja" />
  )
}

// No Card wrapper — the dashboard section this renders inside already
// provides the container and the title. Only the columns the superadmin
// scans for are here; the per-role user counts live on each gym's page.
// Below lg the 7 columns don't fit without side-scrolling, so each gym
// becomes a stacked row instead.
export function GymPerformanceTable({ overview }: { overview: PlatformOverview | undefined }) {
  const rows = (overview?.gyms_breakdown ?? [])
    .slice()
    .sort((a, b) => b.platform_revenue_period - a.platform_revenue_period)
    .slice(0, MAX_ROWS)

  if (rows.length === 0) {
    return <EmptyState icon={Building2} title="Todavía no hay gimnasios registrados" compact className="px-5 pb-5" />
  }

  return (
    <>
      <ul className="divide-y divide-foreground/6 border-t border-foreground/6 lg:hidden">
        {rows.map((g) => (
          <GymRow key={g.gym_id} gym={g} />
        ))}
      </ul>

      <div className="hidden lg:block">
        <Table>
          <TableHeader>
            <TableRow className="text-xs tracking-wide uppercase">
              <TableHead className="pl-5">Gimnasio</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Miembros</TableHead>
              <TableHead className="text-right">Membresías activas</TableHead>
              <TableHead className="text-right">Ingresos plataforma</TableHead>
              <TableHead className="pr-5 text-right">Check-ins</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {rows.map((g) => (
              <TableRow key={g.gym_id}>
                <TableCell className="py-3 pl-5 font-medium">
                  <span className="flex flex-wrap items-center gap-2">
                    {g.gym_name}
                    {g.is_at_risk && <Badge className={red}>En riesgo</Badge>}
                  </span>
                </TableCell>
                <TableCell>{PLAN_TIER_LABELS[g.plan_tier]}</TableCell>
                <TableCell>
                  <Badge className={GYM_STATUS_BADGE_CLASSES[g.status]}>{GYM_STATUS_LABELS[g.status]}</Badge>
                </TableCell>
                <TableCell className="text-right">{g.users_by_role.MEMBER ?? 0}</TableCell>
                <TableCell className="text-right">{g.active_subscriptions}</TableCell>
                <TableCell className="text-right font-medium">{formatCurrency(g.platform_revenue_period)}</TableCell>
                <TableCell className="pr-5 text-right">
                  <span className="inline-flex items-center gap-1.5">
                    {g.checkins_period.toLocaleString("es-BO")}
                    <Trend pct={g.checkins_trend_pct} />
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

function GymRow({ gym: g }: { gym: GymBreakdown }) {
  return (
    <li className="space-y-2.5 px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-2 font-medium">
          {g.gym_name}
          {g.is_at_risk && <Badge className={red}>En riesgo</Badge>}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="text-[13px] text-muted-foreground">{PLAN_TIER_LABELS[g.plan_tier]}</span>
          <Badge className={GYM_STATUS_BADGE_CLASSES[g.status]}>{GYM_STATUS_LABELS[g.status]}</Badge>
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px] tabular-nums sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Miembros</dt>
          <dd className="font-medium">{g.users_by_role.MEMBER ?? 0}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Membresías activas</dt>
          <dd className="font-medium">{g.active_subscriptions}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Ingresos plataforma</dt>
          <dd className="font-medium">{formatCurrency(g.platform_revenue_period)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Check-ins</dt>
          <dd className="flex items-center gap-1.5 font-medium">
            {g.checkins_period.toLocaleString("es-BO")}
            <Trend pct={g.checkins_trend_pct} />
          </dd>
        </div>
      </dl>
    </li>
  )
}
