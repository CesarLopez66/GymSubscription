"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"

import {
  Building2,
  CalendarDays,
  CreditCard,
  LayoutDashboard,
  Palette,
  Receipt,
  ScanLine,
  ShieldAlert,
  Tag,
  Users,
  Wallet,
} from "lucide-react"

import { AppShell, type NavItem } from "@/components/layout/app-shell"
import { RequireAuth } from "@/components/auth/require-auth"
import { branchesQueryOptions } from "@/hooks/use-branches"
import { checkInsQueryOptions } from "@/hooks/use-checkins"
import { useMyGym } from "@/hooks/use-gyms"
import { paymentsQueryOptions } from "@/hooks/use-payments"
import { usersQueryOptions } from "@/hooks/use-users"
import { membershipsQueryOptions } from "@/hooks/use-memberships"
import { promotionsQueryOptions } from "@/hooks/use-promotions"
import { classTypesQueryOptions } from "@/hooks/use-classes"

// Day-to-day operation (people, payments, check-in) is listed here too, not
// only under /branch: a gym without a branch manager — or an admin covering
// for one — must still be able to register members, approve payment
// receipts and check people in. These screens are gym-wide for an admin.
const SUBSCRIPTION_HREF = "/dashboard/subscription"

const navItems: NavItem[] = [
  { label: "Resumen", href: "/dashboard", icon: LayoutDashboard },
  {
    label: "Personas",
    href: "/dashboard/members",
    icon: Users,
    prefetch: (qc) => qc.prefetchQuery(usersQueryOptions("MEMBER", 1, 100)),
  },
  {
    label: "Pagos y punto de venta",
    href: "/dashboard/payments",
    icon: Wallet,
    prefetch: (qc) => qc.prefetchQuery(paymentsQueryOptions()),
  },
  {
    label: "Monitor de check-in",
    href: "/dashboard/check-in",
    icon: ScanLine,
    prefetch: (qc) => qc.prefetchQuery(checkInsQueryOptions(undefined, 25)),
  },
  {
    label: "Clases",
    href: "/dashboard/classes",
    icon: CalendarDays,
    prefetch: (qc) => qc.prefetchQuery(classTypesQueryOptions()),
  },
  {
    label: "Sucursales",
    href: "/dashboard/branches",
    icon: Building2,
    prefetch: (qc) => qc.prefetchQuery(branchesQueryOptions()),
  },
  {
    label: "Planes de membresía",
    href: "/dashboard/memberships",
    icon: CreditCard,
    prefetch: (qc) => qc.prefetchQuery(membershipsQueryOptions()),
  },
  {
    label: "Promociones",
    href: "/dashboard/promotions",
    icon: Tag,
    prefetch: (qc) => qc.prefetchQuery(promotionsQueryOptions()),
  },
  {
    label: "Suscripción",
    href: "/dashboard/subscription",
    icon: Receipt,
  },
  {
    label: "Personalización",
    href: "/dashboard/settings",
    icon: Palette,
  },
]

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth allowedRoles={["GYM_ADMIN"]}>
      <BlockedGymGuard>{children}</BlockedGymGuard>
    </RequireAuth>
  )
}

/** A suspended or cancelled gym's admin can still sign in, but only to pay
 * the platform subscription (the backend refuses everything else): the nav
 * shrinks to that screen and a banner explains why. */
function BlockedGymGuard({ children }: { children: React.ReactNode }) {
  const { data: gym } = useMyGym()
  const pathname = usePathname()
  const router = useRouter()
  const blocked = gym?.status === "SUSPENDED" || gym?.status === "CANCELLED"

  React.useEffect(() => {
    if (blocked && pathname !== SUBSCRIPTION_HREF) router.replace(SUBSCRIPTION_HREF)
  }, [blocked, pathname, router])

  return (
    <AppShell title="Admin" navItems={blocked ? navItems.filter((i) => i.href === SUBSCRIPTION_HREF) : navItems}>
      {blocked && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl bg-red-500/10 p-4 ring-1 ring-red-500/35">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-400" />
          <div className="space-y-1">
            <p className="font-semibold">
              Tu gimnasio está {gym?.status === "CANCELLED" ? "cancelado" : "suspendido"}
            </p>
            <p className="text-sm text-foreground/80">
              Tu equipo y tus miembros no pueden entrar mientras tanto. Elige un plan y sube el comprobante de
              pago: cuando la plataforma lo apruebe, el gimnasio se reactiva solo.
            </p>
          </div>
        </div>
      )}
      {children}
    </AppShell>
  )
}
