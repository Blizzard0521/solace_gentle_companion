// orb.js – the calm animated orb.
// STANDARD API: WebGL 1.0 (the browser version of OpenGL ES 2.0).
// The GPU runs a small "fragment shader" program once per pixel, every frame,
// to paint a soft radial gradient. JavaScript only sends it a few numbers
// ("uniforms") such as time, size and brightness.
// Fallback: if WebGL is missing or the user prefers reduced motion,
// a static CSS circle (#orb-fallback) is shown instead.

// ---- Vertex shader: just positions a rectangle that covers the whole canvas ----
const VERTEX_SHADER = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

// ---- Fragment shader: decides the colour of every pixel (GLSL ES 1.00) ----
const FRAGMENT_SHADER = `
precision mediump float;
uniform vec2  u_res;     // canvas size in pixels
uniform float u_time;    // seconds since start
uniform float u_scale;   // orb radius multiplier (breathing / pulsing)
uniform float u_glow;    // 0..1 brightness
uniform float u_ring;    // 0..1 opacity of the "listening" ring
uniform float u_motion;  // 0..1 amount of shimmer

const vec3 PRIMARY = vec3(0.247, 0.435, 0.408);  // #3F6F68
const vec3 SOFT    = vec3(0.886, 0.929, 0.914);  // #E2EDE9

// Layer colour "top" over "bottom" (premultiplied alpha)
vec4 over(vec4 top, vec4 bottom) { return top + bottom * (1.0 - top.a); }

void main() {
  // Pixel position with (0,0) at the centre and the edge at distance 1
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / (0.5 * u_res.y);
  float d = length(uv);
  float r = 0.72 * u_scale;

  // Orb body: solid inside, soft edge
  float body = 1.0 - smoothstep(r * 0.85, r, d);
  vec3 col = mix(SOFT, PRIMARY, smoothstep(0.0, r, d));        // light centre -> green edge
  col = mix(col, vec3(1.0), u_glow * 0.35 * max(1.0 - d / r, 0.0)); // brighter centre
  col += u_motion * 0.03 * sin(u_time * 0.8 + uv.x * 3.0 + uv.y * 2.0); // slow shimmer

  // Soft halo outside the body, stronger when glowing
  float halo = exp(-12.0 * max(d - r, 0.0)) * (1.0 - body) * (0.2 + 0.35 * u_glow);

  // Thin ring used while listening
  float ring = u_ring * (1.0 - smoothstep(0.0, 0.025, abs(d - (r + 0.12))));

  vec4 result = over(vec4(col * body, body),
                over(vec4(PRIMARY * ring, ring),
                     vec4(PRIMARY * halo, halo)));
  gl_FragColor = result;
}
`;

// Target look for each state. The current values glide towards these.
const TARGETS = {
  idle:      { glow: 0.15, ring: 0, motion: 1 },
  speaking:  { glow: 0.85, ring: 0, motion: 1 },
  listening: { glow: 0.35, ring: 1, motion: 0 },
  static:    { glow: 0.0,  ring: 0, motion: 0 },  // "voice not available"
};

// Compile one shader; throw a readable error if the GLSL is wrong
function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

// Build the orb. Returns a small object (like a Python class instance)
// with setState(name) and pulse().
export function createOrb(canvas, fallback, { forceStatic = false } = {}) {
  let stateName = 'idle';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Fallback: show the static CSS circle; its look follows data-state
  const useFallback = (reason) => {
    console.info('Orb: using static fallback –', reason);
    canvas.hidden = true;
    fallback.hidden = false;
    fallback.dataset.state = stateName;
  };

  // Try to get a WebGL context ("null" means the device/browser can't do it)
  const gl = (forceStatic || reducedMotion) ? null : canvas.getContext('webgl');
  if (!gl) {
    useFallback(forceStatic ? '?static in URL' : reducedMotion ? 'prefers-reduced-motion' : 'WebGL unavailable');
    return {
      usingWebGL: false,
      setState(name) { stateName = name; fallback.dataset.state = name; },
      pulse() {},
    };
  }

  // ---- One-time GPU set-up ----
  canvas.hidden = false;
  fallback.hidden = true;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);        // sharp on phones
  canvas.width = canvas.height = Math.round(220 * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  gl.useProgram(program);

  // Two triangles covering the canvas (x,y corners from -1 to 1)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  // Where each uniform lives on the GPU (like looking up dict keys once)
  const u = {};
  for (const name of ['u_res', 'u_time', 'u_scale', 'u_glow', 'u_ring', 'u_motion']) {
    u[name] = gl.getUniformLocation(program, name);
  }
  gl.uniform2f(u.u_res, canvas.width, canvas.height);

  // If the GPU resets (rare, e.g. driver crash), fall back instead of showing a blank box
  let running = true;
  canvas.addEventListener('webglcontextlost', () => { running = false; useFallback('WebGL context lost'); });

  // ---- Animation state ----
  const current = { glow: 0.15, ring: 0, motion: 1, scale: 0.92 };
  let kick = 0;            // extra size from a speech boundary event; decays quickly
  let lastTime = performance.now();

  // Move value a little closer to target each frame (smooth, calm transitions)
  const approach = (value, target, dt, speed = 4) => value + (target - value) * Math.min(1, dt * speed);

  function frame(now) {
    if (!running) return;
    const dt = (now - lastTime) / 1000;   // seconds since the last frame
    lastTime = now;
    const t = now / 1000;
    const target = TARGETS[stateName];

    // Target size depends on the state
    let scale;
    if (stateName === 'idle') {
      scale = 0.92 + 0.04 * Math.sin((2 * Math.PI * t) / 5);   // one breath every 5 s
    } else if (stateName === 'speaking') {
      // We can't analyse the speech audio, so: gentle sine + a kick on each word
      scale = 0.95 + 0.025 * Math.sin(2 * Math.PI * 1.5 * t) + 0.06 * kick;
    } else {
      scale = 0.94;                                            // listening/static: still
    }
    kick *= Math.exp(-dt * 6);                                 // kick fades in ~0.3 s

    current.scale = approach(current.scale, scale, dt, 8);
    for (const key of ['glow', 'ring', 'motion']) {
      current[key] = approach(current[key], target[key], dt);
    }

    // Send the numbers to the GPU and draw the two triangles (6 vertices)
    gl.uniform1f(u.u_time, t);
    gl.uniform1f(u.u_scale, current.scale);
    gl.uniform1f(u.u_glow, current.glow);
    gl.uniform1f(u.u_ring, current.ring);
    gl.uniform1f(u.u_motion, current.motion);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Ask the browser to call frame() again before the next screen refresh (~60 fps).
    // Browsers pause this automatically when the tab is hidden, saving battery.
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    usingWebGL: true,
    setState(name) {
      if (!(name in TARGETS)) throw new Error(`Unknown orb state: ${name}`);
      stateName = name;
      fallback.dataset.state = name;   // keep in sync in case we fall back later
    },
    // Called on every spoken word (speech "boundary" event) in Step 3
    pulse() { kick = 1; },
  };
}
