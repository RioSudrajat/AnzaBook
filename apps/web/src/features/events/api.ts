import type {
  CommunityCalendarDto,
  CommunityCalendarMemberDto,
  CommunityEventDetailDto,
  CommunityEventSummaryDto,
  CommunityWalletDto,
  DataResponse,
  EventCollaboratorSuggestionDto,
  EventRsvpDto,
  LocationSuggestionDto,
  PageMeta,
} from "@starter/shared/types";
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
import { apiFetch } from "@/lib/api/client";

export type EventsListResponse = {
  data: CommunityEventSummaryDto[];
  meta: PageMeta;
};

export type LocationSuggestion = LocationSuggestionDto;

// ==========================================
// 1. Events API
// ==========================================

export function listEvents(params?: ListEventsInput, signal?: AbortSignal) {
  return apiFetch<EventsListResponse>("/api/events", {
    query: params as Record<string, string | number | boolean | undefined>,
    signal,
  });
}

export async function getEvent(slug: string, signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<CommunityEventDetailDto>>(
    `/api/events/${encodeURIComponent(slug)}`,
    { signal },
  );
  return data;
}

export async function createEvent(input: CreateEventInput) {
  const { data } = await apiFetch<DataResponse<CommunityEventDetailDto>>(
    "/api/events",
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function rsvpEvent(slug: string, input: RsvpEventInput) {
  const { data } = await apiFetch<DataResponse<EventRsvpDto>>(
    `/api/events/${encodeURIComponent(slug)}/rsvp`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function cancelRsvp(slug: string) {
  const { data } = await apiFetch<
    DataResponse<{ success: boolean; message: string }>
  >(`/api/events/${encodeURIComponent(slug)}/rsvp`, {
    method: "DELETE",
  });
  return data;
}

export async function updateEvent(slug: string, input: UpdateEventInput) {
  const { data } = await apiFetch<DataResponse<CommunityEventDetailDto>>(
    `/api/events/${encodeURIComponent(slug)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function deleteEvent(slug: string) {
  const { data } = await apiFetch<
    DataResponse<{ success: boolean; message: string }>
  >(`/api/events/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
  return data;
}

export async function getEventAttendees(slug: string, signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<EventRsvpDto[]>>(
    `/api/events/${encodeURIComponent(slug)}/attendees`,
    { signal },
  );
  return data;
}

export async function approveRsvp(slug: string, rsvpId: string) {
  const { data } = await apiFetch<DataResponse<EventRsvpDto>>(
    `/api/events/${encodeURIComponent(slug)}/rsvp/${encodeURIComponent(rsvpId)}/approve`,
    {
      method: "POST",
    },
  );
  return data;
}

export async function rejectRsvp(slug: string, rsvpId: string) {
  const { data } = await apiFetch<DataResponse<EventRsvpDto>>(
    `/api/events/${encodeURIComponent(slug)}/rsvp/${encodeURIComponent(rsvpId)}/reject`,
    {
      method: "POST",
    },
  );
  return data;
}

export async function checkInRsvp(slug: string, input: CheckInRsvpInput) {
  const { data } = await apiFetch<DataResponse<EventRsvpDto>>(
    `/api/events/${encodeURIComponent(slug)}/check-in`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function reportEvent(slug: string, input: ReportEventInput) {
  const { data } = await apiFetch<DataResponse<{ success: boolean }>>(
    `/api/events/${encodeURIComponent(slug)}/report`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

// ==========================================
// 2. Calendars API
// ==========================================

export async function listCalendars(signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<CommunityCalendarDto[]>>(
    "/api/events/calendars",
    { signal },
  );
  return data;
}

export async function getCalendar(slug: string, signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<CommunityCalendarDto>>(
    `/api/events/calendars/${encodeURIComponent(slug)}`,
    { signal },
  );
  return data;
}

export async function createCalendar(input: CreateCalendarInput) {
  const { data } = await apiFetch<DataResponse<CommunityCalendarDto>>(
    "/api/events/calendars",
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function toggleFollowCalendar(slug: string) {
  const { data } = await apiFetch<DataResponse<{ following: boolean }>>(
    `/api/events/calendars/${encodeURIComponent(slug)}/follow`,
    {
      method: "POST",
    },
  );
  return data;
}

export async function joinCalendar(slug: string) {
  const { data } = await apiFetch<
    DataResponse<{ success: boolean; role: string }>
  >(`/api/events/calendars/${encodeURIComponent(slug)}/join`, {
    method: "POST",
  });
  return data;
}

export async function leaveCalendar(slug: string) {
  const { data } = await apiFetch<
    DataResponse<{ success: boolean; message: string }>
  >(`/api/events/calendars/${encodeURIComponent(slug)}/leave`, {
    method: "DELETE",
  });
  return data;
}

export async function getCalendarMembers(slug: string, signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<CommunityCalendarMemberDto[]>>(
    `/api/events/calendars/${encodeURIComponent(slug)}/members`,
    { signal },
  );
  return data;
}

export async function addCalendarMember(
  slug: string,
  input: AddCalendarMemberInput,
) {
  const { data } = await apiFetch<DataResponse<CommunityCalendarMemberDto>>(
    `/api/events/calendars/${encodeURIComponent(slug)}/members`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function updateCalendarMemberRole(
  slug: string,
  memberId: string,
  input: UpdateCalendarMemberInput,
) {
  const { data } = await apiFetch<DataResponse<CommunityCalendarMemberDto>>(
    `/api/events/calendars/${encodeURIComponent(slug)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function removeCalendarMember(slug: string, memberId: string) {
  const { data } = await apiFetch<DataResponse<{ removed: boolean }>>(
    `/api/events/calendars/${encodeURIComponent(slug)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "DELETE",
    },
  );
  return data;
}

export async function getCommunityWallet(slug: string, signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<CommunityWalletDto>>(
    `/api/events/calendars/${encodeURIComponent(slug)}/wallet`,
    { signal },
  );
  return data;
}

export async function getLocationSuggestions(signal?: AbortSignal) {
  const { data } = await apiFetch<DataResponse<LocationSuggestion[]>>(
    "/api/events/locations/suggestions",
    { signal },
  );
  return data;
}

export async function searchEventCollaborators(
  q: string,
  signal?: AbortSignal,
) {
  const { data } = await apiFetch<
    DataResponse<EventCollaboratorSuggestionDto[]>
  >("/api/events/collaborators/search", {
    query: { q },
    signal,
  });
  return data;
}
