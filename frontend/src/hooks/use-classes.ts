import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api } from "@/lib/api-client"
import type {
  ClassBooking,
  ClassBookingStatus,
  ClassPerson,
  ClassSession,
  ClassType,
  MyClassBooking,
  PublicBooking,
  PublicClassSchedule,
} from "@/lib/types"

export interface ClassTypeInput {
  name: string
  description?: string | null
  color?: string | null
  default_capacity: number
  default_duration_minutes: number
  allow_guests: boolean
  is_active?: boolean
}

export interface ClassSessionInput {
  class_type_id: string
  branch_id?: string | null
  instructor_id?: string | null
  starts_at: string
  duration_minutes?: number
  capacity?: number
  room?: string | null
  notes?: string | null
  repeat_weeks?: number
}

export interface GuestInput {
  name: string
  email: string
  phone?: string
}

export interface SessionFilters {
  start: string
  end: string
  branchId?: string
  instructorId?: string
  mine?: boolean
}

// Any change to a class or a booking can move counts, waitlists and "my
// bookings" at once — refetch the whole family instead of guessing which.
function useInvalidateClasses() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ["classes"] })
}

export function classTypesQueryOptions(includeInactive = false) {
  return queryOptions({
    queryKey: ["classes", "types", includeInactive] as const,
    queryFn: () => api.get<ClassType[]>(`/classes/types?include_inactive=${includeInactive}`),
    staleTime: 5 * 60 * 1000,
  })
}

export function useClassTypes(includeInactive = false) {
  return useQuery(classTypesQueryOptions(includeInactive))
}

export function useCreateClassType() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: (input: ClassTypeInput) => api.post<ClassType>("/classes/types", input),
    onSuccess: invalidate,
  })
}

export function useUpdateClassType() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<ClassTypeInput> }) =>
      api.patch<ClassType>(`/classes/types/${id}`, input),
    onSuccess: invalidate,
  })
}

export function useInstructors(enabled = true) {
  return useQuery({
    queryKey: ["classes", "instructors"],
    queryFn: () => api.get<ClassPerson[]>("/classes/instructors"),
    staleTime: 5 * 60 * 1000,
    enabled,
  })
}

export function classSessionsQueryOptions(filters: SessionFilters) {
  return queryOptions({
    queryKey: ["classes", "sessions", filters] as const,
    queryFn: () => {
      const params = new URLSearchParams({ start: filters.start, end: filters.end })
      if (filters.branchId) params.set("branch_id", filters.branchId)
      if (filters.instructorId) params.set("instructor_id", filters.instructorId)
      if (filters.mine) params.set("mine", "true")
      return api.get<ClassSession[]>(`/classes/sessions?${params.toString()}`)
    },
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  })
}

export function useClassSessions(filters: SessionFilters) {
  return useQuery(classSessionsQueryOptions(filters))
}

export function useCreateClassSessions() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: (input: ClassSessionInput) => api.post<ClassSession[]>("/classes/sessions", input),
    onSuccess: invalidate,
  })
}

export function useUpdateClassSession() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<Omit<ClassSessionInput, "class_type_id">> }) =>
      api.patch<ClassSession>(`/classes/sessions/${id}`, input),
    onSuccess: invalidate,
  })
}

export function useCancelClassSession() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: ({ id, reason, includeFollowing }: { id: string; reason?: string; includeFollowing: boolean }) =>
      api.post<ClassSession[]>(`/classes/sessions/${id}/cancel`, {
        reason: reason || null,
        include_following: includeFollowing,
      }),
    onSuccess: invalidate,
  })
}

export function useSessionBookings(sessionId: string | null) {
  return useQuery({
    queryKey: ["classes", "bookings", sessionId],
    queryFn: () => api.get<ClassBooking[]>(`/classes/sessions/${sessionId}/bookings`),
    enabled: !!sessionId,
  })
}

export function useAddBooking() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: ({ sessionId, userId, guest }: { sessionId: string; userId?: string; guest?: GuestInput }) =>
      api.post<ClassBooking>(`/classes/sessions/${sessionId}/bookings`, {
        user_id: userId ?? null,
        guest: guest ?? null,
      }),
    onSuccess: invalidate,
  })
}

export function useSetAttendance() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: ({ bookingId, status }: { bookingId: string; status: ClassBookingStatus }) =>
      api.post<void>(`/classes/bookings/${bookingId}/attendance`, { status }),
    onSuccess: invalidate,
  })
}

export function useCancelBooking() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: (bookingId: string) => api.post<void>(`/classes/bookings/${bookingId}/cancel`),
    onSuccess: invalidate,
  })
}

export function useBookSession() {
  const invalidate = useInvalidateClasses()
  return useMutation({
    mutationFn: (sessionId: string) => api.post<ClassSession>(`/classes/sessions/${sessionId}/book`),
    onSuccess: invalidate,
  })
}

export function useMyClassBookings() {
  return useQuery({
    queryKey: ["classes", "my-bookings"],
    queryFn: () => api.get<MyClassBooking[]>("/classes/my-bookings"),
    staleTime: 30 * 1000,
  })
}

// --- Página pública (sin cuenta) ---------------------------------------------

export function usePublicSchedule(subdomain: string) {
  return useQuery({
    queryKey: ["public-classes", subdomain],
    queryFn: () => api.get<PublicClassSchedule>(`/public/classes/${subdomain}`, { skipAuth: true }),
    staleTime: 30 * 1000,
    retry: false,
  })
}

export function usePublicBook(subdomain: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ sessionId, guest }: { sessionId: string; guest: GuestInput }) =>
      api.post<PublicBooking>(`/public/classes/${subdomain}/sessions/${sessionId}/book`, guest, {
        skipAuth: true,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["public-classes", subdomain] }),
  })
}

export function usePublicBooking(subdomain: string, token: string) {
  return useQuery({
    queryKey: ["public-booking", subdomain, token],
    queryFn: () => api.get<PublicBooking>(`/public/classes/${subdomain}/bookings/${token}`, { skipAuth: true }),
    retry: false,
  })
}

export function usePublicCancelBooking(subdomain: string, token: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api.post<PublicBooking>(`/public/classes/${subdomain}/bookings/${token}/cancel`, undefined, {
        skipAuth: true,
      }),
    onSuccess: (data) => queryClient.setQueryData(["public-booking", subdomain, token], data),
  })
}
