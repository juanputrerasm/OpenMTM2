/*
  Community Patch 3's sun highlight on a track's shiny faces (render/track-scene.js `modelMaterial`), by the weather. As
  OpenMetalCrush has it (world.wgsl, `gloss_sun.w`), the weathers that hide the sun, where paint has no glint
  (game/lighting.js `sunGlint`), show no highlight from it either: Cloudy, Foggy, Dense Fog, Rain, Snow and Pitch Black.
*/
import * as THREE from "three";
import { sunGlint } from "../game/lighting.js";
import { addShaderHook } from "./shader-hooks.js";

/** The hook's key: render/part-merge.js joins parts whose only hook is this one. */
export const SUN_SHINE_KEY = "cp3-sun-shine";

/** 1 while the sun's highlight shows, 0 while the weather hides it; one for every material. */
const SHINE = { value: 1 };

/** Show or hide the sun's highlight for `weather` (0 Clear ... 8 Pitch Black). */
export function setSunShine(weather) {
  SHINE.value = sunGlint(weather).strength > 0 ? 1 : 0;
}

/** The share of the sun's highlight that shows now. */
export const sunShineNow = () => SHINE.value;

/**
 * Scale a Phong material's highlight from the sun by the weather. three.js lights the point and spot lights (the
 * headlights' pools, the sparks) before the directional ones, so the highlight's strength is scaled where each
 * directional light, the sun or one of its shadow cascades, is read, and the lamps keep theirs. Returns `material`.
 */
export function sunShine(material) {
  material.userData.sunShine = true;
  return addShaderHook(material, SUN_SHINE_KEY, 40, (shader) => {
    shader.uniforms.uSunShine = SHINE;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSunShine;")
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin
        .replaceAll("getDirectionalLightInfo(", "material.specularStrength *= uSunShine;\n\t\tgetDirectionalLightInfo("));
  });
}
