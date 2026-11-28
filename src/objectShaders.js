import { V, hexRgb, stellarLighting, stellarIrradiance } from "./math.js";
import { craters, smooth, rockRelief, rockWidth } from "./asteroid.js";

// Materijali nebeskih tela za WebGL i 2D prikaz.
export const PLANET_MATERIALS = [
  { id: "storm", name: "Olujni div", colors: ["#402637", "#b56b48", "#f5d6a8"] },
  { id: "amber", name: "Ćilibarne trake", colors: ["#504038", "#b59562", "#f8e4b0"] },
  { id: "deep", name: "Plavi div", colors: ["#162558", "#3265c5", "#a8e4f7"] },
  { id: "ice", name: "Ledene pukotine", colors: ["#102e47", "#509fb4", "#ecffff"] },
  { id: "iron", name: "Gvozdena pustinja", colors: ["#38202b", "#a94732", "#e6a374"] },
  { id: "dunes", name: "Zlatne dine", colors: ["#553b38", "#bd8647", "#f7db9e"] },
  { id: "volcanic", name: "Vulkanska kora", colors: ["#191a29", "#565060", "#ff8d38"] },
  { id: "ocean", name: "Okeanski svet", colors: ["#102c55", "#2a8791", "#d4e9dc"] },
];

export function planetMaterialIndex(id) {
  return PLANET_MATERIALS.findIndex((material) => material.id === id);
}

export function bodySurfaceSeed(id = "") {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296 * 2 * Math.PI;
}

const planetPalettes = PLANET_MATERIALS.map(({ colors }) => colors.map(hexRgb));
const planetRoughness = [.52, .60, .41, .33, .76, .68, .79, .30];
const planetPaletteGLSL = `const vec3 planetColors[${planetPalettes.length * 3}] = vec3[](
  ${planetPalettes.flatMap(palette => palette.map(rgb => `vec3(${rgb.map(value => value.toFixed(6)).join(", ")})`)).join(",\n  ")}
);
const float planetRoughness[${planetRoughness.length}] = float[](${planetRoughness.join(", ")});`;

export const asteroidSurfaceGLSL = `
const vec4 rockCraters[${craters.length}] = vec4[](
  ${craters.map(crater => `vec4(${crater.map(value => value.toFixed(6)).join(", ")})`).join(",\n  ")}
);
vec3 rockCoordinates(vec3 p, float seed) {
  float c = cos(seed), s = sin(seed);
  return vec3(c*p.x - s*p.y, s*p.x + c*p.y, p.z);
}
float craterRelief(vec3 p) {
  float relief = 0.;
  for (int i = 0; i < ${craters.length}; i++) {
    vec4 crater = rockCraters[i];
    float d = length(p - crater.xyz) / crater.w;
    float bowl = 1. - smoothstep(.34, .98, d);
    float rim = smoothstep(.72, .96, d) * (1. - smoothstep(.96, 1.18, d));
    relief += crater.w * (.34*rim - bowl);
  }
  return relief;
}
float rockRadius(vec3 p) {
  return 1. + .14*p.x*p.x - .13*p.z*p.z
    + .05*sin(p.x*6. + p.y*3.)*sin(p.z*5. - p.y*4.) + .13*craterRelief(p);
}
`;

export const sphereVS = `#version 300 es
precision highp float;
in vec3 aPosition;in vec3 aNormal;
uniform mat4 uVP;uniform vec3 uCenter;uniform float uRadius;uniform highp int uKind;uniform float uSurfaceSeed;
out vec3 vNormal;out vec3 vPos;
${asteroidSurfaceGLSL}
void main(){
 float shape = uKind == 4 ? rockRadius(rockCoordinates(aNormal, uSurfaceSeed)) : 1.;
 vec3 p = uCenter + aPosition * uRadius * shape;
 vNormal = aNormal;
 vPos = p;
 gl_Position = uVP * vec4(p, 1.);
}`;
export const sphereFS = `#version 300 es
precision highp float;
in vec3 vNormal;in vec3 vPos;
uniform vec3 uColor;uniform vec3 uCamera;uniform float uSpecular;uniform highp int uKind;uniform bool uSelected;
uniform bool uStellarLighting;
uniform float uSurfaceSeed;
uniform int uPlanetMaterial;
uniform int uLightCount; uniform int uBlockerCount;
uniform vec4 uLights[8]; uniform vec4 uLightPower[8]; uniform vec4 uBlockers[32];
out vec4 outColor;
${asteroidSurfaceGLSL}
vec3 stellarLight(vec3 surface,vec3 normal,vec3 view,float strength,float shininess){
 vec3 result=vec3(0.);
 for(int i=0;i<8;i++){
  if(i>=uLightCount)break;
  vec3 delta=uLights[i].xyz-surface;float distance=length(delta);
  if(distance<=.000001)continue;
  vec3 dir=delta/distance;float cosine=max(dot(normal,dir),0.);if(cosine<=0.)continue;
  bool blocked=false;
  for(int j=0;j<32;j++){
   if(j>=uBlockerCount)break;
   if(length(uBlockers[j].xyz-uLights[i].xyz)<.00001)continue;
   vec3 offset=surface+surface*.0001-uBlockers[j].xyz;
   float along=dot(offset,dir),disc=along*along-dot(offset,offset)+uBlockers[j].w*uBlockers[j].w;
   if(disc<0.)continue;
   float nearHit=-along-sqrt(disc),farHit=-along+sqrt(disc);
   if(farHit>.0001 && nearHit<distance-uLights[i].w){blocked=true;break;}
  }
  if(!blocked){float r=uLights[i].w;vec3 halfVector=dir+view;float spec=pow(max(dot(normal,halfVector/max(length(halfVector),.00001)),0.),shininess)*strength*.83;result+=uLightPower[i].rgb*uLightPower[i].w*25.*r*r/max(distance*distance,r*r)*(cosine+spec);}
 }
 return result;
}
float hash3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float solarNoise(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
${planetPaletteGLSL}
vec3 planetAlbedo(vec3 p, int material, float seed, vec3 tint, out float roughness, out float emission) {
  p = rockCoordinates(p, seed);
  float low = solarNoise(p * 4. + vec3(3., 1., 7.));
  float mid = solarNoise(p * 12. + low * 2.);
  float detail = 1. - smoothstep(.018, .09, length(fwidth(p)));
  float fine = mix(.5, solarNoise(p * 39. + mid * 3.), detail);
  float value;
  float lava = 0.;
  emission = 0.;
  if (material == 0) {
    float vortex = exp(-10. * length(p - normalize(vec3(.84, .50, -.22))));
    value = .50 + .31 * sin(p.z * 34. + mid * 2.5 + vortex * 25.) + .24 * (low - .5);
  } else if (material == 1) {
    value = .55 + .23 * sin(p.z * 53. + low * .6) + .13 * sin(p.z * 89.) + .15 * (mid - .5);
  } else if (material == 2) {
    value = .23 + .34 * low + .42 * smoothstep(.53, .78, mid + .13 * sin(p.z * 17.));
  } else if (material == 3) {
    float ridge = abs(sin(mid * 16. + low * 11.));
    value = .32 + .48 * low + .22 * fine - .28 * (1. - smoothstep(.05, .29, ridge));
  } else if (material == 4) {
    value = .15 + .54 * smoothstep(.24, .76, low) + .28 * mid;
  } else if (material == 5) {
    value = .33 + .30 * low + .22 * sin(22. * (p.x + .35 * p.z) + mid * 4. + low * 7.);
  } else if (material == 6) {
    float distanceToVein = abs(mid - .51);
    float flow = smoothstep(.35, .62, low);
    lava = (1. - smoothstep(.008, .052, distanceToVein)) * flow;
    float warmEdges = (1. - smoothstep(.015, .10, distanceToVein)) * flow;
    emission = 1.18 * lava * lava + .30 * warmEdges;
    value = .19 + .25 * low + .65 * lava;
  } else {
    value = .12 + .54 * smoothstep(.39, .59, low + .10 * mid)
      + .31 * smoothstep(.58, .80, mid + .12 * sin(p.z * 13.));
  }
  value = clamp(value + .12 * (fine - .5), 0., 1.);
  roughness = planetRoughness[material] + .26 * (mid - .5) + .34 * (fine - .5);
  if (material == 6) roughness -= .48 * lava;
  if (material == 7) roughness += .29 * smoothstep(.38, .75, value);
  roughness = clamp(roughness, .12, .96);
  int index = material * 3;
  vec3 shaded = mix(planetColors[index], planetColors[index + 1], smoothstep(.06, .60, value));
  shaded = mix(shaded, planetColors[index + 2], smoothstep(.49, .98, value));
  return shaded * mix(vec3(1.), tint, .24);
}
void main(){
 vec3 N=normalize(vNormal),L=normalize(vec3(-.43,.36,.83)),V=normalize(uCamera-vPos),H=normalize(L+V);
 float roughness = 0., emission = 0., shininess = 48., strength = uSpecular;
 vec3 base = uColor;
 if(uKind==0 && uPlanetMaterial>=0){
  base = planetAlbedo(N, uPlanetMaterial, uSurfaceSeed, uColor, roughness, emission);
  shininess = mix(130., 7., roughness);
  strength *= mix(1.35, .15, roughness);
 }
 float diff=max(dot(N,L),0.),spec=pow(max(dot(N,H),0.),shininess)*strength;
 vec3 col=base*(.22+.78*diff)+vec3(spec*.83);
 if(uKind==0 && uStellarLighting)col+=base*stellarLight(N,N,V,strength,shininess);
 col += emission * vec3(1., .29, .035);
 if(uKind==4){
  vec3 rock = rockCoordinates(N, uSurfaceSeed);
  float craters = craterRelief(rock);
  float large = solarNoise(rock * 7. + vec3(2., 10., 9.));
  float grit = solarNoise(rock * 65. + large * 3.);
  float grains = solarNoise(rock * 155.);
  float detail = 1. - smoothstep(.012, .065, length(fwidth(N)));
  float height = .10 * craters + detail * (.007 * grit + .002 * grains);
  vec3 dx = dFdx(N), dy = dFdy(N);
  vec3 tangentX = cross(dy, N), tangentY = cross(N, dx);
  float determinant = dot(dx, tangentX);
  vec3 gradient = (dFdx(height) * tangentX + dFdy(height) * tangentY)
    * sign(determinant) / max(abs(determinant), 1e-8);
  vec3 bumpNormal = normalize(N - gradient);
  float terrain = clamp(.15 + .80 * large + detail * (.32 * (grit - .5) + .15 * (grains - .5)) + craters, 0., 1.);
  vec3 albedo = uColor * mix(.53, 1.18, terrain);
  col = albedo * (.26 + .74 * max(dot(bumpNormal, L), 0.));
  if(uStellarLighting) col += albedo * stellarLight(N, bumpNormal, V, uSpecular, 48.);
 }
 if(uKind==1){
 float mu=max(dot(N,V),0.);
 float detail=1.-smoothstep(.02,.09,length(fwidth(N)));
 float broad=solarNoise(N*7.),flow=solarNoise(N*17.);
 vec3 warped=N*55.+vec3((broad-.5)*3.)+vec3(-flow,0.,flow);
 float grain=mix(.5,.65*solarNoise(warped)+.35*solarNoise(warped*2.03),detail);
 float heat=clamp(.12+.4*broad+.35*grain+.25*flow+.23*pow(1.-mu,3.),0.,1.);
 float hot=clamp((heat-.72)/.25,0.,1.);
 vec3 temperature=mix(vec3(1.,.16+.73*heat,.008+.22*heat),vec3(1.,1.,.72),hot);
 float spots=1.-.38*clamp((broad-.72)/.2,0.,1.);
 col=temperature*(.72+.5*heat)*spots*uColor/vec3(1.,.82,.49);
 }
 if(uKind==3){
 float mu=dot(N,V);if(mu<=0.)discard;
 float r=sqrt(max(0.,1.-mu*mu));float altitude=r*1.65-1.;
 vec3 tangent=N-V*mu;
 vec3 direction=tangent/max(length(tangent),.00001);
 float broad=solarNoise(direction*13.);
 float thread=solarNoise(direction*65.+vec3(broad*4.)+sin(vec3(altitude*9.+broad*6.)+vec3(0.,2.,4.))*altitude*8.);
 float plume=pow(thread,3.);
 float h=max(0.,altitude);
 float alpha=(exp(-h*16.)*.65+exp(-h*(10.-4.*broad))*.65*plume)*clamp((.65-altitude)/.15,0.,1.)*smoothstep(-.03,0.,altitude);
 vec3 glowColor=vec3(1.,.28+.44*thread,.015+.10*thread)*uColor/vec3(1.,.82,.49);
 outColor=vec4(clamp(glowColor,0.,1.),alpha);return;
 }
 if(uKind==2){col=vec3(.007,.014,.023)+vec3(.08,.13,.19)*pow(1.-abs(dot(N,V)),5.);}
 if(uSelected){float rim=pow(1.-max(dot(N,V),0.),4.);col+=vec3(.12,.68,.78)*rim*.85;}
 outColor=vec4(col,1.);
}`;

// Deterministic 3D value noise: sampling the sphere avoids UV seams at the poles.
export function solarNoise(p) {
  const cell = p.map(Math.floor),
    f = p.map((v, i) => {
      const t = v - cell[i];
      return t * t * (3 - 2 * t);
    });
  const hash = (a, b, c) => {
    const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  let n = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++)
        n +=
          hash(cell[0] + a, cell[1] + b, cell[2] + c) *
          (a ? f[0] : 1 - f[0]) *
          (b ? f[1] : 1 - f[1]) *
          (c ? f[2] : 1 - f[2]);
  return n;
}
const solarClamp = (v) => Math.max(0, Math.min(1, v));
export function solarSurfaceColor(normal, mu, tint, detail = 1) {
  const sample = (scale) => solarNoise(normal.map((v) => v * scale));
  const broad = sample(7),
    flow = sample(17);
  const warped = normal.map(
    (v, i) => v * 55 + (broad - 0.5) * 3 + (i - 1) * flow,
  );
  const grain =
    (solarNoise(warped) * 0.65 +
      solarNoise(warped.map((v) => v * 2.03)) * 0.35) *
      detail +
    0.5 * (1 - detail);
  // Noise drives temperature (orange -> yellow -> white) AND emitted intensity.
  const heat = solarClamp(
    0.12 + 0.4 * broad + 0.35 * grain + 0.25 * flow + 0.23 * (1 - mu) ** 3,
  );
  const hot = solarClamp((heat - 0.72) / 0.25);
  const temperature = [1, 0.16 + 0.73 * heat, 0.008 + 0.22 * heat].map(
    (v, i) => v * (1 - hot) + [1, 1, 0.72][i] * hot,
  );
  const spots = 1 - 0.38 * solarClamp((broad - 0.72) / 0.2);
  const intensity = (0.72 + 0.5 * heat) * spots;
  return temperature.map((v, i) =>
    solarClamp((v * intensity * tint[i]) / [1, 0.82, 0.49][i]),
  );
}
export function solarCorona(direction, altitude, tint) {
  const broad = solarNoise(direction.map((v) => v * 13));
  const thread = solarNoise(
    direction.map(
      (v, i) =>
        v * 65 +
        broad * 4 +
        Math.sin(altitude * 9 + broad * 6 + i * 2) * altitude * 8,
    ),
  );
  const plume = Math.pow(thread, 3);
  const alpha =
    (Math.exp(-altitude * 16) * 0.65 +
      Math.exp(-altitude * (10 - 4 * broad)) * 0.65 * plume) *
    solarClamp((0.65 - altitude) / 0.15);
  return {
    color: [1, 0.28 + 0.44 * thread, 0.015 + 0.1 * thread].map((v, i) =>
      solarClamp((v * tint[i]) / [1, 0.82, 0.49][i]),
    ),
    alpha,
  };
}
const starTextures = new Map();
export function drawPlainBody(ctx, x, y, radius, body) {
  const gradient = ctx.createRadialGradient(
    x - radius * 0.35, y - radius * 0.4, radius * 0.1, x, y, radius,
  );
  gradient.addColorStop(0, body.color);
  gradient.addColorStop(1, body.kind === "blackhole" ? "#080b11" : "#162c3a");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function drawStar(ctx, x, y, radius, color) {
  const size = radius > 140 ? 512 : 256,
    key = color + ":" + size;
  let cached = starTextures.get(key);
  if (!cached) {
    const texture = document.createElement("canvas"),
      corona = document.createElement("canvas");
    texture.width = texture.height = corona.width = corona.height = size;
    const surface = texture.getContext("2d"),
      halo = corona.getContext("2d");
    const pixels = surface.createImageData(size, size),
      glow = halo.createImageData(size, size),
      tint = hexRgb(color);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const nx = ((i + 0.5) / size) * 2 - 1,
          ny = ((j + 0.5) / size) * 2 - 1,
          r2 = nx * nx + ny * ny,
          k = (j * size + i) * 4;
        if (r2 < 1) {
          const nz = Math.sqrt(1 - r2),
            rgb = solarSurfaceColor([nx, ny, nz], nz, tint);
          for (let c = 0; c < 3; c++) pixels.data[k + c] = 255 * rgb[c];
          pixels.data[k + 3] = 255 * solarClamp(((1 - r2) * size) / 2);
        }
        const r = Math.sqrt(r2),
          altitude = r * 1.65 - 1;
        if (altitude >= -0.03 && altitude < 0.65) {
          const sample = solarCorona(
            [nx / r, ny / r, 0],
            Math.max(0, altitude),
            tint,
          );
          for (let c = 0; c < 3; c++) glow.data[k + c] = 255 * sample.color[c];
          glow.data[k + 3] =
            255 * sample.alpha * solarClamp((altitude + 0.03) / 0.03);
        }
      }
    surface.putImageData(pixels, 0, 0);
    halo.putImageData(glow, 0, 0);
    if (starTextures.size > 16)
      starTextures.delete(starTextures.keys().next().value);
    cached = { texture, corona };
    starTextures.set(key, cached);
  }
  ctx.save();
  ctx.drawImage(
    cached.corona,
    x - radius * 1.65,
    y - radius * 1.65,
    radius * 3.3,
    radius * 3.3,
  );
  ctx.drawImage(cached.texture, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

// Same palette and latitude patterns as the WebGL shader, sampled into
// a cached orthographic disk so the 2D canvases need no extra WebGL context.
function samplePlanetSurface(p, material, tint) {
  const low = solarNoise([p[0] * 4 + 3, p[1] * 4 + 1, p[2] * 4 + 7]);
  const mid = solarNoise(p.map(value => value * 12 + low * 2));
  const fine = solarNoise(p.map(value => value * 39 + mid * 3));
  const [x, y, z] = p;
  let value;
  let lava = 0;
  let emission = 0;
  switch (material) {
    case 0: {
      const vortex = Math.exp(-10 * Math.hypot(x - .84, y - .50, z + .22));
      value = .50 + .31 * Math.sin(z * 34 + mid * 2.5 + vortex * 25) + .24 * (low - .5);
      break;
    }
    case 1:
      value = .55 + .23 * Math.sin(z * 53 + low * .6) + .13 * Math.sin(z * 89) + .15 * (mid - .5);
      break;
    case 2:
      value = .23 + .34 * low + .42 * smooth(.53, .78, mid + .13 * Math.sin(z * 17));
      break;
    case 3:
      value = .32 + .48 * low + .22 * fine - .28 * (1 - smooth(.05, .29, Math.abs(Math.sin(mid * 16 + low * 11))));
      break;
    case 4:
      value = .15 + .54 * smooth(.24, .76, low) + .28 * mid;
      break;
    case 5:
      value = .33 + .30 * low + .22 * Math.sin(22 * (x + .35 * z) + mid * 4 + low * 7);
      break;
    case 6: {
      const distanceToVein = Math.abs(mid - .51);
      const flow = smooth(.35, .62, low);
      lava = (1 - smooth(.008, .052, distanceToVein)) * flow;
      const warmEdges = (1 - smooth(.015, .10, distanceToVein)) * flow;
      emission = 1.18 * lava ** 2 + .30 * warmEdges;
      value = .19 + .25 * low + .65 * lava;
      break;
    }
    default:
      value = .12 + .54 * smooth(.39, .59, low + .10 * mid) + .31 * smooth(.58, .80, mid + .12 * Math.sin(z * 13));
  }
  value = solarClamp(value + .12 * (fine - .5));
  let roughness = planetRoughness[material] + .26 * (mid - .5) + .34 * (fine - .5);
  if (material === 6) roughness -= .48 * lava;
  if (material === 7) roughness += .29 * smooth(.38, .75, value);
  roughness = Math.max(.12, Math.min(.96, roughness));
  const [dark, middle, bright] = planetPalettes[material];
  const lower = smooth(.06, .60, value);
  const upper = smooth(.49, .98, value);
  const albedo = dark.map((channel, i) => {
    const base = channel + (middle[i] - channel) * lower;
    return (base + (bright[i] - base) * upper) * (.76 + .24 * tint[i]);
  });
  return { albedo, roughness, emission };
}

const lavaGlowColor = [1, .29, .035];
const defaultObjectLight = V.unit([-0.43, 0.36, 0.83]);
const planetSurfaceCache = new WeakMap();
function planetSurface2D(body, axes, size, material) {
  let cache = planetSurfaceCache.get(body);
  if (!cache) planetSurfaceCache.set(body, cache = new Map());
  const key = JSON.stringify([size, body.color, body.specular, material]);
  const axisKey = axes.join();
  let entry = cache.get(axisKey);
  if (entry?.key === key) return entry;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const bitmap = ctx.createImageData(size, size);
  const albedos = new Float32Array(size * size * 3);
  const roughnessMap = new Float32Array(size * size);
  const tint = hexRgb(body.color);
  const angle = bodySurfaceSeed(body.id);
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const view = [0, 0, 0];
  view[axes[2]] = 1;
  const half = V.unit(V.add(defaultObjectLight, view));
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const u = ((col + 0.5) / size) * 2 - 1;
      const v = 1 - ((row + 0.5) / size) * 2;
      const r2 = u * u + v * v;
      if (r2 >= 1) continue;
      const normal = [0, 0, 0];
      normal[axes[0]] = u;
      normal[axes[1]] = v;
      normal[axes[2]] = Math.sqrt(1 - r2);
      const [x, y, z] = normal;
      const { albedo, roughness, emission } = samplePlanetSurface(
        [x * cosine - y * sine, x * sine + y * cosine, z], material, tint,
      );
      const diffuse = .22 + .78 * Math.max(0, V.dot(normal, defaultObjectLight));
      const shininess = 130 - 123 * roughness;
      const strength = (body.specular ?? 0) * (1.35 - 1.20 * roughness);
      const specular = .83 * strength * Math.max(0, V.dot(normal, half)) ** shininess;
      const pixel = row * size + col;
      roughnessMap[pixel] = roughness;
      for (let channel = 0; channel < 3; channel++) {
        albedos[pixel * 3 + channel] = albedo[channel];
        bitmap.data[pixel * 4 + channel] = 255 * (
          albedo[channel] * diffuse + specular + emission * lavaGlowColor[channel]
        );
      }
      bitmap.data[pixel * 4 + 3] = 255 * solarClamp((1 - r2) * size / 2);
    }
  }
  ctx.putImageData(bitmap, 0, 0);
  entry = { key, canvas, albedos, roughnessMap };
  cache.set(axisKey, entry);
  return entry;
}

const planetLightCache = new WeakMap();
export function drawLitPlanet(ctx, x, y, radius, body, bodies, axes) {
  const size = radius > 100 ? 256 : 128;
  const material = planetMaterialIndex(body.material);
  const surface = material < 0 ? null : planetSurface2D(body, axes, size, material);
  if (surface) ctx.drawImage(surface.canvas, x - radius, y - radius, radius * 2, radius * 2);
  const scene = stellarLighting(body, bodies);
  if (!scene.lights.length) return false;
  const key = JSON.stringify([size, body.color, body.specular, axes, material, scene]);
  let cache = planetLightCache.get(body);
  if (!cache) {
    cache = new Map();
    planetLightCache.set(body, cache);
  }
  let entry = cache.get(axes.join());
  if (entry?.key !== key) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const c = canvas.getContext("2d"),
      image = c.createImageData(size, size),
      albedo = hexRgb(body.color);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const nx = ((i + 0.5) / size) * 2 - 1,
          ny = ((j + 0.5) / size) * 2 - 1,
          r2 = nx * nx + ny * ny;
        if (r2 >= 1) continue;
        const normal = [0, 0, 0];
        normal[axes[0]] = nx;
        normal[axes[1]] = -ny;
        normal[axes[2]] = Math.sqrt(1 - r2);
        const view = [0, 0, 0];
        view[axes[2]] = 1;
        const pixel = j * size + i;
        const roughness = surface?.roughnessMap[pixel];
        const shininess = surface ? 130 - 123 * roughness : 48;
        const strength = (body.specular ?? 0) * (surface ? 1.35 - 1.20 * roughness : 1);
        const light = stellarIrradiance(normal, scene, view, strength, shininess);
        const k = pixel * 4;
        for (let ch = 0; ch < 3; ch++) {
          const base = surface ? surface.albedos[pixel * 3 + ch] : albedo[ch];
          image.data[k + ch] = 255 * Math.min(1, base * light[ch]);
        }
        image.data[k + 3] = 255 * Math.min(1, ((1 - r2) * size) / 2);
      }
    c.putImageData(image, 0, 0);
    entry = { key, canvas };
    cache.set(axes.join(), entry);
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(entry.canvas, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
  return true;
}

const asteroidPreviews = new WeakMap();
export function drawAsteroid(ctx, x, y, radius, body, axes) {
  let images = asteroidPreviews.get(body);
  if (!images) asteroidPreviews.set(body, images = new Map());
  const key = axes.join("");
  let image = images.get(key);
  if (!image || image.color !== body.color) {
    const size = 144;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const surface = canvas.getContext("2d");
    const bitmap = surface.createImageData(size, size);
    const [i, j, k] = axes;
    const seed = bodySurfaceSeed(body.id);
    const c = Math.cos(seed), s = Math.sin(seed);
    const rotate = ([px, py, pz]) => [c * px - s * py, s * px + c * py, pz];
    const tint = hexRgb(body.color);
    const light = V.unit([-0.43, 0.36, 0.83]);
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const p = [0, 0, 0];
        p[i] = ((col + 0.5) / size * 2 - 1) * 1.24;
        p[j] = (1 - (row + 0.5) / size * 2) * 1.24;
        const distance = Math.hypot(p[i], p[j]);
        const edge = rotate(V.unit(p));
        const rim = rockWidth(edge) + 0.13 * rockRelief(edge);
        const alpha = 1 - smooth(rim - 0.014, rim + 0.014, distance);
        if (alpha <= 0) continue;
        p[k] = Math.sqrt(Math.max(0, 1 - (distance / rim) ** 2)) * rim;
        const normal = V.unit(p);
        const rock = rotate(normal);
        const relief = rockRelief(rock);
        // Compare nearby relief samples to light crater walls in the 2D preview.
        const beside = rock.slice();
        beside[0] += 0.013;
        beside[2] += 0.008;
        const bump = (relief - rockRelief(V.unit(beside))) * 10;
        const broad = Math.sin(rock[0] * 15 + rock[1] * 6) * Math.sin(rock[2] * 12 - rock[1] * 8);
        const fine = Math.sin(rock[1] * 119 + rock[2] * 23) * Math.sin(rock[0] * 91 + rock[2] * 77);
        const albedo = 0.88 + broad * 0.13 + fine * 0.06 + relief * 0.72;
        const shade = 0.25 + 0.82 * Math.max(0, V.dot(normal, light) + bump);
        const index = (row * size + col) * 4;
        for (let channel = 0; channel < 3; channel++)
          bitmap.data[index + channel] = 255 * tint[channel] * albedo * shade;
        bitmap.data[index + 3] = 255 * alpha;
      }
    }
    surface.putImageData(bitmap, 0, 0);
    image = { canvas, color: body.color };
    images.set(key, image);
  }
  const extent = radius * 1.24;
  ctx.drawImage(image.canvas, x - extent, y - extent, extent * 2, extent * 2);
}

