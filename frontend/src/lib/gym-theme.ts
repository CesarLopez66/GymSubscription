// The rule for colors in the whole app:
//
// - By default every screen uses GymOps Ai's own palette (globals.css).
// - A gym's custom colors (set on its record) replace it ONLY on that gym's
//   own screens: the staff and member panels under GYM_SCOPED_PATH_PREFIXES,
//   for a signed-in user who belongs to that gym, and only for the colors
//   the gym actually customized.
// - Everything else — login, registration, password reset, the superadmin
//   platform panel — always shows the product palette, whatever gym was
//   last open in this browser.
//
// Shared between the pre-hydration inline script in app/layout.tsx (a
// Server Component) and client-side consumers (useGymTheme/useStoredGymName)
// — both read the same localStorage entry so a returning visitor's
// last-known gym colors/name paint immediately on that gym's screens,
// instead of flashing the default theme until GET /gyms/me resolves. Kept
// free of any React import: app/layout.tsx pulls in just these constants,
// and Next.js refuses to let a Server Component import a module that also
// depends on a client-only hook (see hooks/use-stored-gym-name.ts).
export const GYM_THEME_STORAGE_KEY = "subgym-gym-theme"
export const AUTH_STORAGE_KEY = "subgym-auth"

/** The product palette's --primary and --accent (globals.css) in hex, for
 * places that need a hex value, like a color picker's swatch while a gym
 * hasn't chosen its own color. Keep in sync with globals.css. */
export const DEFAULT_PRIMARY_HEX = "#6774fc"
export const DEFAULT_SECONDARY_HEX = "#3a2659"

/** Screens that belong to one gym and may wear its colors. */
export const GYM_SCOPED_PATH_PREFIXES = ["/dashboard", "/branch", "/trainer", "/member"] as const

/** CSS custom properties a gym's colors override, all from globals.css. */
export const GYM_THEME_VARS = [
  "--primary",
  "--primary-solid",
  "--primary-foreground",
  "--ring",
  "--sidebar-primary",
  "--sidebar-primary-foreground",
  "--sidebar-ring",
  "--chart-1",
  "--accent",
  "--accent-foreground",
  "--sidebar-accent",
] as const

export interface StoredGymTheme {
  /** The gym these colors belong to — a cached theme is only ever applied
   * for a signed-in user of this same gym. */
  gym_id: string
  name: string | null
  primary_color: string | null
  secondary_color: string | null
}

export function isGymScopedPath(pathname: string): boolean {
  return GYM_SCOPED_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

/** The cache holds one entry per gym (keyed by gym_id), so a browser
 * shared by several gyms' staff — a front desk, a demo machine — paints
 * each gym's colors right away instead of only the last one opened. */
type StoredGymThemes = Record<string, StoredGymTheme>

function readAll(): StoredGymThemes {
  try {
    const raw = localStorage.getItem(GYM_THEME_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    // An entry from before the cache was keyed per gym is a single theme
    // object with no gym_id — not trustworthy, so it's simply dropped.
    return parsed && typeof parsed === "object" && !("primary_color" in parsed) ? (parsed as StoredGymThemes) : {}
  } catch {
    return {}
  }
}

export function storeGymTheme(theme: StoredGymTheme): void {
  try {
    const all = readAll()
    const prev = all[theme.gym_id]
    if (
      prev?.name === theme.name &&
      prev?.primary_color === theme.primary_color &&
      prev?.secondary_color === theme.secondary_color
    ) {
      return
    }
    all[theme.gym_id] = theme
    localStorage.setItem(GYM_THEME_STORAGE_KEY, JSON.stringify(all))
  } catch {
    // Storage unavailable (private browsing, quota) — the CSS custom
    // properties still get set for this session, just not cached for next.
  }
}

// useStoredGymTheme (use-stored-gym-name.ts) feeds this straight into
// useSyncExternalStore as its getSnapshot, which requires a referentially
// stable return value whenever the underlying data hasn't changed — a
// fresh JSON.parse on every call breaks that (a new object each time reads
// as "changed" even when it isn't) and React throws "getSnapshot should be
// cached" / loops forever re-rendering. Parsing only when the raw string
// itself changes keeps the same object identity across calls in between.
let cachedRaw: string | null | undefined
let cachedThemes: StoredGymThemes = {}

/** The cached theme of `gymId` — never another gym's. */
export function readStoredGymTheme(gymId: string): StoredGymTheme | null {
  try {
    const raw = localStorage.getItem(GYM_THEME_STORAGE_KEY)
    if (raw !== cachedRaw) {
      cachedRaw = raw
      cachedThemes = readAll()
    }
    return cachedThemes[gymId] ?? null
  } catch {
    // Also covers SSR (no `localStorage` global) and private-browsing —
    // callers fall back to whatever GET /gyms/me eventually returns.
    return null
  }
}

// Readable foreground (near-black or near-white) for a hex background,
// via relative luminance — good enough for arbitrary brand colors without
// needing a full color-contrast library. The inline script in
// app/layout.tsx carries a hand-written copy; keep the two in sync.
export function readableForeground(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.55 ? "oklch(0.2 0.02 275)" : "oklch(0.98 0.01 275)"
}
