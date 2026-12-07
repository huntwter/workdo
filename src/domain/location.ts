/**
 * Location, distance, and mapping-provider abstraction for Workdo.
 * Manual location & PIN code entry never depend on map API credentials.
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface IndianLocationSelection {
  label: string;
  locality: string;
  city: string;
  state: string;
  pinCode: string;
  coordinates?: Coordinates | null;
}

export const DEFAULT_CITY_COORDS: Record<string, { state: string; coords: Coordinates; pinPrefix: string }> = {
  Bengaluru: { state: 'Karnataka', coords: { latitude: 12.9716, longitude: 77.5946 }, pinPrefix: '560' },
  Mumbai: { state: 'Maharashtra', coords: { latitude: 19.076, longitude: 72.8777 }, pinPrefix: '400' },
  Delhi: { state: 'Delhi', coords: { latitude: 28.6139, longitude: 77.209 }, pinPrefix: '110' },
  Pune: { state: 'Maharashtra', coords: { latitude: 18.5204, longitude: 73.8567 }, pinPrefix: '411' },
  Hyderabad: { state: 'Telangana', coords: { latitude: 17.385, longitude: 78.4867 }, pinPrefix: '500' },
  Chennai: { state: 'Tamil Nadu', coords: { latitude: 13.0827, longitude: 80.2707 }, pinPrefix: '600' },
};

export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinLng * sinLng;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Rounds coordinates to ~1.1km precision so worker home street location is never exposed.
 */
export function roundApproxCoordinates(coords: Coordinates): Coordinates {
  return {
    latitude: Number(coords.latitude.toFixed(2)),
    longitude: Number(coords.longitude.toFixed(2)),
  };
}

export function isWithinServiceRadius(
  workerApprox: Coordinates | null,
  customerArea: Coordinates | null,
  radiusKm: number
): boolean {
  if (!workerApprox || !customerArea) return true; // Fall back to city/area match when manual address has no GPS
  return calculateDistanceKm(workerApprox, customerArea) <= radiusKm;
}

export function formatDistanceLabel(distanceKm: number | null): string {
  if (distanceKm === null || !Number.isFinite(distanceKm)) return 'Nearby';
  if (distanceKm < 1) return `${Math.max(100, Math.round(distanceKm * 1000))} m away`;
  return `${distanceKm.toFixed(1)} km away`;
}

