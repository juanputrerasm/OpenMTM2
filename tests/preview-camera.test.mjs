import test from "node:test";
import assert from "node:assert/strict";
import {
  DRAG_RATE, ORBIT_RADIUS_FT, ORBIT_RATE, STAND, TURN_AIM_FT, TURN_EYE_FT, TURN_FOV, WALL_CLEAR_FT, ZOOM_NEAREST_FT,
  createPreviewCamera, farthest, orbitRate, turnCamera, wheelLines, widestFov, zoomed,
} from "../src/game/preview-camera.js";

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test("the Driver Check-in camera circles from 14 ft up, looking at the truck 2.5 ft up, 20 ft out, 60 degrees", () => {
  assert.equal(TURN_EYE_FT, 14);
  assert.equal(TURN_AIM_FT, 2.5);
  const { eye, at, fov } = turnCamera(0);
  assert.deepEqual(at, [STAND[0], 2.5, STAND[2]]);
  assert.equal(eye[1], 14);
  assert.ok(near(Math.hypot(eye[0] - STAND[0], eye[2] - STAND[2]), ORBIT_RADIUS_FT));
  assert.equal(fov, TURN_FOV);
});

test("zooming out widens the circle to the walls, then the lens up to the widest Field of view", () => {
  const widest = widestFov();
  assert.ok(Math.abs(widest - 104.82) < 0.01, String(widest));
  const room = [[-22.2, 0, -21.2], [25.8, 24, 26.8]];
  const far = farthest(room);
  assert.ok(near(far, 23.8 - WALL_CLEAR_FT), String(far));
  assert.equal(farthest(null), ORBIT_RADIUS_FT * 2);
  let z = { radius: ORBIT_RADIUS_FT, fov: TURN_FOV };
  z = zoomed(z, 0.5, far, widest);
  assert.ok(z.radius > ORBIT_RADIUS_FT && z.fov === TURN_FOV);
  z = zoomed(z, 3, far, widest);
  assert.equal(z.radius, far);
  assert.ok(z.fov > TURN_FOV);
  z = zoomed(z, 100, far, widest);
  assert.deepEqual(z, { radius: far, fov: widest });
  // Back in: the lens narrows first, then the circle, down to the nearest.
  z = zoomed(z, -1, far, widest);
  assert.equal(z.radius, far);
  assert.ok(z.fov < widest);
  z = zoomed(z, -100, far, widest);
  assert.deepEqual(z, { radius: ZOOM_NEAREST_FT, fov: TURN_FOV });
});

test("the circling stops while held and comes back 3 s after letting go, up to speed over 1.5 s", () => {
  assert.equal(orbitRate(null), ORBIT_RATE);
  assert.equal(orbitRate(0), 0);
  assert.equal(orbitRate(3), 0);
  assert.ok(near(orbitRate(3.75), ORBIT_RATE / 2));
  assert.equal(orbitRate(4.5), ORBIT_RATE);
  assert.equal(orbitRate(10), ORBIT_RATE);
});

test("a drag turns the camera round the truck; the zoom stays while the preview does", () => {
  const cam = createPreviewCamera({ angle: 1 });
  cam.step(1);
  assert.ok(near(cam.angle, 1 + ORBIT_RATE));
  cam.drag(100);
  assert.ok(near(cam.angle, 1 + ORBIT_RATE), "no turn without a press");
  cam.press();
  cam.drag(100);
  assert.ok(near(cam.angle, 1 + ORBIT_RATE - 100 * DRAG_RATE));
  const held = cam.angle;
  cam.step(1);
  assert.equal(cam.angle, held, "no circling while held");
  cam.release();
  cam.step(2);
  assert.equal(cam.angle, held, "still for 3 s after letting go");
  cam.step(1.75);
  assert.ok(cam.angle > held);
  cam.wheel(2);
  const zoom = cam.zoom;
  assert.ok(zoom.radius > ORBIT_RADIUS_FT);
  cam.setRoom([[-22.2, 0, -21.2], [25.8, 24, 26.8]]);
  assert.deepEqual(cam.zoom, zoom);
});

test("wheel lines: a line each, a pixel scroll as OpenMetalCrush reads it (40 to a line)", () => {
  assert.equal(wheelLines(1, 1), 1);
  assert.equal(wheelLines(-120, 0), -3);
  assert.equal(wheelLines(1, 2), 3);
  assert.equal(wheelLines(NaN, 0), 0);
});
