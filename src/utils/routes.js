// @ts-check
import { isPlaceholderName, TRANSPORT_MODES } from './travelRules.js';

const named = value => typeof value === 'string' && value && value === value.trim() && !value.includes('\0');
const time = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;

/** @param {import('../types').RouteTemplate} route */
export function validRoute(route) {
  if (!route || Object.keys(route).length !== 6 || !named(route.id) || !named(route.name) ||
      !time(route.createdAt) || !time(route.updatedAt) || route.updatedAt < route.createdAt ||
      !(route.lastUsedAt === null || time(route.lastUsedAt)) ||
      !Array.isArray(route.stops) || route.stops.length < 2) return false;
  const ids = new Set();
  return route.stops.every((stop, index) => {
    if (!stop || Object.keys(stop).length !== 3 || !named(stop.id) || ids.has(stop.id) ||
        !named(stop.label) || isPlaceholderName(stop.label)) return false;
    ids.add(stop.id);
    return index ? !!stop.arrivalMode && TRANSPORT_MODES.includes(stop.arrivalMode) : stop.arrivalMode === null;
  });
}
