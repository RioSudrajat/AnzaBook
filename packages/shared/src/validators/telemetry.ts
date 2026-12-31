import { z } from "zod";

export const TELEMETRY_ROUTE_GROUPS = [
  "feed",
  "explore",
  "events",
  "library",
  "profile",
  "settings",
  "book",
  "reader",
  "article",
  "story",
  "discussion",
  "share",
  "spots",
  "studio",
  "other",
] as const;

export const telemetryRouteGroupSchema = z.enum(TELEMETRY_ROUTE_GROUPS);
export type TelemetryRouteGroup = z.infer<typeof telemetryRouteGroupSchema>;

export const recordPresenceSchema = z
  .object({
    routeGroup: telemetryRouteGroupSchema,
  })
  .strict();

export type RecordPresenceInput = z.infer<typeof recordPresenceSchema>;
