"use client"

import { usePathname } from "next/navigation"
import { LogOut } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useGymTheme } from "@/components/layout/app-shell"
import { MemberBottomNav } from "@/components/layout/member-bottom-nav"
import { NotificationBell } from "@/components/feedback/notification-bell"
import { RequireAuth } from "@/components/auth/require-auth"
import { useLogout } from "@/hooks/use-auth"
import { useMyGym } from "@/hooks/use-gyms"
import { useStoredGymName } from "@/hooks/use-stored-gym-name"
import { useAuthStore } from "@/store/auth-store"

// Unlike before the bottom-nav split, MembershipGate is no longer applied
// here for every tab: the Escáner and Membresía tabs must stay reachable
// even without an active subscription (that's exactly where a member sees
// why they're blocked and pays), so each tab that should stay locked wraps
// itself in <MembershipGate> individually — see routine/nutrition/stats pages.
export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth allowedRoles={["MEMBER"]}>
      <MemberShell>{children}</MemberShell>
    </RequireAuth>
  )
}

function MemberShell({ children }: { children: React.ReactNode }) {
  const logout = useLogout()
  const pathname = usePathname()
  // Same gym branding as the staff panels (AppShell): without it a member
  // only ever saw the default purple, whatever colors their gym picked.
  useGymTheme()
  const { data: gym } = useMyGym()
  // Instant-paint fallback while GET /gyms/me is in flight — see the
  // matching comment on HeaderBrand in components/layout/app-shell.tsx.
  const cachedName = useStoredGymName(useAuthStore((s) => s.user?.gym_id ?? null))
  const gymName = gym?.name ?? cachedName

  return (
    <div className="bg-gym-radial relative mx-auto flex h-dvh w-full max-w-lg flex-col overflow-hidden">
      <div aria-hidden className="bg-app-backdrop absolute inset-0 -z-10" />
      <header className="relative flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-sidebar/85 pr-2 pl-4 text-sidebar-foreground backdrop-blur-sm">
        <span className="min-w-0 truncate font-heading text-[22px] leading-none font-bold tracking-wide text-gradient-gym">
          {gymName ?? "Mi panel"}
        </span>
        <div className="flex items-center">
          <NotificationBell />
          <Button
            variant="ghost"
            size="icon-lg"
            onClick={logout}
            aria-label="Cerrar sesión"
            className="text-sidebar-foreground/70 hover:bg-sidebar-accent"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>
      <main className="relative min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-6">
        {/* Enter-only CSS fade — see the matching note in app-shell.tsx. */}
        <div key={pathname} className="animate-page-in space-y-4">
          {children}
        </div>
      </main>
      <MemberBottomNav />
    </div>
  )
}
