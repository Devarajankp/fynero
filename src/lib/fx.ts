/**
 * The one WebGL effect: a holographic line that crosses the card you just popped out. No 3D library.
 * It is decoration. If WebGL is missing or the shader fails, startShine returns null and the card looks
 * exactly as it does without it.
 */

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

/** `px` is in CSS pixels from the top left. Colours go out premultiplied. */
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_res; uniform float u_dpr; uniform float u_t;
void main() {
  vec2 px = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_dpr, uv = px / (u_res / u_dpr);
  float k = clamp(u_t / 1.3, 0.0, 1.0);
  float band = uv.x + uv.y * 0.45 - (k * 2.3 - 0.4);
  vec3 hue = 0.5 + 0.5 * cos(6.2832 * (uv.x * 1.2 + uv.y * 0.7 + vec3(0.0, 0.33, 0.67)));
  float fine = 0.72 + 0.28 * sin(px.x * 1.7 - px.y * 1.2 + 3.0 * sin(px.y * 0.16));
  float al = exp(-band * band * 38.0) * 0.46 * fine * (1.0 - smoothstep(0.85, 1.0, k));
  vec3 col = mix(vec3(1.0), hue, 0.62);
  gl_FragColor = vec4(col * al, al);
}`;

const SECONDS = 1.3;

let supported: boolean | null = null;
export function fxSupported(): boolean {
  if (supported !== null) return supported;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    supported = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { supported = false; }
  return supported;
}

/** The one place that decides whether effects may run. "Reduce motion" (app or phone) always wins. */
export function fxAllowed(s: { fx: boolean; reduceMotion: boolean }, systemReducesMotion: boolean): boolean {
  return s.fx && !s.reduceMotion && !systemReducesMotion;
}

/** Draws one sweep inside `host` after `delay` seconds. Returns a function that removes it. */
export function startShine(host: HTMLElement, delay: number): (() => void) | null {
  if (!fxSupported()) return null;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram()!;
  if (vs && fs) { gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog); }
  if (!vs || !fs || !gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(prog, 'u_res'), uDpr = gl.getUniformLocation(prog, 'u_dpr'), uT = gl.getUniformLocation(prog, 'u_t');

  host.appendChild(canvas);
  let raf = 0, start = 0, dead = false;

  const frame = (now: number) => {
    if (dead) return;
    if (!start) start = now + delay * 1000;
    const t = (now - start) / 1000;
    if (t >= 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.round(host.offsetWidth * dpr), h = Math.round(host.offsetHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uT, Math.min(t, SECONDS));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (t < SECONDS) raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener('webglcontextlost', stop);
    canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  canvas.addEventListener('webglcontextlost', stop);
  raf = requestAnimationFrame(frame);
  return stop;
}
