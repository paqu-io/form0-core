import assert from 'node:assert/strict';
import test from 'node:test';

import { buildingPlan3dCamera } from '../src/index.js';
import { hear, show } from './fixtures/building-plan-canvas-shown.js';

// 3D in the plan's view, for a frontend that has it there (a phone): where there is 3D, how its
// picture takes the plan's place and gives it back, what fingers do on it, and what waits meanwhile.

const [WIDTH, HEIGHT] = [390, 650];
const { projected } = buildingPlan3dCamera;

/** A phone's view, its frames run by hand: `frames(ms)`; `scene` keeps what it was asked to draw. */
function phone(viewOptions = {}, { still = false } = {}) {
  const { view, controller } = show({}, { onePanel: true, ...viewOptions });
  const waiting = new Map();
  let [last, now] = [0, 0];
  Object.assign(view, {
    nextFrame: (callback) => (waiting.set(++last, callback), last),
    cancelFrame: (frame) => waiting.delete(frame),
    lessMotion: () => still,
  });
  const frames = (ms) => {
    for (const end = now + ms; now < end; ) {
      now += 10;
      const due = [...waiting.values()];
      waiting.clear();
      due.forEach((callback) => callback(now));
    }
  };
  view.setSize(WIDTH, HEIGHT, 1);
  const newScene = () => {
    const scene = {
      views: [],
      drawn: [],
      setView: (data, base) => scene.views.push({ data, base }),
      draw: (camera, frame) => scene.drawn.push({ camera, frame }),
      cleared: [],
      clear: (rgb) => scene.cleared.push(rgb),
    };
    return scene;
  };
  const scene = newScene();
  const openRoom = () => view.open({ roomId: view.rooms[0].id });
  const openFloor = () => view.open({ floorId: controller.getActiveFloor().id });
  /** In 3D, its picture there and at rest. */
  const in3d = () => {
    view.setScene(scene);
    assert.equal(view.show3d(), true);
    frames(1000);
    return scene;
  };
  const finger = (x, y, pointerId = 1) => ({ pointerId, pointerType: 'touch', button: 0, x, y });
  return {
    ...{ view, controller, scene, newScene, openRoom, openFloor, in3d, frames, finger },
    waits: () => waiting.size,
  };
}

const told = (view, name) => {
  const { heard, stop } = hear(view, name);
  stop();
  return heard[0];
};
const about = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not about ${b}`);

test('a floor and a room have 3D, and the report says it; what is typed is given up', () => {
  const { view, openFloor, openRoom, in3d } = phone();
  openFloor();
  assert.deepEqual(told(view, 'view3d'), { available: true, shown: false, note: null });
  openRoom();
  view.runAction('wall');
  in3d();
  assert.equal(view.mode, 'select');
  assert.deepEqual(told(view, 'view3d'), { available: true, shown: true, note: null });
  view.setTool('draw-wall');
  assert.equal(view.mode, 'select');
  // Another room or floor opened starts as its plan.
  openFloor();
  assert.equal(told(view, 'view3d').shown, false);
  assert.equal(view.view3dDrawn(), false);
});

test('without a scene the plan stays, and 3D comes once there is one', () => {
  const { view, scene, openRoom, frames } = phone();
  openRoom();
  assert.equal(view.show3d(), true);
  frames(100);
  assert.equal(told(view, 'view3d').shown, true);
  assert.equal(view.view3dDrawn(), false);
  // A finger on the plan still there does nothing.
  assert.equal(view.pointerDown({ pointerId: 1, pointerType: 'touch', x: 9, y: 9 }), null);
  view.setScene(scene);
  assert.equal(scene.drawn.length, 1, 'its first picture is drawn under the plan');
  assert.equal(view.view3dDrawn(), false);
  frames(40);
  assert.equal(view.view3dDrawn(), true);
});

test('the plan tilts up from where it lies: the same place on the screen, seen from above', () => {
  const { view, scene, openRoom, in3d } = phone();
  openRoom();
  const room = view.rooms[0];
  const middle = view.worldToScreen({
    x: room.rect.x + room.rect.width / 2,
    y: room.rect.y + room.rect.height / 2,
  });
  in3d();
  const [first] = scene.drawn;
  assert.equal(first.camera.turn, 0);
  about(first.camera.tilt, 89.9);
  // On the tops of its walls.
  const { bounds } = scene.views[0].data;
  const at = [
    (room.rect.x + room.rect.width / 2) / view.gridSize,
    bounds.max[1],
    (room.rect.y + room.rect.height / 2) / view.gridSize,
  ];
  const seen = projected(first.camera, at, WIDTH, HEIGHT);
  about(seen.x, middle.x, 1);
  about(seen.y, middle.y, 1);
  const tilts = scene.drawn.map(({ camera }) => camera.tilt);
  assert.ok(tilts.every((tilt, index) => !index || tilt <= tilts[index - 1] + 1e-9));
  about(tilts.at(-1), 48);
  about(scene.drawn.at(-1).camera.turn, 28);
  assert.equal(scene.views.length, 1, 'its shapes are sent once');
});

test('the plan again: it lies flat first; pressed meanwhile, it turns back or is over', () => {
  const { view, scene, openRoom, in3d, frames, finger, waits } = phone();
  openRoom();
  const lies = { zoom: view.zoomLevel, ...view.panOffset };
  in3d();
  view.showPlan();
  assert.equal(told(view, 'view3d').shown, false);
  assert.equal(view.view3dDrawn(), true);
  frames(1000);
  about(scene.drawn.at(-1).camera.tilt, 89.9, 3);
  assert.equal(view.view3dDrawn(), false);
  assert.deepEqual({ zoom: view.zoomLevel, ...view.panOffset }, lies);
  in3d();
  view.showPlan();
  frames(200);
  view.show3d();
  frames(1000);
  assert.equal(view.view3dDrawn(), true);
  about(scene.drawn.at(-1).camera.tilt, 48);
  view.showPlan();
  frames(100);
  view.pointerDown(finger(200, 300));
  assert.equal(view.view3dDrawn(), false);
  view.pointerCancel();
  // Pressed before the first picture is there: it never comes.
  view.show3d();
  view.showPlan();
  frames(1000);
  assert.equal(view.view3dDrawn(), false);
  assert.equal(waits(), 0);
});

test('the plan over it is not opaque: what 3D left under it goes, once', () => {
  const { view, scene, openRoom, frames } = phone();
  openRoom();
  view.setScene(scene);
  assert.equal(scene.cleared.length, 1);
  view.render();
  view.show3d();
  frames(1000);
  assert.equal(scene.cleared.length, 1, 'not the picture it opens with');
  view.showPlan();
  frames(200);
  assert.equal(scene.cleared.length, 1, 'nor on its way back');
  frames(1000);
  assert.equal(scene.cleared.length, 2);
  view.render();
  assert.equal(scene.cleared.length, 2);
  view.setTheme({ ...view.planTheme, ground: '#101010' });
  assert.deepEqual(scene.cleared[2], [16, 16, 16]);
});

test('at once where the screen asks for less motion, and from Front', () => {
  const calm = phone({}, { still: true });
  calm.openRoom();
  calm.in3d();
  about(calm.scene.drawn[0].camera.tilt, 48);
  calm.view.showPlan();
  assert.equal(calm.view.view3dDrawn(), false);
  const { view, scene, openRoom, in3d } = phone();
  openRoom();
  view.showFront();
  in3d();
  about(scene.drawn[0].camera.tilt, 48);
  assert.equal(told(view, 'front').shown, false);
  view.showFront();
  assert.equal(told(view, 'view3d').shown, false);
  assert.equal(view.view3dDrawn(), false);
  assert.equal(told(view, 'front').shown, true);
});

test('one finger turns and tilts it, two move and zoom it, what is left of two only moves it', async () => {
  const { view, scene, openRoom, in3d, frames, finger } = phone();
  openRoom();
  in3d();
  const camera = () => scene.drawn.at(-1).camera;
  const before = camera();
  view.pointerDown(finger(200, 300));
  view.pointerMove(finger(265, 300));
  frames(20);
  about(camera().turn, before.turn - (65 / HEIGHT) * 180);
  view.pointerMove(finger(265, 330));
  frames(20);
  about(camera().tilt, before.tilt + (30 / HEIGHT) * 180);
  assert.deepEqual(camera().target, before.target);
  const turned = camera();
  view.pointerDown(finger(165, 330, 2));
  view.pointerMove(finger(65, 330, 2));
  frames(20);
  about(turned.distance / camera().distance, 2);
  assert.equal(camera().turn, turned.turn);
  assert.equal(told(view, 'zoom') > 1.9, true);
  const zoomed = camera();
  await view.pointerUp(finger(65, 330, 2));
  view.pointerMove(finger(300, 380));
  frames(20);
  assert.equal(camera().turn, zoomed.turn);
  assert.notDeepEqual(camera().target, zoomed.target);
  await view.pointerUp(finger(300, 380));
  frames(500);
  assert.equal(camera().turn, zoomed.turn, 'no turning on after two');
  view.fit();
  frames(1000);
  about(camera().tilt, 48);
  about(told(view, 'zoom'), 1);
});

test('a flick turns it on a little, a rest or less motion doesn’t; a finger stops it', async () => {
  const flick = async (setup, rest = 0) => {
    const { view, scene, openRoom, in3d, frames, finger } = setup;
    openRoom();
    in3d();
    const now = Date.now;
    let time = 1000;
    Date.now = () => time;
    try {
      view.pointerDown(finger(100, 300));
      for (let step = 1; step <= 5; step++) {
        time += 16;
        view.pointerMove(finger(100 + step * 16, 300));
      }
      time += rest;
      await view.pointerUp(finger(180, 300));
      frames(30);
      const left = scene.drawn.at(-1).camera.turn;
      frames(3000);
      return { on: left - scene.drawn.at(-1).camera.turn, setup };
    } finally {
      Date.now = now;
    }
  };
  const { on, setup } = await flick(phone());
  assert.ok(on > 30 && on < 80, `${on} degrees`);
  assert.equal(setup.waits(), 0, 'nothing is drawn once it is over');
  about((await flick(phone(), 200)).on, 0);
  about((await flick(phone({}, { still: true }))).on, 0);
});

test('nothing is drawn while nothing changes; an edit and other colours are', async () => {
  const { view, controller, scene, openRoom, in3d, frames, waits } = phone();
  openRoom();
  in3d();
  const { length } = scene.drawn;
  frames(500);
  assert.equal(scene.drawn.length, length);
  assert.equal(waits(), 0);
  controller.emitUpdate();
  assert.equal(scene.views.length, 1, 'told of no change');
  const [floor] = controller.semanticSnapshot.floors;
  const [face] = floor.rooms[0].faces;
  const { edgeId } = face.bindings[0];
  const move = { type: 'resize_face', floorId: floor.id, faceId: face.id, edgeId, distance: 0.1 };
  assert.ok(await controller.apply(move));
  assert.equal(scene.views.length, 2);
  view.setTheme({ ...view.planTheme, accent: '#ff0000' });
  assert.equal(scene.views.length, 3);
  assert.deepEqual(scene.views[2].base.accent, [255, 0, 0]);
  view.setLayers({ floorBelow: false });
  assert.equal(scene.views.length, 3, 'a room stands on its own');
});

test('a sheet over it: it glides to the part left, and is fitted there', () => {
  const { view, scene, openRoom, in3d, frames } = phone();
  openRoom();
  view.set3dMargin({ top: 60, bottom: 50 });
  in3d();
  const whole = scene.drawn.at(-1);
  about(whole.frame.top, 60 / HEIGHT);
  about(whole.frame.share, (HEIGHT - 110) / HEIGHT);
  view.set3dMargin({});
  view.cover(400);
  frames(100);
  const { share } = scene.drawn.at(-1).frame;
  assert.ok(share < whole.frame.share && share > (HEIGHT - 400) / HEIGHT);
  frames(1000);
  const strip = scene.drawn.at(-1);
  about(strip.frame.share, (HEIGHT - 400) / HEIGHT);
  // Everything is in what is left.
  const { bounds } = scene.views[0].data;
  for (const corner of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const at = [0, 1, 2].map((axis) => ((corner >> axis) & 1 ? bounds.max : bounds.min)[axis]);
    const { x, y } = projected(strip.camera, at, WIDTH, HEIGHT - 400);
    assert.ok(x > 0 && x < WIDTH && y > 0 && y < HEIGHT - 400, `${x}, ${y}`);
  }
});

test('its canvas gone and made anew: it goes on from where it was, without tilting up again', () => {
  const { view, newScene, openRoom, in3d, frames, finger } = phone();
  openRoom();
  in3d();
  view.pointerDown(finger(200, 300));
  view.pointerMove(finger(240, 300));
  view.pointerCancel();
  frames(20);
  const { turn } = view.in3d.last.camera;
  view.setScene(null);
  assert.equal(view.view3dDrawn(), true, 'the ground, not the plan');
  const another = newScene();
  view.setScene(another);
  assert.equal(another.views.length, 1);
  assert.equal(another.drawn[0].camera.turn, turn);
});

test('the panel in 3D: the room, what fingers do, its tools waiting, the selection kept for Plan', () => {
  const { view, openRoom, in3d, frames } = phone();
  openRoom();
  const wall = view.walls.find((entry) => entry.roomId === view.rooms[0].id);
  view.select({ collection: 'walls', id: wall.id });
  in3d();
  const panel = told(view, 'panel');
  assert.equal(panel.title, view.rooms[0].displayLabel);
  assert.equal(panel.hint, 'drag to turn, pinch to zoom');
  assert.equal(panel.closes, false);
  assert.equal(view.stepBack(), false);
  assert.deepEqual(
    panel.actions.filter(({ disabled }) => !disabled).map(({ id }) => id),
    ['details']
  );
  view.showPlan();
  frames(1000);
  assert.equal(told(view, 'panel').title, wall.displayLabel);
  // A row shown from a list of issues: on the plan, at once.
  in3d();
  assert.equal(view.selectRow(wall.path, { look: true }), true);
  assert.equal(view.view3dDrawn(), false);
  // In its own entry, that element.
  view.setFocus({ collection: 'walls', id: wall.id });
  in3d();
  assert.equal(told(view, 'panel').title, wall.displayLabel);
});

test('a plan question takes the plan, and 3D is back after it', () => {
  const { view, openRoom, in3d } = phone();
  openRoom();
  in3d();
  view.openQuestion();
  assert.equal(told(view, 'view3d').shown, false);
  assert.equal(view.view3dDrawn(), false);
  view.closeQuestion();
  assert.equal(told(view, 'view3d').shown, true);
  assert.equal(view.view3dDrawn(), true);
});

test('it says while it is on its way or in a finger’s hold', () => {
  const { view, scene, openRoom, frames, finger } = phone();
  openRoom();
  frames(1000);
  assert.equal(view.isMoving(), false);
  view.setScene(scene);
  view.show3d();
  assert.equal(view.isMoving(), true);
  frames(1000);
  assert.equal(view.isMoving(), false);
  view.pointerDown(finger(100, 300));
  assert.equal(view.isMoving(), true);
  view.pointerUp(finger(100, 300));
  frames(1000);
  assert.equal(view.isMoving(), false);
});
