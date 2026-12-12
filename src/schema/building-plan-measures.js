/**
 * What each BuildingPlan system dimension measures. Values are always stored in metres (an area
 * in square metres); the presentation shows a length in m or ft, a thickness in mm or in and an
 * area in m² or ft², by the form's `measurement_system`, and puts that unit in the field's label.
 * Every numeric system field a person reads or types is listed here or in
 * BUILDING_PLAN_UNITLESS_FIELDS (tests/building-plan-measures.test.js checks it).
 */
export const BUILDING_PLAN_MEASURES = Object.freeze({
  floor_elevation: 'length',
  floor_structural_clear_height: 'length',
  floor_interior_wall_thickness: 'thickness',
  floor_interior_plaster_thickness: 'thickness',
  floor_exterior_wall_thickness: 'thickness',
  floor_exterior_plaster_thickness: 'thickness',
  room_elevation: 'length',
  room_structural_clear_height: 'length',
  // Measures core writes (step 6, 2, unit 6): a room's area in m² or ft², its lengths in m or ft.
  room_area: 'area',
  room_perimeter: 'length',
  wall_face_length: 'length',
  wall_length: 'length',
  wall_height: 'length',
  wall_thickness: 'thickness',
  wall_plaster_thickness: 'thickness',
  wall_plaster_thickness_outside: 'thickness',
  door_width: 'length',
  door_height: 'length',
  door_offset: 'length',
  window_width: 'length',
  window_height: 'length',
  window_sill_height: 'length',
  window_offset: 'length',
  // A column's and a beam's cross-section in mm or in, like a wall's thickness (2026-11-20).
  column_width: 'thickness',
  column_depth: 'thickness',
  column_height: 'length',
  beam_width: 'thickness',
  beam_depth: 'thickness',
  beam_length: 'length',
  beam_underside: 'length',
  // Wall beams (2026-11-24): along the wall and their height in m, the cross-section in mm.
  wall_beam_offset: 'length',
  wall_beam_length: 'length',
  wall_beam_underside: 'length',
  wall_beam_width: 'thickness',
  wall_beam_depth: 'thickness',
  // Ring beam and bands (2026-11-24): undersides in m, depths in mm, as wall beams.
  floor_ring_beam_depth: 'thickness',
  floor_lintel_band_underside: 'length',
  floor_lintel_band_depth: 'thickness',
  floor_sill_band_underside: 'length',
  floor_sill_band_depth: 'thickness',
});

/** Numeric system fields that are counts, not dimensions. */
export const BUILDING_PLAN_UNITLESS_FIELDS = Object.freeze([
  'floor_upper_number',
  'floor_basement_number',
]);
