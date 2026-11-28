import { localDateKey } from "@/lib/week"
import type { ClassSession } from "@/lib/types"

const TIME = new Intl.DateTimeFormat("es-BO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const WEEKDAY_LONG = new Intl.DateTimeFormat("es-BO", { weekday: "long", day: "numeric", month: "short" })
const WEEKDAY_SHORT = new Intl.DateTimeFormat("es-BO", { weekday: "short" })
const DAY_MONTH = new Intl.DateTimeFormat("es-BO", { day: "numeric", month: "short" })

function tidy(text: string) {
  return text.replace(/\bde\b/g, "").replace(/\./g, "").replace(/sept/g, "sep").replace(/,/g, "").replace(/\s+/g, " ").trim()
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "18:00" */
export function formatTime(iso: string) {
  return TIME.format(new Date(iso))
}

/** "18:00 – 19:00" */
export function formatTimeRange(startIso: string, endIso: string) {
  return `${formatTime(startIso)} – ${formatTime(endIso)}`
}

/** "Jueves 16 oct" */
export function formatLongDay(date: Date | string) {
  return capitalize(tidy(WEEKDAY_LONG.format(typeof date === "string" ? new Date(date) : date)))
}

/** "Jue" */
export function formatShortWeekday(date: Date) {
  return capitalize(tidy(WEEKDAY_SHORT.format(date)))
}

/** "Jueves 16 oct · 18:00" */
export function formatClassWhen(iso: string) {
  return `${formatLongDay(iso)} · ${formatTime(iso)}`
}

/** The 7 local days (Monday first) of the week `offset` weeks from this one,
 * plus the [start, end) instants that bound them for the API. */
export function weekWindow(offset: number, today = new Date()) {
  const monday = new Date(today)
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday)
    day.setDate(monday.getDate() + i)
    return day
  })
  const end = new Date(monday)
  end.setDate(monday.getDate() + 7)
  const label = `${tidy(DAY_MONTH.format(days[0]))} – ${tidy(DAY_MONTH.format(days[6]))} ${days[6].getFullYear()}`
  return { days, start: monday.toISOString(), end: end.toISOString(), label }
}

/** Groups sessions by their local calendar day ("YYYY-MM-DD"). */
export function sessionsByDay<T extends { starts_at: string }>(sessions: T[]) {
  const map = new Map<string, T[]>()
  for (const session of sessions) {
    const key = localDateKey(new Date(session.starts_at))
    const list = map.get(key) ?? []
    list.push(session)
    map.set(key, list)
  }
  return map
}

/** Value for an `<input type="datetime-local">` from an ISO instant, in the
 * browser's local time. */
export function toDateTimeLocal(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Next full hour from now, as a datetime-local value — the default start
 * for a new class. */
export function nextHourLocal() {
  const d = new Date()
  d.setHours(d.getHours() + 1, 0, 0, 0)
  return toDateTimeLocal(d.toISOString())
}

export function durationMinutes(session: Pick<ClassSession, "starts_at" | "ends_at">) {
  return Math.round((new Date(session.ends_at).getTime() - new Date(session.starts_at).getTime()) / 60_000)
}

export function isPast(session: Pick<ClassSession, "starts_at">) {
  return new Date(session.starts_at).getTime() <= Date.now()
}

export function spotsLeft(session: Pick<ClassSession, "capacity" | "booked_count">) {
  return Math.max(0, session.capacity - session.booked_count)
}

/** Fallback when an activity has no color of its own. */
export const DEFAULT_CLASS_COLOR = "#6774fc"
