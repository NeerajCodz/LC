import {
  Color,
  MeshPhysicalMaterial,
  DoubleSide,
  FrontSide,
  Vector3,
} from "three";
import type { PetalPalette } from "../flowers/palettes";
import type { FlowerType } from "../flowers/types";
import { prepareTissueFallback } from "../gpu/tissue-atlas";
import { getTissueUniforms } from "./tissue-textures";
import {
  SPECIMEN_SURFACE_RELIEF,
  SPECIMEN_SURFACE_RELIEF_SHADER,
} from "./specimenSurfaceDetail";

/** Veins and papillae are evaluated in petal UV space; no image assets are used. */
export function createPetalMaterial(
  color: string,
  roughness: number,
  sheen: number,
  spots = 0,
  palette?: PetalPalette,
  layerDepth = 0,
  surface?: { type: FlowerType; reliefScale?: number },
) {
  const body = new Color(palette?.body ?? color);
  const root = palette
    ? new Color(palette.root)
    : body.clone().multiplyScalar(0.48);
  const tip = palette
    ? new Color(palette.tip)
    : body.clone().lerp(new Color("#fff0e3"), 0.14);
  const vein = palette
    ? new Color(palette.vein)
    : body.clone().multiplyScalar(0.7);
  const relief = new Vector3();
  if (surface) {
    const [veinHeight, grainHeight, repeats] =
      SPECIMEN_SURFACE_RELIEF[surface.type];
    const scale = surface.reliefScale ?? 1;
    relief.set(veinHeight * scale, grainHeight * scale, repeats);
  }
  const material = new MeshPhysicalMaterial({
    color: "#ffffff",
    roughness,
    metalness: 0,
    sheen: sheen * 0.45,
    sheenColor: body.clone().lerp(new Color("#fff1df"), 0.08),
    sheenRoughness: 0.75,
    side: DoubleSide,
    shadowSide: FrontSide,
    vertexColors: true,
    clearcoat: 0.015,
    clearcoatRoughness: 0.65,
  });
  // Preserve Three's STANDARD/PHYSICAL defines. Static specialization avoids
  // compiling the expensive field into sampled-atlas programs; allocation
  // failure retains the complete procedural field.
  if (prepareTissueFallback())
    material.defines = { ...material.defines, LC_TISSUE_ATLAS: 1 };
  material.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, getTissueUniforms(renderer));
    shader.uniforms.uSpots = { value: spots };
    shader.uniforms.uPigmentRoot = { value: root };
    shader.uniforms.uPigmentBody = { value: body };
    shader.uniforms.uPigmentTip = { value: tip };
    shader.uniforms.uPigmentVein = { value: vein };
    shader.uniforms.uRootFalloff = { value: palette?.rootFalloff ?? 0.5 };
    shader.uniforms.uTipStart = { value: palette?.tipStart ?? 0.7 };
    shader.uniforms.uVeinStrength = { value: palette?.veinStrength ?? 0.07 };
    shader.uniforms.uVeinRelief = { value: 0.00019 };
    shader.uniforms.uSpecimenRelief = { value: relief };
    shader.uniforms.uLayerDepth = { value: layerDepth };
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      "#include <common>\nvarying vec2 vPetalUv;",
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvPetalUv = uv;",
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
      varying vec2 vPetalUv; uniform float uSpots;
      uniform sampler2D uTissueAtlas; uniform bool uTissueReady;
      uniform vec3 uPigmentRoot, uPigmentBody, uPigmentTip, uPigmentVein;
      uniform vec3 uSpecimenRelief;
      uniform float uRootFalloff, uTipStart, uVeinStrength, uVeinRelief, uLayerDepth;
      float hash21(vec2 p) {
        uvec2 cell = uvec2(p);
        uint h = cell.x * 374761393u + cell.y * 668265263u + 93u;
        h = (h ^ (h >> 13u)) * 1274126177u;
        h = h ^ (h >> 16u);
        return float(h & 0x00ffffffu) / 16777215.0;
      }
      float tissueNoise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
      }`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      float v = vPetalUv.y;
      float u = abs(vPetalUv.x-.5)*2.0;
      #ifdef LC_TISSUE_ATLAS
        vec3 tissue = texture2D(uTissueAtlas, vPetalUv).rgb;
      #else
        vec3 tissue = vec3(tissueNoise(vPetalUv*8.), tissueNoise(vPetalUv*vec2(11.,18.)), tissueNoise(vPetalUv*340.));
      #endif
      float veinPhase=(vPetalUv.x-.5)*mix(125.0,77.0,smoothstep(.06,.86,v))
        +sin(v*7.0)*1.8+tissue.r*.65;
      float veinVisibility=1.-smoothstep(.2,1.2,fwidth(veinPhase));
      float veinRidge=abs(sin(veinPhase));
      float veins=pow(veinRidge,14.0)*veinVisibility;
      float veinSpan=smoothstep(.02,.22,v)*(1.-smoothstep(.78,1.,v));
      float edgePigment = smoothstep(uTipStart,1.0,v) * (.8 + .2*u*u);
      vec3 pigment = mix(uPigmentRoot,uPigmentBody,smoothstep(0.0,uRootFalloff,v));
      pigment = mix(pigment,uPigmentTip,edgePigment);
      pigment = mix(pigment,uPigmentVein,veins*uVeinStrength*veinSpan);
      float mottling = tissue.g-.5;
      pigment *= (1.0 + mottling*.10) * (1.0-uLayerDepth*.15);
      diffuseColor.rgb *= pigment;
      vec2 cell = vPetalUv * vec2(17., 22.);
      vec2 id = floor(cell);
      float speckle = 1.0-smoothstep(.07,.15,length(fract(cell)-vec2(hash21(id),hash21(id+7.))));
      diffuseColor.rgb *= 1.0 - speckle * uSpots * .75 * (1.0-smoothstep(.5,.85,v));`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      float cellVisibility=1.-smoothstep(.003,.012,length(fwidth(vPetalUv)));
      roughnessFactor = clamp(roughnessFactor + (tissue.b - .5) * .12 * cellVisibility - veins * veinSpan * .026, .3, .95);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      float fineVeinHeight=veinRidge*veinRidge*veinRidge * uVeinRelief * veinSpan * veinVisibility;
      float microHeight=fineVeinHeight+(tissue.b-.5)*.000021*cellVisibility;
      ${SPECIMEN_SURFACE_RELIEF_SHADER}
      vec3 dpdx=dFdx(-vViewPosition), dpdy=dFdy(-vViewPosition);
      vec3 r1=cross(dpdy,normal), r2=cross(normal,dpdx);
      float determinant=dot(dpdx,r1);
      vec3 reliefGradient=dFdx(microHeight)*r1+dFdy(microHeight)*r2;
      normal=normalize(normal-sign(determinant)*reliefGradient/max(abs(determinant),1e-12));`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_physical_pars_fragment>",
      `#include <lights_physical_pars_fragment>
      void RE_Direct_Botanical(const in IncidentLight light, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gc, const in PhysicalMaterial pm, inout ReflectedLight reflected) {
        RE_Direct_Physical(light,gp,gn,gv,gc,pm,reflected);
        float scatter=pow(clamp(dot(-gn,light.direction)+.22,0.0,1.0),2.0);
        reflected.directDiffuse+=light.color*pm.diffuseColor*scatter*.11;
      }
      #undef RE_Direct
      #define RE_Direct RE_Direct_Botanical`,
    );
  };
  material.customProgramCacheKey = () => "botanical-pigment-v7-vgpu";
  return material;
}
