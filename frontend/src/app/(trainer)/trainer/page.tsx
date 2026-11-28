"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { canCoachClients } from "@/lib/role-permissions"
import { useAuthStore } from "@/store/auth-store"

export default function TrainerHomePage() {
  const router = useRouter()
  const roles = useAuthStore((s) => s.user?.roles)

  React.useEffect(() => {
    if (!roles) return
    // A class-only instructor has no clients to coach — land on their classes.
    router.replace(canCoachClients(roles) ? "/trainer/clients" : "/trainer/classes")
  }, [roles, router])

  return null
}
