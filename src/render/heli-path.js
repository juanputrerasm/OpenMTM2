/*
  The race console's `helipath` preview (OpenMetalCrush's debug overlay, race_hud.rs `heli_path`): a cyan line along the
  helicopter's route, or straight from the truck to the drop, and a ring over its last point, drawn through the scenery
  so a drop under a bridge stays in sight. Only the race's own camera sees it (`HELI_PATH_LAYER`), not the mirrors.
*/
import * as THREE from "three";
import { feetPerPixel } from "../game/heli-preview.js";

/** The layer the preview is drawn on: the race camera enables it. */
export const HELI_PATH_LAYER = 5;
const CYAN = 0x00f5ff;
/** The ring's radius and its strokes, pixels at 720 lines (more on a taller picture), as OpenMetalCrush draws them. */
const RING_PX = 8, OUTLINE_PX = 5, STROKE_PX = 2.5;
/** Nearer than this to the camera the ring is not drawn, feet. */
const NEAR_FT = 0.5;

/** The preview in `scene`, hidden until `update` gives it points. */
export function createHeliPath(scene) {
  let capacity = 0;
  const geometry = new THREE.BufferGeometry();
  const lineMaterial = new THREE.LineBasicMaterial({ color: CYAN, depthTest: false, depthWrite: false, fog: false, transparent: true, toneMapped: false });
  const line = new THREE.Line(geometry, lineMaterial);
  line.frustumCulled = false;
  const ringMaterial = (color, opacity) => new THREE.MeshBasicMaterial({ color, opacity, depthTest: false, depthWrite: false, fog: false, transparent: true, toneMapped: false, side: THREE.DoubleSide });
  // In pixels: the black outline under the cyan ring.
  const outline = new THREE.Mesh(new THREE.RingGeometry(RING_PX - OUTLINE_PX / 2, RING_PX + OUTLINE_PX / 2, 40), ringMaterial(0x000000, 0.9));
  const ring = new THREE.Mesh(new THREE.RingGeometry(RING_PX - STROKE_PX / 2, RING_PX + STROKE_PX / 2, 40), ringMaterial(CYAN, 1));
  const marker = new THREE.Group();
  marker.add(outline, ring);
  const group = new THREE.Group();
  group.name = "heliPath";
  group.add(line, marker);
  line.renderOrder = 998;
  outline.renderOrder = 998;
  ring.renderOrder = 999;
  for (const object of [group, line, marker, outline, ring]) object.layers.set(HELI_PATH_LAYER);
  group.visible = false;
  scene.add(group);
  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), turn = new THREE.Quaternion();
  return {
    object: group,
    /** `points`: game feet, the truck or pickup first and the drop last; null hides the preview. */
    update(points, camera, viewHeight) {
      group.visible = !!points && points.length >= 2;
      if (!group.visible) return;
      if (points.length > capacity) {
        capacity = Math.max(points.length, 16);
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
      }
      const position = geometry.getAttribute("position");
      // Game feet to the scene: z is mirrored.
      points.forEach((p, i) => position.setXYZ(i, p[0], p[1], -p[2]));
      position.needsUpdate = true;
      geometry.setDrawRange(0, points.length);
      const last = points[points.length - 1];
      marker.position.set(last[0], last[1], -last[2]);
      const depth = camera.getWorldPosition(eye).subVectors(marker.position, eye).dot(camera.getWorldDirection(forward));
      marker.visible = depth >= NEAR_FT;
      if (!marker.visible) return;
      // Facing the camera, a fixed size on the screen.
      marker.quaternion.copy(camera.getWorldQuaternion(turn));
      const k = Math.max(1, viewHeight / 720);
      marker.scale.setScalar(k * feetPerPixel(depth, camera.projectionMatrix.elements[5], viewHeight));
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      lineMaterial.dispose();
      for (const mesh of [outline, ring]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}
