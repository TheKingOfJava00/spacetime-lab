import {
  drawInstrumentScene,
  hitInstrumentScene,
  drawSnapTarget,
} from "./instruments.js";
/**
 * WebGL2 prikaz tela i mre?e, sa zasebnim canvas slojem za oznake.
 */
import {
  V,
  lookAt,
  perspective,
  multiply,
  project,
  hexRgb,
  drawScaleRing,
  planeHandle,
  insidePlaneHandle,
  drawPlaneHandle,
  gridStyle,
  volumeStyle,
  planeGridColor,
  timeColor,
  stellarLighting,
} from "./math.js";
import { volumeDisplacement, fieldStrength } from "./physics.js";
import { bodySurfaceSeed, planetMaterialIndex, sphereVS, sphereFS } from "./objectShaders.js";

const lineVS = `#version 300 es
precision highp float;
in vec3 aPosition;in vec3 aColor;uniform mat4 uVP;out vec3 vColor;out float vDepth;
void main(){vColor=aColor;gl_Position=uVP*vec4(aPosition,1.);vDepth=gl_Position.w;}`;
const lineFS = `#version 300 es
precision highp float;
in vec3 vColor;in float vDepth;uniform float uAlpha;uniform float uFogRange;uniform float uFog;out vec4 outColor;
void main(){
 float clarity=mix(1.,.26,uFog*smoothstep(.12,1.6,vDepth/uFogRange));
 outColor=vec4(vColor,uAlpha*clarity);
}`;
// Each plane segment is an instanced screen-space quad. WebGL lineWidth is
// commonly limited to one pixel, so triangles provide reliable thick lines.
const planeVS = `#version 300 es
precision highp float;
in vec3 aStart; in vec3 aEnd; in vec3 aColorStart; in vec3 aColorEnd;
uniform mat4 uVP; uniform vec2 uViewport; uniform float uWidth;
out vec3 vColor; out float vDepth; out float vEdge;
void main(){
 vec4 a=uVP*vec4(aStart,1.),b=uVP*vec4(aEnd,1.);
 vec3 ca=aColorStart,cb=aColorEnd;
 float da=a.z+a.w,db=b.z+b.w;
 if(da<=0. && db<=0.){gl_Position=vec4(2.,2.,2.,1.);vColor=vec3(0.);vDepth=0.;vEdge=0.;return;}
 // Clip before dividing by w; a segment crossing the camera must not explode.
 if(da<0.){float t=da/(da-db);a=mix(a,b,t);ca=mix(ca,cb,t);}
 else if(db<0.){float t=db/(db-da);b=mix(b,a,t);cb=mix(cb,ca,t);}
 vec2 delta=(b.xy/b.w-a.xy/a.w)*uViewport;
 vec2 normal=vec2(-delta.y,delta.x)/max(length(delta),.00001);
 int id=gl_VertexID;
 bool endPoint=(id==2 || id==3 || id==5);
 float side=(id==0 || id==2 || id==3)?-1.:1.;
 vec4 p=endPoint?b:a;
 p.xy+=normal*side*(uWidth+1.)/uViewport*p.w;
 gl_Position=p;vColor=endPoint?cb:ca;vDepth=p.w;vEdge=side;
}`;
const planeFS = `#version 300 es
precision highp float;
in vec3 vColor;in float vDepth;in float vEdge;
uniform float uAlpha;uniform float uFogRange;uniform float uFog;
out vec4 outColor;
void main(){
 float coverage=1.-smoothstep(1.-fwidth(vEdge),1.,abs(vEdge));
 float clarity=mix(1.,.26,uFog*smoothstep(.12,1.6,vDepth/uFogRange));
 outColor=vec4(vColor,uAlpha*clarity*coverage);
}`;
function shader(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw Error(gl.getShaderInfoLog(s));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(p));
  return p;
}
function sphereGeometry() {
  const verts = [],
    norms = [],
    inds = [],
    rings = 32,
    sides = 48;
  for (let y = 0; y <= rings; y++) {
    const th = (Math.PI * y) / rings;
    for (let x = 0; x <= sides; x++) {
      const ph = (2 * Math.PI * x) / sides,
        p = [
          Math.sin(th) * Math.cos(ph),
          Math.sin(th) * Math.sin(ph),
          Math.cos(th),
        ];
      verts.push(...p);
      norms.push(...p);
    }
  }
  for (let y = 0; y < rings; y++)
    for (let x = 0; x < sides; x++) {
      const a = y * (sides + 1) + x,
        b = a + sides + 1;
      inds.push(a, b, a + 1, b, b + 1, a + 1);
    }
  return {
    verts: new Float32Array(verts),
    norms: new Float32Array(norms),
    inds: new Uint16Array(inds),
  };
}
const AXES_COLORS = [
  [1, 0.4, 0.5],
  [0.38, 1, 0.56],
  [0.43, 0.7, 1],
];
export const GRID_PLANES = [
  { label: "XY", axes: [0, 1], normal: 2 },
  { label: "XZ", axes: [0, 2], normal: 1 },
  { label: "YZ", axes: [1, 2], normal: 0 },
];
// Fixed CSS-pixel dimensions: camera zoom and world scale never resize the selected gizmo.
export const GIZMO_SIZE_3D_PX = 96;
// Orthogonal world-space handles have a common length; in an isometric view
// their perspective-projected length is approximately 96 CSS pixels.
const ISO_FORESHORTENING = Math.sqrt(2 / 3);

export class Renderer3D {
  constructor(canvas, app) {
    this.canvas = canvas;
    this.app = app;
    this.gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!this.gl) throw Error("WebGL2 nije dostupan.");
    this.cam = {
      pos: [400, 400, 400],
      yaw: (-3 * Math.PI) / 4,
      pitch: -Math.asin(1 / Math.sqrt(3)),
      speed: 57.54399,
    };
    this.focusTarget = [0, 0, 0];
    this.lastVP = null;
    this.lastSize = [1, 1];
    this.gridStale = true;
    this.gridQuality = "preview";
    this.gridData = new Float64Array(0);
    this.uploadedGridPosition = null;
    this.gridUploaded = false;
    this.initGL();
    this.canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.app.notify(
        "WebGL je izgubio GPU kontekst. Pokušavam oporavak prikaza.",
        7000,
      );
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.initGL();
      this.contextLost = false;
      this.gridStale = true;
      this.gridUploaded = false;
      this.app.invalidate();
    });
  }
  initGL() {
    const gl = this.gl;
    this.sp = program(gl, sphereVS, sphereFS);
    this.lp = program(gl, lineVS, lineFS);
    this.planeProgram = program(gl, planeVS, planeFS);
    this.planeUniforms = Object.fromEntries(
      ["uVP", "uViewport", "uWidth", "uAlpha", "uFogRange", "uFog"].map(
        (name) => [name, gl.getUniformLocation(this.planeProgram, name)],
      ),
    );
    this.stellarUniforms = Object.fromEntries(
      [
        "uStellarLighting",
        "uLightCount",
        "uBlockerCount",
        "uLights[0]",
        "uLightPower[0]",
        "uBlockers[0]",
      ].map((name) => [name, gl.getUniformLocation(this.sp, name)]),
    );
    this.sv = {
      vp: gl.getUniformLocation(this.sp, "uVP"),
      center: gl.getUniformLocation(this.sp, "uCenter"),
      radius: gl.getUniformLocation(this.sp, "uRadius"),
      color: gl.getUniformLocation(this.sp, "uColor"),
      specular: gl.getUniformLocation(this.sp, "uSpecular"),
      kind: gl.getUniformLocation(this.sp, "uKind"),
      surfaceSeed: gl.getUniformLocation(this.sp, "uSurfaceSeed"),
      planetMaterial: gl.getUniformLocation(this.sp, "uPlanetMaterial"),
      camera: gl.getUniformLocation(this.sp, "uCamera"),
      selected: gl.getUniformLocation(this.sp, "uSelected"),
    };
    this.lv = {
      vp: gl.getUniformLocation(this.lp, "uVP"),
      alpha: gl.getUniformLocation(this.lp, "uAlpha"),
      fogRange: gl.getUniformLocation(this.lp, "uFogRange"),
      fog: gl.getUniformLocation(this.lp, "uFog"),
    };
    this.sgeo = sphereGeometry();
    this.spos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spos);
    gl.bufferData(gl.ARRAY_BUFFER, this.sgeo.verts, gl.STATIC_DRAW);
    this.snorm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.snorm);
    gl.bufferData(gl.ARRAY_BUFFER, this.sgeo.norms, gl.STATIC_DRAW);
    this.sidx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sidx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.sgeo.inds, gl.STATIC_DRAW);
    this.lineBuffer = gl.createBuffer();
    this.trailBuffer = null;
    this.gridUploaded = false;
  }
  direction() {
    if (this.cam.forward) return this.cam.forward;
    const c = Math.cos(this.cam.pitch);
    return [
      Math.sin(this.cam.yaw) * c,
      Math.cos(this.cam.yaw) * c,
      Math.sin(this.cam.pitch),
    ];
  }
  hitInstrument(x, y) {
    return hitInstrumentScene(this.app, (p) => this.positionToScreen(p), x, y);
  }
  findPlacementPoint(x, y) {
    const point = this.rayToHorizontalPlane(x, y);
    if (!this.app.snap2d)
      return point ? { pos: point, display: point, kind: "free" } : null;
    let best = null,
      distance = Infinity;
    const candidates = [
      { pos: [0, 0, 0], display: [0, 0, 0], kind: "origin" },
      ...this.app.views.top.gridNodes(),
    ];
    for (const node of candidates) {
      const screen = this.positionToScreen(node.display);
      if (!screen) continue;
      const d = Math.hypot(x - screen[0], y - screen[1]);
      if (d < distance) {
        distance = d;
        best = { ...node, kind: node.kind || "grid" };
      }
    }
    return best;
  }
  // Casts a perspective ray through the pointer and intersects the horizontal
  // construction plane Z=0. The returned coordinates are physical kilometres.
  rayToHorizontalPlane(x, y) {
    return this.rayToPlane(x, y, 2, 0);
  }
  rayToPlane(x, y, normal, offsetKm) {
    const width = this.canvas.clientWidth,
      height = this.canvas.clientHeight;
    if (!width || !height) return null;
    const nx = (2 * x) / width - 1,
      ny = 1 - (2 * y) / height;
    const forward = this.direction();
    const right = [Math.cos(this.cam.yaw), -Math.sin(this.cam.yaw), 0];
    const up = [
      -Math.sin(this.cam.yaw) * Math.sin(this.cam.pitch),
      -Math.cos(this.cam.yaw) * Math.sin(this.cam.pitch),
      Math.cos(this.cam.pitch),
    ];
    const scale = Math.tan(Math.PI / 6),
      aspect = width / height;
    const ray = forward.map(
      (v, i) => v + right[i] * nx * aspect * scale + up[i] * ny * scale,
    );
    if (Math.abs(ray[normal]) < 1e-10) return null;
    const distance = (offsetKm / this.app.settings.worldScale - this.cam.pos[normal]) / ray[normal];
    if (!(distance > 0)) return null;
    return [0, 1, 2].map(
      (i) =>
        (this.cam.pos[i] + ray[i] * distance) * this.app.settings.worldScale,
    );
  }
  updateCamera(keys, dt) {
    const f = this.direction(),
      right = [Math.cos(this.cam.yaw), -Math.sin(this.cam.yaw), 0],
      up = [0, 0, 1],
      speed = this.cam.speed * (keys.has("Shift") ? 4 : 1) * dt;
    let moved = false;
    for (const [key, dir] of [
      ["w", f],
      ["s", V.mul(f, -1)],
      ["d", right],
      ["a", V.mul(right, -1)],
      ["e", up],
      ["q", [0, 0, -1]],
    ])
      if (keys.has(key)) {
        this.cam.pos = V.add(this.cam.pos, V.mul(dir, speed));
        moved = true;
      }
    return moved;
  }
  orient(dx, dy) {
    this.cam.yaw += dx * 0.0035;
    this.cam.pitch = Math.max(
      -1.52,
      Math.min(1.52, this.cam.pitch - dy * 0.0035),
    );
  }
  zoom(delta) {
    if (!delta) return;
    const f = this.direction(),
      dist = V.norm(V.sub(this.cam.pos, this.focusTarget)),
      step = Math.max(
        (0.005 * 1e7) / this.app.settings.worldScale,
        dist * 0.11,
      );
    const amount = -Math.sign(delta) * step;
    this.cam.pos = V.add(this.cam.pos, V.mul(f, amount));
  }
  focusBody(body) {
    if (!body) return;
    const target = body.pos.map((x) => x / this.app.settings.worldScale),
      extent =
        Math.max(
          this.app.settings.dimX,
          this.app.settings.dimY,
          this.app.settings.dimZ,
        ) / this.app.settings.worldScale,
      desired = Math.max(
        (body.diameter / this.app.settings.worldScale) * 2.6,
        extent * 0.018,
        (0.9 * 1e7) / this.app.settings.worldScale,
      ),
      f = this.direction();
    this.cam.pos = V.sub(target, V.mul(f, desired));
    this.focusTarget = target;
  }
  // Matrica kamere radi relativno na njen polo?aj, da velike astronomske koordinate ne izgube preciznost na GPU-u.
  view() {
    const { canvas, cam } = this,
      dpr = Math.min(
        typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
        2,
      ),
      w = Math.max(1, Math.floor(canvas.clientWidth * dpr)),
      h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      this.gridUploaded = false;
    }
    const ext =
        Math.max(
          this.app.settings.dimX,
          this.app.settings.dimY,
          this.app.settings.dimZ,
        ) / this.app.settings.worldScale,
      camD = V.norm(V.sub(cam.pos, this.focusTarget));
    const unit = 1e7 / this.app.settings.worldScale,
      near = cam.near ?? Math.max(0.002 * unit, Math.min(2 * unit, camD * 0.001));
    const bodyFar = Math.max(
      0,
      ...this.app.bodies.map(
        (b) =>
          V.norm(
            V.sub(
              b.pos.map((x) => x / this.app.settings.worldScale),
              cam.pos,
            ),
          ) +
          b.diameter / 2 / this.app.settings.worldScale,
      ),
    );
    const far = Math.max(
      100 * unit,
      ext * 3,
      camD * 6,
      bodyFar * 1.15,
      (this.gridReach || 0) + V.norm(cam.pos) * 2,
      near * 10000,
    );
    const vp = multiply(
      perspective(cam.fov ?? Math.PI / 3, w / h, near, far),
      lookAt([0, 0, 0], this.direction(), cam.up),
    );
    this.lastVP = vp;
    this.lastSize = [w, h];
    return vp;
  }
  positionToScreen(km) {
    if (!this.lastVP || !this.canvas.clientWidth) return null;
    const u = km.map(
      (v, i) => v / this.app.settings.worldScale - this.cam.pos[i],
    );
    const p = project(u, this.lastVP, ...this.lastSize);
    if (!p) return null;
    const dpr = this.lastSize[0] / this.canvas.clientWidth;
    return [p[0] / dpr, p[1] / dpr, p[2]];
  }
  visualRadius(body) {
    const radius = body.diameter / 2 / this.app.settings.worldScale;
    if (this.cam.physicalSizes) return radius;
    const pos = body.pos.map((v) => v / this.app.settings.worldScale),
      dist = Math.max(
        (0.002 * 1e7) / this.app.settings.worldScale,
        V.norm(V.sub(pos, this.cam.pos)),
      ),
      min =
        (Math.max(this.app.settings.minimumPixels, 2) *
          dist *
          Math.tan((this.cam.fov ?? Math.PI / 3) / 2)) /
        (this.canvas.clientHeight || 1);
    return Math.max(radius, min);
  }
  // Ravanski prikaz koristi isto vektorsko polje kao volumen i 2D, bez posebnog profila visine.
  displayNode(pos, plane) {
    return V.add(
      pos,
      volumeDisplacement(pos, this.app.bodies, this.app.settings.amplifier),
    );
  }
  findNode(x, y) {
    if (this.app.settings.gridType !== "surface" || this.contextLost)
      return null;
    let best = null,
      bestDistance = 13,
      bestDepth = Infinity;
    for (const node of this.gridNodes || []) {
      const p = this.positionToScreen(node.display);
      if (!p) continue;
      const distance = Math.hypot(x - p[0], y - p[1]);
      if (
        distance < bestDistance ||
        (best && distance === bestDistance && p[2] < bestDepth)
      ) {
        best = node;
        bestDistance = distance;
        bestDepth = p[2];
      }
    }
    return best;
  }
  // Gradi linije u CPU memoriji. Skrivena ravan ne dobija ni geometriju ni ?vorove za selekciju.
  buildGrid(quality = "full") {
    const s = this.app.settings,
      extent = [s.dimX, s.dimY, s.dimZ],
      world = s.worldScale,
      bodies = this.app.bodies,
      lines = s.lines,
      ns =
        quality === "preview" && s.gridType === "volume"
          ? Math.min(lines, 12)
          : lines,
      segments =
        quality === "preview"
          ? 3
          : Math.max(2, Math.min(12, Math.ceil(128 / ns))),
      vertices = [];
    const maxS = Math.max(
      1e-18,
      ...bodies.map((b) =>
        fieldStrength([b.pos[0] + b.diameter / 2, b.pos[1], b.pos[2]], bodies),
      ),
    );
    this.gridNodes = [];
    const vertex = (pos, display) => [
      ...display.map((v) => v / world),
      ...timeColor(fieldStrength(pos, bodies), s, maxS),
    ];
    if (s.gridType === "surface") {
      const subdivision = quality === "preview" ? 2 : 4,
        samples = ns * subdivision;
      for (const [index, plane] of GRID_PLANES.entries()) {
        if (s.planeVisibility?.[plane.label] === false) continue;

        for (const axis of [0, 1])
          for (let i = 0; i < ns; i++) {
            const fixed = plane.axes[axis],
              along = plane.axes[1 - axis];
            let previous;
            for (let j = 0; j <= samples; j++) {
              const pos = [0, 0, 0];
              pos[fixed] = (-0.5 + (i + 0.5) / ns) * extent[fixed];
              pos[along] = (-0.5 + j / samples) * extent[along];
              const display = this.displayNode(pos, plane),
                packed = vertex(pos, display);
              const color = planeGridColor(plane.label, packed.slice(3), s);
              for (let channel = 0; channel < 3; channel++)
                packed[3 + channel] = color[channel];
              if (axis === 0 && j % subdivision === subdivision / 2)
                this.gridNodes.push({ pos, display, plane });
              if (previous) vertices.push(...previous, ...packed);
              previous = packed;
            }
          }
      }
    } else {
      const style = volumeStyle(s);
      for (let axis = 0; axis < 3; axis++)
        for (let i = 0; i < ns; i++)
          for (let j = 0; j < ns; j++) {
            if (style.axes !== "all" && style.axes !== ["x", "y", "z"][axis])
              continue;
            const major =
              i % style.majorEvery === 0 && j % style.majorEvery === 0;
            if (
              !major &&
              (style.minor === 0 ||
                i % style.density !== 0 ||
                j % style.density !== 0)
            )
              continue;
            const other = [0, 1, 2].filter((n) => n !== axis),
              pos = [0, 0, 0];
            pos[other[0]] = (-0.5 + (i + 0.5) / ns) * extent[other[0]];
            pos[other[1]] = (-0.5 + (j + 0.5) / ns) * extent[other[1]];
            const weight = major ? 1 : style.minor;
            let previous;
            for (let k = 0; k <= segments; k++) {
              pos[axis] = (-0.5 + k / segments) * extent[axis];
              const packed = vertex(
                pos,
                V.add(pos, volumeDisplacement(pos, bodies, s.amplifier)),
              );
              for (let channel = 0; channel < 3; channel++)
                packed[3 + channel] = Math.min(
                  1,
                  (style.mode === "solid"
                    ? hexRgb(style.color)[channel]
                    : packed[3 + channel]) *
                    weight *
                    style.brightness,
                );
              if (previous) vertices.push(...previous, ...packed);
              previous = packed;
            }
          }
    }
    this.gridData = new Float64Array(vertices);
    // Extend the camera depth range to include mesh vertices displaced beyond
    // the original fixed grid bounds; otherwise WebGL silently clips them.
    let maxReach = 0;
    for (let k = 0; k < vertices.length; k += 6) {
      const r = Math.hypot(vertices[k], vertices[k + 1], vertices[k + 2]);
      if (r > maxReach) maxReach = r;
    }
    this.gridReach = maxReach;
    this.gridQuality = quality;
    this.gridStale = false;
    this.gridUploaded = false;
  }
  drawPlaneLines(vp) {
    const gl = this.gl,
      u = this.planeUniforms,
      style =
        this.app.settings.gridType === "volume"
          ? volumeStyle(this.app.settings)
          : gridStyle(this.app.settings);
    gl.useProgram(this.planeProgram);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniform2f(u.uViewport, this.canvas.width, this.canvas.height);
    gl.uniform1f(
      u.uWidth,
      (style.width * this.canvas.width) / this.canvas.clientWidth,
    );
    gl.uniform1f(
      u.uAlpha,
      style.opacity *
        (this.app.settings.gridType === "volume"
          ? Math.min(1, Math.sqrt(16 / this.app.settings.lines))
          : 1),
    );
    gl.uniform1f(u.uFog, style.fog);
    gl.uniform1f(
      u.uFogRange,
      Math.max(
        this.gridReach || 0,
        V.norm(V.sub(this.cam.pos, this.focusTarget)),
        1e-12,
      ),
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    const attributes = [
      ["aStart", 0],
      ["aColorStart", 12],
      ["aEnd", 24],
      ["aColorEnd", 36],
    ];
    for (const [name, offset] of attributes) {
      const loc = gl.getAttribLocation(this.planeProgram, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 48, offset);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, (this.gridVertexCount - 6) / 2);
    // Reset divisors: spheres and the volume grid use ordinary vertex buffers.
    for (const [name] of attributes) {
      const loc = gl.getAttribLocation(this.planeProgram, name);
      gl.vertexAttribDivisor(loc, 0);
      gl.disableVertexAttribArray(loc);
    }
  }
  bindLines(buffer) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const ap = gl.getAttribLocation(this.lp, "aPosition"),
      ac = gl.getAttribLocation(this.lp, "aColor");
    gl.enableVertexAttribArray(ap);
    gl.enableVertexAttribArray(ac);
    gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(ac, 3, gl.FLOAT, false, 24, 12);
  }
  // Tek pri slanju na GPU prelazimo sa double preciznosti na Float32, u koordinatama relativnim na kameru.
  uploadGrid() {
    const cam = this.cam.pos;
    if (
      this.gridUploaded &&
      this.uploadedGridPosition &&
      cam.every((v, i) => this.uploadedGridPosition[i] === v)
    )
      return;
    const gl = this.gl,
      data = this.gridData,
      axes = [
        [[0, 0, 0], [this.app.settings.dimX * 0.52, 0, 0], AXES_COLORS[0]],
        [[0, 0, 0], [0, this.app.settings.dimY * 0.52, 0], AXES_COLORS[1]],
        [[0, 0, 0], [0, 0, this.app.settings.dimZ * 0.52], AXES_COLORS[2]],
      ],
      out = new Float32Array(data.length + axes.length * 12),
      w = this.app.settings.worldScale;
    for (let i = 0; i < data.length; i += 6) {
      out[i] = data[i] - cam[0];
      out[i + 1] = data[i + 1] - cam[1];
      out[i + 2] = data[i + 2] - cam[2];
      out[i + 3] = data[i + 3];
      out[i + 4] = data[i + 4];
      out[i + 5] = data[i + 5];
    }
    let offset = data.length;
    for (const [a, b, c] of axes) {
      out.set(
        [
          a[0] / w - cam[0],
          a[1] / w - cam[1],
          a[2] / w - cam[2],
          ...c,
          b[0] / w - cam[0],
          b[1] / w - cam[1],
          b[2] / w - cam[2],
          ...c,
        ],
        offset,
      );
      offset += 12;
    }
    this.bindLines(this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW);
    this.gridVertexCount = out.length / 6;
    this.gridUploaded = true;
    this.uploadedGridPosition = cam.slice();
  }
  render(bodiesOnly = false, showPlanetTrails = false) {
    if (this.contextLost) return;
    const gl = this.gl,
      s = this.app.settings,
      vp = this.view();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.024, 0.046, 0.078, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (!bodiesOnly && this.gridStale) this.buildGrid("preview");
    // Solid objects first: depth values are stable thanks to dynamic near/far planes.
    gl.useProgram(this.sp);
    gl.uniformMatrix4fv(this.sv.vp, false, vp);
    gl.uniform3fv(this.sv.camera, [0, 0, 0]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spos);
    let loc = gl.getAttribLocation(this.sp, "aPosition");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.snorm);
    loc = gl.getAttribLocation(this.sp, "aNormal");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sidx);
    const selected = bodiesOnly ? null : this.app.selectedBody();
    for (const b of this.app.bodies) {
      if (b.hidden) continue;
      const pos = b.pos.map((x) => x / s.worldScale),
        radius = this.visualRadius(b);
      gl.uniform3fv(
        this.sv.center,
        pos.map((v, i) => v - this.cam.pos[i]),
      );
      const lighting = stellarLighting(b, this.app.bodies),
        uniforms = this.stellarUniforms;
      gl.uniform1i(uniforms.uStellarLighting, lighting.enabled ? 1 : 0);
      gl.uniform1i(uniforms.uLightCount, lighting.lights.length);
      gl.uniform1i(uniforms.uBlockerCount, lighting.blockers.length);
      if (lighting.lights.length) {
        gl.uniform4fv(
          uniforms["uLights[0]"],
          new Float32Array(
            lighting.lights.flatMap((l) => [...l.pos, l.radius]),
          ),
        );
        gl.uniform4fv(
          uniforms["uLightPower[0]"],
          new Float32Array(
            lighting.lights.flatMap((l) => [...l.color, l.intensity]),
          ),
        );
      }
      if (lighting.blockers.length)
        gl.uniform4fv(
          uniforms["uBlockers[0]"],
          new Float32Array(
            lighting.blockers.flatMap((b) => [...b.pos, b.radius]),
          ),
        );
      gl.uniform1f(this.sv.radius, radius);
      gl.uniform3fv(this.sv.color, hexRgb(b.color));
      gl.uniform1f(this.sv.specular, b.specular);
      const material = b.kind === "planet" ? planetMaterialIndex(b.material) : -1;
      gl.uniform1i(this.sv.planetMaterial, material);
      if (b.kind === "asteroid" || material >= 0)
        gl.uniform1f(this.sv.surfaceSeed, bodySurfaceSeed(b.id));
      gl.uniform1i(
        this.sv.kind,
        b.kind === "star" ? 1 : b.kind === "blackhole" ? 2 : b.kind === "asteroid" ? 4 : 0,
      );
      gl.uniform1i(this.sv.selected, selected?.id === b.id ? 1 : 0);
      gl.drawElements(
        gl.TRIANGLES,
        this.sgeo.inds.length,
        gl.UNSIGNED_SHORT,
        0,
      );
    }
    // Draw halos after opaque bodies so foreground objects occlude the glow.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1i(this.sv.kind, 3);
    gl.uniform1i(this.sv.selected, 0);
    for (const body of this.app.bodies) {
      if (body.hidden) continue;
      if (body.kind !== "star") continue;
      gl.uniform3fv(
        this.sv.center,
        body.pos.map((v, i) => v / s.worldScale - this.cam.pos[i]),
      );
      gl.uniform3fv(this.sv.color, hexRgb(body.color));
      gl.uniform1f(this.sv.radius, this.visualRadius(body) * 1.65);
      gl.drawElements(
        gl.TRIANGLES,
        this.sgeo.inds.length,
        gl.UNSIGNED_SHORT,
        0,
      );
    }
    if (bodiesOnly) {
      if (showPlanetTrails) this.drawPlanetTrails(vp);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      return;
    }
    // Translucent field lines never overwrite the depth buffer or hide foreground spheres.
    this.uploadGrid();
    gl.useProgram(this.lp);
    gl.uniformMatrix4fv(this.lv.vp, false, vp);
    this.bindLines(this.lineBuffer);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(
      this.lv.fogRange,
      Math.max(
        this.gridReach || 0,
        V.norm(V.sub(this.cam.pos, this.focusTarget)),
        0.002,
      ),
    );
    gl.uniform1f(
      this.lv.alpha,
      s.gridType === "volume"
        ? volumeStyle(s).opacity * Math.min(1, Math.sqrt(16 / s.lines))
        : 0.75,
    );
    gl.uniform1f(this.lv.fog, s.gridType === "volume" ? volumeStyle(s).fog : 1);
    if (s.gridType === "surface" || volumeStyle(s).width > 1) {
      this.drawPlaneLines(vp);
      gl.useProgram(this.lp);
      this.bindLines(this.lineBuffer);
    } else gl.drawArrays(gl.LINES, 0, this.gridVertexCount - 6);
    gl.uniform1f(this.lv.alpha, 0.95);
    gl.uniform1f(this.lv.fog, 0);
    gl.drawArrays(gl.LINES, this.gridVertexCount - 6, 6);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    // Selection gizmo is drawn in CSS pixel coordinates on overlay3d instead of
    // using world-sized WebGL lines, keeping its size constant at every zoom.
    this.renderOverlay();
  }
  drawPlanetTrails(vp) {
    const trails = this.app.simulation?.trails;
    if (!trails?.size) return;
    const gl = this.gl;
    const scale = this.app.settings.worldScale;
    this.trailBuffer ??= gl.createBuffer();
    gl.useProgram(this.lp);
    gl.uniformMatrix4fv(this.lv.vp, false, vp);
    gl.uniform1f(this.lv.alpha, 0.8);
    gl.uniform1f(this.lv.fog, 0);
    gl.uniform1f(this.lv.fogRange, 1);
    this.bindLines(this.trailBuffer);
    for (const body of this.app.bodies) {
      if (body.hidden) continue;
      const trail = trails.get(body);
      if (body.kind !== "planet" || !trail || trail.length < 2) continue;
      const color = hexRgb(body.color);
      const vertices = new Float32Array(trail.length * 6);
      trail.forEach((point, index) => {
        for (let axis = 0; axis < 3; axis++) {
          vertices[index * 6 + axis] = point[axis] / scale - this.cam.pos[axis];
          vertices[index * 6 + axis + 3] = color[axis];
        }
      });
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINE_STRIP, 0, trail.length);
    }
  }
  // Natpisi i ru?ice su zaseban 2D sloj. Njihove veli?ine su u CSS pikselima, nezavisno od zumiranja.
  renderOverlay() {
    const overlay = document.getElementById("overlay3d");
    if (!overlay || !overlay.clientWidth) return;
    const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
      w = overlay.clientWidth,
      h = overlay.clientHeight;
    const rw = Math.max(1, Math.floor(w * dpr)),
      rh = Math.max(1, Math.floor(h * dpr));
    if (overlay.width !== rw || overlay.height !== rh) {
      overlay.width = rw;
      overlay.height = rh;
    }
    const ctx = overlay.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const selected = this.app.selectedBody();
    ctx.font = "11px system-ui";
    for (const b of this.app.bodies) {
      if (b.hidden) continue;
      const p = this.positionToScreen(b.pos);
      if (!p || p[0] < -25 || p[0] > w + 25 || p[1] < -25 || p[1] > h + 25)
        continue;
      const screenRad = Math.max(
        this.app.settings.minimumPixels / 2,
        (this.visualRadius(b) * h) /
          (Math.max(0.05, p[2]) * 2 * Math.tan(Math.PI / 6)),
      );
      const sr = Math.min(b.kind === "asteroid" ? screenRad * 1.22 : screenRad, 2000);
      if (selected?.id === b.id) {
        ctx.strokeStyle = "#87e1ef";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(p[0], p[1], sr + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = selected?.id === b.id ? "#b8f2fa" : "#9bb9c9";
      ctx.fillText(
        b.name,
        p[0] + Math.min(sr, 30) + 8,
        p[1] - Math.min(sr, 30) - 4,
      );
    }
    drawInstrumentScene(ctx, this.app, (p) => this.positionToScreen(p));
    if (
      this.app.activeTool !== "select" &&
      this.app.snap2d &&
      this.placementPointer
    ) {
      const point = this.findPlacementPoint(...this.placementPointer);
      const screen = point && this.positionToScreen(point.display);
      if (screen) drawSnapTarget(ctx, screen, point.kind === "origin");
    }
    // Draw physically orthogonal X/Y/Z axes using their actual perspective
    // projections, rather than inventing arbitrary 2D angles near the camera.
    const axes = ["X", "Y", "Z"];
    const selection = this.app.selection;
    if (
      selection?.type === "node" &&
      selection.plane &&
      this.app.settings.gridType === "surface"
    ) {
      const origin = this.positionToScreen(selection.pos),
        shown = this.positionToScreen(
          this.displayNode(selection.pos, selection.plane),
        );
      if (shown) {
        ctx.save();
        ctx.strokeStyle = "#ffda91";
        ctx.fillStyle = "#ffda91";
        ctx.lineWidth = 1.6;
        if (origin) {
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(origin[0], origin[1]);
          ctx.lineTo(shown[0], shown[1]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.arc(shown[0], shown[1], 6, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fillText(selection.plane.label, shown[0] + 10, shown[1] - 9);
        ctx.restore();
      }
    }
    if (selected && !selected.hidden && this.app.transformMode === "scale") {
      const center = this.positionToScreen(selected.pos);
      if (center) drawScaleRing(ctx, center, this.app.scaleRingState());
      return;
    }
    const handles = this.gizmoHandles();
    for (const plane of this.gizmoPlanes(handles)) drawPlaneHandle(ctx, plane);
    for (const hnd of handles.sort(
      (a, b) => Number(a.endOn) - Number(b.endOn),
    )) {
      const [x0, y0] = hnd.origin,
        [x1, y1] = hnd.tip;
      const length = Math.hypot(x1 - x0, y1 - y0);
      const ux = length > 1e-8 ? (x1 - x0) / length : 0,
        uy = length > 1e-8 ? (y1 - y0) / length : 0;
      const color = ["#ff667d", "#69e68c", "#78adff"][hnd.axis];
      ctx.save();
      ctx.lineCap = "round";
      if (hnd.endOn) {
        // When the real world axis points into the camera it projects to a point,
        // not a 96-pixel arrow in an unrelated direction. Show an end-on handle.
        ctx.fillStyle = "#081521";
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x0, y0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x0, y0, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "bold 12px system-ui";
        ctx.strokeStyle = "#081521";
        ctx.lineWidth = 3;
        ctx.strokeText(axes[hnd.axis], x0 + 13, y0 - 13);
        ctx.fillText(axes[hnd.axis], x0 + 13, y0 - 13);
      } else {
        const start = Math.min(14, length * 0.22),
          head = Math.min(14, length * 0.28);
        ctx.strokeStyle = "#081521";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(x0 + ux * start, y0 + uy * start);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.7;
        ctx.beginPath();
        ctx.moveTo(x0 + ux * start, y0 + uy * start);
        ctx.lineTo(x1 - ux * head * 0.5, y1 - uy * head * 0.5);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(
          x1 - ux * head - uy * head * 0.5,
          y1 - uy * head + ux * head * 0.5,
        );
        ctx.lineTo(
          x1 - ux * head + uy * head * 0.5,
          y1 - uy * head - ux * head * 0.5,
        );
        ctx.closePath();
        ctx.fill();
        ctx.font = "bold 12px system-ui";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#081521";
        ctx.strokeText(axes[hnd.axis], x1 + ux * 11 - 5, y1 + uy * 11 + 4);
        ctx.fillText(axes[hnd.axis], x1 + ux * 11 - 5, y1 + uy * 11 + 4);
      }
      ctx.restore();
    }
  }
  hitTest(x, y) {
    let best = null,
      min = Infinity;
    for (const b of this.app.bodies) {
      if (b.hidden) continue;
      const p = this.positionToScreen(b.pos);
      if (!p) continue;
      const dist = Math.hypot(x - p[0], y - p[1]);
      const distanceTo = Math.max(
          (0.01 * 1e7) / this.app.settings.worldScale,
          V.norm(
            V.sub(
              b.pos.map((q) => q / this.app.settings.worldScale),
              this.cam.pos,
            ),
          ),
        ),
        worldR = this.visualRadius(b) * (b.kind === "asteroid" ? 1.22 : 1),
        radius = Math.max(
          this.app.settings.minimumPixels / 2,
          ((worldR / distanceTo) * this.canvas.clientHeight) /
            (2 * Math.tan(Math.PI / 6)),
        );
      if (dist < radius + 7 && dist < min) {
        min = dist;
        best = b;
      }
    }
    return best;
  }
  /** The gizmo is a real 3-axis orthogonal triad in world space.
     A single world-space scale is derived from camera depth, so zooming leaves
     its apparent size unchanged. Perspective foreshortening is preserved. */
  // Sve tri ru?ice su projekcije stvarnih ortogonalnih osa, zato uglovi na ekranu ne moraju biti 90?.
  gizmoHandles() {
    const body =
      this.app.selectedTransformTarget ? this.app.selectedTransformTarget() : this.app.selectedBody();
    if (!body) return [];
    const position = body.displayPos || body.pos;
    const origin = this.positionToScreen(position);
    if (!origin) return [];
    const worldScale = this.app.settings.worldScale;
    const worldPos = position.map((v) => v / worldScale);
    const forward = this.direction();
    const depth = V.dot(V.sub(worldPos, this.cam.pos), forward);
    if (depth <= 0) return [];
    const height = Math.max(1, this.canvas.clientHeight);
    const lengthWorld =
      (Math.max(1e-9, depth) * 2 * Math.tan(Math.PI / 6) * GIZMO_SIZE_3D_PX) /
      (height * ISO_FORESHORTENING);
    const km = lengthWorld * worldScale;
    return [0, 1, 2].map((axis) => {
      const tipWorld = position.slice();
      tipWorld[axis] += km;
      const projected = this.positionToScreen(tipWorld);
      const tip = projected ? projected.slice(0, 2) : origin.slice(0, 2);
      const length = Math.hypot(tip[0] - origin[0], tip[1] - origin[1]);
      return { axis, position, origin: origin.slice(0, 2), tip, km, endOn: length < 16 };
    });
  }
  gizmoPlanes(handles) {
    if (!handles.length) return [];
    const { position, km } = handles[0];
    return [[0, 1], [0, 2], [1, 2]].map(axes =>
      planeHandle(position, km, axes, point => this.positionToScreen(point))
    ).filter(Boolean);
  }
  gizmoHit(x, y) {
    const handles = this.gizmoHandles();
    const plane = this.gizmoPlanes(handles).reverse().find(p => insidePlaneHandle(p, x, y));
    if (plane) return plane;
    let best = null,
      bestD = 15;
    for (const h of handles) {
      if (h.endOn) {
        const d = Math.hypot(x - h.origin[0], y - h.origin[1]);
        if (d < 11 && d < bestD) {
          bestD = d;
          best = h;
        }
        continue;
      }
      const vx = h.tip[0] - h.origin[0],
        vy = h.tip[1] - h.origin[1],
        len = vx * vx + vy * vy;
      if (len < 1) continue;
      const t = Math.max(
        0,
        Math.min(1, ((x - h.origin[0]) * vx + (y - h.origin[1]) * vy) / len),
      );
      const d = Math.hypot(x - h.origin[0] - t * vx, y - h.origin[1] - t * vy);
      if (d < bestD && t > 0.2) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }
}
