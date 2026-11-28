"use client"

import { CalendarDays, Dumbbell, Users } from "lucide-react"

import { AppShell, type NavItem } from "@/components/layout/app-shell"
import { RequireAuth } from "@/components/auth/require-auth"
import { canCoachClients } from "@/lib/role-permissions"
import type { UserRole } from "@/lib/types"
import { useAuthStore } from "@/store/auth-store"

const coachingItems: NavItem[] = [
  { label: "Clientes", href: "/trainer/clients", icon: Users },
  { label: "Ejercicios", href: "/trainer/exercises", icon: Dumbbell },
]
const classesItem: NavItem = { label: "Mis clases", href: "/trainer/classes", icon: CalendarDays }

// Whoever can be put in charge of a group class (see INSTRUCTOR_ROLES in
// the backend's group_class_service) — plus an admin who also teaches.
const TEACHING_ROLES: UserRole[] = ["INSTRUCTOR", "TRAINER", "GYM_ADMIN"]

export default function TrainerLayout({ children }: { children: React.ReactNode }) {
  const roles = useAuthStore((s) => s.user?.roles ?? [])
  const navItems = [
    ...(canCoachClients(roles) ? coachingItems : []),
    ...(roles.some((r) => TEACHING_ROLES.includes(r)) ? [classesItem] : []),
  ]

  return (
    <RequireAuth allowedRoles={["TRAINER", "NUTRITIONIST", "INSTRUCTOR", "GYM_ADMIN"]}>
      <AppShell title="Coaching" navItems={navItems}>
        {children}
      </AppShell>
    </RequireAuth>
  )
}
