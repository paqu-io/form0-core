import { BUILDING_PLAN_VERSION } from './model.js';

/**
 * Plans saved by a newer plan version than this core reads (step 6, 2, unit 7, 2026-12-12). Every
 * plan JSON a record holds (`*_model`, `room_vertices`, `wall_geometry`) carries the version that
 * wrote it; a plan is written whole, so its floors' version is the plan's. A newer plan isn't
 * shown or changed: core refuses it with `newer_plan_version` and both numbers, and hosts ask
 * `findNewerBuildingPlanVersion` before showing it. Older versions would run their migrations
 * here; there are none (version 2 is the first released), and versions below 2, never released,
 * stay refused as malformed.
 */

/** @param {number} version */
export function newerBuildingPlanError(version) {
  return Object.assign(
    new TypeError(
      'This building plan was saved with a newer version of the app. Update the app to see or ' +
        `change it. Plan version ${version}; this app reads version ${BUILDING_PLAN_VERSION}.`
    ),
    {
      code: 'newer_plan_version',
      context: { version, supportedVersion: BUILDING_PLAN_VERSION },
    }
  );
}

/** Throw for a decoded plan JSON written by a newer version; anything else is left to the caller. */
export function refuseNewerBuildingPlan(decoded) {
  const version = decoded?.version;
  if (Number.isInteger(version) && version > BUILDING_PLAN_VERSION)
    throw newerBuildingPlanError(version);
}

function storedVersion(value) {
  try {
    const version = typeof value === 'string' ? JSON.parse(value)?.version : null;
    return Number.isInteger(version) ? version : null;
  } catch {
    return null;
  }
}

/**
 * The newest plan version among this plan's floors in a record tree (`{ values, repeatable }`),
 * when it is newer than this core reads, else null. Plans inside repeatable rows are found too.
 * @param {{ meta: object, record: object }} options
 * @returns {{ version: number, supportedVersion: number } | null}
 */
export function findNewerBuildingPlanVersion({ meta, record }) {
  const floors = meta?.repeatablesByNodeKey?.floors;
  const storage = floors?.fields?.find((entry) => entry.binding?.role === 'storage')?.dataName;
  if (!storage) return null;
  let newest = BUILDING_PLAN_VERSION;
  (function visit(row) {
    for (const [key, list] of Object.entries(row?.repeatable || {})) {
      if (!Array.isArray(list)) continue;
      if (key !== floors.preferredKey) list.forEach(visit);
      else
        for (const floor of list)
          newest = Math.max(newest, storedVersion(floor?.values?.[storage]) ?? newest);
    }
  })(record);
  return newest > BUILDING_PLAN_VERSION
    ? { version: newest, supportedVersion: BUILDING_PLAN_VERSION }
    : null;
}
