import type { UserRole } from "@/lib/types"

// Mirrors the backend's ROLE_ASSIGNABLE_BY (app/api/v1/endpoints/users.py):
// which staff roles the viewer may grant/revoke on someone else, or browse
// their people list by. A GYM_ADMIN can touch any staff role including
// BRANCH_MANAGER itself; a BRANCH_MANAGER can only manage their own
// TRAINER/NUTRITIONIST staff — never mint another manager or an admin.
export function assignableStaffRoles(viewerRoles: UserRole[]): UserRole[] {
  if (viewerRoles.includes("GYM_ADMIN")) {
    return ["GYM_ADMIN", "BRANCH_MANAGER", "TRAINER", "NUTRITIONIST", "INSTRUCTOR"]
  }
  if (viewerRoles.includes("BRANCH_MANAGER")) {
    return ["TRAINER", "NUTRITIONIST", "INSTRUCTOR"]
  }
  return []
}

// Roles a BRANCH_MANAGER can never edit or deactivate on another account —
// mirrors the backend's _PROTECTED_FROM_SCOPED_ACTORS (users.py).
const PROTECTED_FROM_BRANCH_MANAGER: UserRole[] = ["GYM_ADMIN", "BRANCH_MANAGER"]

/** Gym-wide settings only the gym's admin may change: payment QR, the gym's
 * own entrance QR, plans, promotions, branding, the platform subscription. */
export function canManageGymSettings(viewerRoles: UserRole[]): boolean {
  return viewerRoles.includes("GYM_ADMIN")
}

/** Whether the viewer may edit or (de)activate `target`'s account. */
export function canManagePerson(viewerRoles: UserRole[], target: { roles: UserRole[] }): boolean {
  if (viewerRoles.includes("GYM_ADMIN")) return true
  if (!viewerRoles.includes("BRANCH_MANAGER")) return false
  return !target.roles.some((r) => PROTECTED_FROM_BRANCH_MANAGER.includes(r))
}

/** Building and editing workout routines (POST/PATCH /workouts) — a
 * nutritionist only works on evaluations and macros. */
export function canEditRoutines(viewerRoles: UserRole[]): boolean {
  return viewerRoles.includes("TRAINER") || viewerRoles.includes("GYM_ADMIN")
}

/** Managing the exercise catalog (POST/PATCH/DELETE /exercises). */
export function canManageExercises(viewerRoles: UserRole[]): boolean {
  return viewerRoles.includes("TRAINER") || viewerRoles.includes("GYM_ADMIN")
}

/** Scheduling, editing and cancelling group classes (POST/PATCH
 * /classes/sessions) — a branch manager only within their own branch. */
export function canScheduleClasses(viewerRoles: UserRole[]): boolean {
  return viewerRoles.includes("GYM_ADMIN") || viewerRoles.includes("BRANCH_MANAGER")
}

/** The client-coaching screens (clients' routines, evaluations, macros and
 * the exercise catalog) — an instructor who only teaches group classes
 * doesn't get them. */
export function canCoachClients(viewerRoles: UserRole[]): boolean {
  return ["TRAINER", "NUTRITIONIST", "GYM_ADMIN"].some((r) => viewerRoles.includes(r as UserRole))
}
