import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  AddCalendarMemberInput,
  CheckInRsvpInput,
  CreateCalendarInput,
  CreateEventInput,
  ListEventsInput,
  ReportEventInput,
  RsvpEventInput,
  UpdateCalendarMemberInput,
  UpdateEventInput,
} from "@starter/shared/validators/community";
import {
  addCalendarMember,
  approveRsvp,
  cancelRsvp,
  checkInRsvp,
  createCalendar,
  createEvent,
  deleteEvent,
  joinCalendar,
  leaveCalendar,
  rejectRsvp,
  removeCalendarMember,
  reportEvent,
  rsvpEvent,
  toggleFollowCalendar,
  updateCalendarMemberRole,
  updateEvent,
} from "./api";
import {
  calendarDetailQuery,
  calendarMembersQuery,
  calendarsQuery,
  communityWalletQuery,
  eventAttendeesQuery,
  eventDetailQuery,
  eventsInfiniteQuery,
  eventsKeys,
  eventsQuery,
  locationSuggestionsQuery,
} from "./queries";

export function useEvents(params?: ListEventsInput) {
  return useQuery(eventsQuery(params));
}

export function useInfiniteEvents(params?: Omit<ListEventsInput, "offset">) {
  return useInfiniteQuery(eventsInfiniteQuery(params));
}

export function useEvent(slug: string) {
  return useQuery({
    ...eventDetailQuery(slug),
    enabled: Boolean(slug),
  });
}

export const useEventDetail = useEvent;

export function useCalendars() {
  return useQuery(calendarsQuery());
}

export function useCalendar(slug: string) {
  return useQuery({
    ...calendarDetailQuery(slug),
    enabled: Boolean(slug),
  });
}

export function useLocationSuggestions() {
  return useQuery(locationSuggestionsQuery());
}

export function useCreateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateEventInput) => createEvent(input),
    onSuccess: (newEvent) => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.all });
      return newEvent;
    },
  });
}

export function useRsvpEvent(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RsvpEventInput) => rsvpEvent(slug, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.lists() });
    },
  });
}

export function useCancelRsvp(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelRsvp(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.lists() });
    },
  });
}

export function useEventAttendees(slug: string) {
  return useQuery({
    ...eventAttendeesQuery(slug),
    enabled: Boolean(slug),
  });
}

export function useUpdateEvent(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateEventInput) => updateEvent(slug, input),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.lists() });
      return updated;
    },
  });
}

export function useDeleteEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) => deleteEvent(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.all });
    },
  });
}

export function useApproveRsvp(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rsvpId: string) => approveRsvp(slug, rsvpId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.attendees(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.lists() });
    },
  });
}

export function useRejectRsvp(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rsvpId: string) => rejectRsvp(slug, rsvpId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.attendees(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.lists() });
    },
  });
}

export function useCheckInRsvp(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CheckInRsvpInput) => checkInRsvp(slug, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.attendees(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.lists() });
    },
  });
}

export function useReportEvent(slug: string) {
  return useMutation({
    mutationFn: (input: ReportEventInput) => reportEvent(slug, input),
  });
}

export function useCreateCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCalendarInput) => createCalendar(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
    },
  });
}

export function useToggleFollowCalendar(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => toggleFollowCalendar(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendar(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
      queryClient.invalidateQueries({ queryKey: ["social"] });
      queryClient.invalidateQueries({
        queryKey: ["creator", "recommendations"],
      });
    },
  });
}

export function useCalendarMembers(slug: string) {
  return useQuery({
    ...calendarMembersQuery(slug),
    enabled: Boolean(slug),
  });
}

export function useCommunityWallet(slug: string, enabled = true) {
  return useQuery({
    ...communityWalletQuery(slug),
    enabled: Boolean(slug) && enabled,
  });
}

export function useJoinCalendar(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => joinCalendar(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendar(slug) });
      queryClient.invalidateQueries({
        queryKey: eventsKeys.calendarMembers(slug),
      });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
    },
  });
}

export function useLeaveCalendar(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => leaveCalendar(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendar(slug) });
      queryClient.invalidateQueries({
        queryKey: eventsKeys.calendarMembers(slug),
      });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
    },
  });
}

export function useAddCalendarMember(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AddCalendarMemberInput) =>
      addCalendarMember(slug, input),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: eventsKeys.calendarMembers(slug),
      });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendar(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
    },
  });
}

export function useUpdateCalendarMemberRole(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      memberId,
      input,
    }: {
      memberId: string;
      input: UpdateCalendarMemberInput;
    }) => updateCalendarMemberRole(slug, memberId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: eventsKeys.calendarMembers(slug),
      });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendar(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
    },
  });
}

export function useRemoveCalendarMember(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) => removeCalendarMember(slug, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: eventsKeys.calendarMembers(slug),
      });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendar(slug) });
      queryClient.invalidateQueries({ queryKey: eventsKeys.calendars() });
    },
  });
}
