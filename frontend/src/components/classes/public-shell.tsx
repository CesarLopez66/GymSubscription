import type * as React from "react"

import { Logo } from "@/components/brand/logo"

/** Frame for the no-account class pages: product palette (see the color
 * rule in lib/gym-theme.ts), the gym's name as the headline. */
export function PublicClassesShell({ gymName, children }: { gymName?: string; children: React.ReactNode }) {
  return (
    <div className="bg-app-backdrop relative min-h-dvh">
      <div className="bg-gym-radial pointer-events-none absolute inset-0" />
      <div className="relative mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:py-10">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Logo size="sm" />
          {gymName && (
            <p className="min-w-0 truncate font-heading text-xl font-bold tracking-wide text-gradient-gym">
              {gymName}
            </p>
          )}
        </header>
        {children}
      </div>
    </div>
  )
}
