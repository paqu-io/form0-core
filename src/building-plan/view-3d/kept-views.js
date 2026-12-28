/**
 * The 3D views a canvas has asked for, each worked out once for as long as the plan has its floors
 * as they are: an edit makes another floor of the one it changes and leaves the others their own, so
 * a value typed on one floor of five costs that floor. For a plan that is never changed in place.
 */
export function keptViews3d() {
  const ofFloors = new WeakMap();
  let building = null;
  return {
    /** What `make` gives for a floor under this `name`. */
    ofFloor(floor, name, make) {
      if (!ofFloors.has(floor)) ofFloors.set(floor, new Map());
      const kept = ofFloors.get(floor);
      if (!kept.has(name)) kept.set(name, make());
      return kept.get(name);
    },
    /** The last view of several floors, the same one while they all are. */
    ofBuilding(floors, name, make) {
      const same =
        building?.name === name &&
        building.floors.length === floors.length &&
        building.floors.every((floor, index) => floor === floors[index]);
      if (!same) building = { name, floors: [...floors], view: make() };
      return building.view;
    },
  };
}
