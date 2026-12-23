import { shortRouteName } from "../../config/route-identity";
import {
  decodePolyline,
  parseOneBusAwayStop,
  parseVehicleMonitoringResponse,
} from "./parse-siri";
import type { RouteMapPayload } from "./types";

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as JsonObject;
}

function asArray(value: unknown): JsonObject[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v) => v && typeof v === "object") as JsonObject[];
}

function firstString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const s = value.find((v) => typeof v === "string");
    return typeof s === "string" ? s : null;
  }
  return null;
}

export function parseStopsForRoute(
  body: unknown,
  vehiclesBody: unknown,
  lineRef: string,
  fetchedAt: string,
): RouteMapPayload {
  const root = asObject(body);
  const data = asObject(root?.data);
  const entry = asObject(data?.entry);
  const refs = asObject(data?.references);

  const directions = asArray(entry?.stopGroupings).flatMap((grouping) => {
    const groups = asArray(grouping.stopGroups);
    return groups.map((group) => {
      const polylineEntries = asArray(group.polylines);
      const polylines = polylineEntries.map((p) =>
        decodePolyline(firstString(p.points) ?? ""),
      );
      const name = asObject(group.name);
      return {
        id: firstString(group.id) ?? "",
        name: firstString(name?.name) ?? "Direction",
        polylines,
        stopIds: asArray(group.stopIds)
          .map((id) => firstString(id))
          .filter((id): id is string => Boolean(id)),
      };
    });
  });

  const stopList = asArray(refs?.stops).map((s) => ({
    id: firstString(s.id) ?? "",
    code: firstString(s.code) ?? "",
    name: firstString(s.name) ?? "",
    lat: typeof s.lat === "number" ? s.lat : 0,
    lon: typeof s.lon === "number" ? s.lon : 0,
  }));

  const parsedVehicles = parseVehicleMonitoringResponse(vehiclesBody);

  const shortName = shortRouteName(lineRef);

  const currentTimeMs =
    typeof data?.currentTime === "number" ? data.currentTime : null;

  return {
    lineRef,
    routeShortName: shortName,
    responseTimestamp: currentTimeMs
      ? new Date(currentTimeMs).toISOString()
      : parsedVehicles.responseTimestamp,
    fetchedAt,
    directions,
    stops: stopList,
    vehicles: parsedVehicles.vehicles,
    alerts: parsedVehicles.alerts,
  };
}

export function parseStopInfoResponse(body: unknown, fetchedAt: string) {
  const parsed = parseOneBusAwayStop(body);
  if (!parsed) throw new Error("Invalid stop response");
  return { ...parsed, fetchedAt };
}