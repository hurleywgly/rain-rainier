'use client';

import { useEffect, useRef, useState } from 'react';
import type { LivingPlateSpec } from '@/lib/living-plate-config';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';

interface LivingPlateProps {
  spec: LivingPlateSpec;
  src: string;
  className?: string;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Single lightweight fragment shader operating directly on the photograph's pixels
// via region masks (sky, water, snowfields, wet surfaces). Every oscillator uses exact
// integer multiples of u_phase (0..2*PI) so frame 0 == frame T with zero visible seam.
const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_texRes;
uniform vec2 u_focus;
uniform float u_phase;
uniform float u_mode;    // 0=rainier, 1=dry, 2=rain, 3=snow
uniform float u_variant; // 1.0 or 2.0
varying vec2 v_uv;

const float TAU = 6.28318530718;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// Compute exact object-fit: cover UV matching CSS object-position
vec2 coverUV(vec2 screenUv) {
  float viewAspect = u_res.x / max(u_res.y, 1.0);
  float texAspect = u_texRes.x / max(u_texRes.y, 1.0);
  vec2 scale = vec2(1.0);
  if (viewAspect > texAspect) {
    scale.y = texAspect / viewAspect;
  } else {
    scale.x = viewAspect / texAspect;
  }
  return (screenUv - u_focus) * scale + u_focus;
}

// Periodic soft snow layer (exact integer rows/cols wrap per loop)
float snowLayer(vec2 uv, float cols, float rows, float speedY, float swayAmp, float tNorm, float seed) {
  vec2 g = uv * vec2(cols, rows);
  g.y -= tNorm * speedY;
  g.x += sin(u_phase + g.y * 0.35 + seed) * swayAmp + tNorm * 1.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  // Wrap cell IDs on exact loop periods so particles wrap seamlessly
  vec2 wid = vec2(mod(id.x, cols), mod(id.y, rows));
  float h = hash21(wid + seed);
  if (h < 0.78) return 0.0;
  vec2 offset = vec2(hash21(wid + seed + 13.7) - 0.5, hash21(wid + seed + 29.3) - 0.5) * 0.55;
  float d = length(f - offset);
  float radius = mix(0.05, 0.14, fract(h * 17.3));
  return smoothstep(radius, radius * 0.25, d) * mix(0.35, 0.9, fract(h * 31.7));
}

// Periodic fine diagonal rain streaks (exact integer wrap per loop)
float rainLayer(vec2 uv, float cols, float rows, float speedY, float tNorm, float seed) {
  vec2 slanted = vec2(uv.x + uv.y * 0.18, uv.y);
  vec2 g = slanted * vec2(cols, rows);
  g.y -= tNorm * speedY;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 wid = vec2(mod(id.x, cols), mod(id.y, rows));
  float h = hash21(wid + seed);
  if (h < 0.72) return 0.0;
  float xOff = (hash21(wid + seed + 7.1) - 0.5) * 0.65;
  float dx = abs(f.x - xOff);
  float dy = abs(f.y);
  float streak = smoothstep(0.055, 0.008, dx) * smoothstep(0.46, 0.05, dy);
  return streak * mix(0.35, 0.95, fract(h * 19.1));
}

void main() {
  float tNorm = u_phase / TAU;
  float wave = 0.5 - 0.5 * cos(u_phase);

  vec2 uv = coverUV(v_uv);
  // Subtle seamless optical breath (0.5% zoom around focal point, zero seam)
  float breath = 1.0 + 0.0055 * wave;
  uv = (uv - u_focus) / breath + u_focus;

  vec3 baseCol = texture2D(u_tex, clamp(uv, 0.001, 0.999)).rgb;
  float baseLum = luma(baseCol);
  vec3 col = baseCol;

  // ------------------------------------------------------------------
  // MODE 0: RAINIER OUT (snowfield alpenglow warming + water shimmer + sky drift)
  // ------------------------------------------------------------------
  if (u_mode < 0.5) {
    float waterMask = 0.0;
    if (u_variant < 1.5) {
      // rainier-out-1: Elliott Bay lower-right water
      waterMask = smoothstep(0.44, 0.52, uv.x) * (1.0 - smoothstep(0.84, 0.92, uv.x))
                * smoothstep(0.60, 0.68, uv.y) * (1.0 - smoothstep(0.84, 0.94, uv.y))
                * smoothstep(0.08, 0.24, baseLum) * (1.0 - smoothstep(0.58, 0.75, baseLum));
    } else {
      // rainier-out-2: Wide Elliott Bay / Puget Sound
      waterMask = smoothstep(0.53, 0.60, uv.y) * smoothstep(0.04, 0.16, baseLum);
    }

    if (waterMask > 0.001) {
      float rip = sin(uv.y * 170.0 + u_phase * 2.0 + sin(uv.x * 24.0 - u_phase)) * 0.5
                + sin(uv.y * 95.0 - u_phase * 3.0 + uv.x * 16.0) * 0.5;
      vec2 wuv = clamp(uv + vec2(rip * 0.0016 * waterMask, rip * 0.0004 * waterMask), 0.001, 0.999);
      vec3 wCol = texture2D(u_tex, wuv).rgb;
      float glint = pow(max(0.0, rip), 3.0) * smoothstep(0.22, 0.65, luma(wCol));
      col = mix(col, wCol + vec3(1.0, 0.84, 0.62) * glint * 0.065, waterMask);
    }

    // Slow upper-sky cloud & atmosphere drift
    float skyMask = (1.0 - smoothstep(0.26, 0.42, uv.y));
    float skyWave = sin(uv.x * 5.0 - u_phase + uv.y * 3.0) * 0.5 + 0.5;
    col += vec3(0.02, 0.018, 0.014) * (skyWave - 0.5) * skyMask;

    // Warm golden alpenglow breathing on Mount Rainier's sunlit snowfields
    float snowBox = (u_variant < 1.5)
      ? smoothstep(0.47, 0.56, uv.x) * (1.0 - smoothstep(0.88, 0.96, uv.x))
        * smoothstep(0.24, 0.31, uv.y) * (1.0 - smoothstep(0.46, 0.54, uv.y))
      : smoothstep(0.56, 0.62, uv.x) * (1.0 - smoothstep(0.80, 0.86, uv.x))
        * smoothstep(0.34, 0.40, uv.y) * (1.0 - smoothstep(0.48, 0.54, uv.y));
    float warmSnow = snowBox * smoothstep(0.28, 0.64, baseLum);
    col += vec3(0.11, 0.065, 0.025) * wave * warmSnow;
  }
  // ------------------------------------------------------------------
  // MODE 1: DRY (seamless dual-phase cloud drift + horizon haze + water reflection shimmer)
  // ------------------------------------------------------------------
  else if (u_mode < 1.5) {
    // High cloud advection using dual-phase blend (100% seamless loop, sky pixels only)
    float skyMask = (1.0 - smoothstep(0.36, 0.52, uv.y)) * smoothstep(0.18, 0.40, baseLum);
    if (skyMask > 0.001) {
      float f0 = fract(tNorm);
      float f1 = fract(tNorm + 0.5);
      float blend = abs(2.0 * f0 - 1.0);
      vec2 drift = vec2(-0.012, 0.0);
      vec3 c0 = texture2D(u_tex, clamp(uv + drift * (f0 - 0.5), 0.001, 0.999)).rgb;
      vec3 c1 = texture2D(u_tex, clamp(uv + drift * (f1 - 0.5), 0.001, 0.999)).rgb;
      vec3 drifted = mix(c0, c1, blend);
      float cloudLight = (sin(uv.x * 6.0 - u_phase) * 0.5 + 0.5) * 0.028;
      col = mix(col, drifted + vec3(0.85, 0.92, 0.98) * cloudLight, skyMask * 0.72);
    }

    // Faint horizon haze shift
    float hazeBand = smoothstep(0.38, 0.48, uv.y) * (1.0 - smoothstep(0.50, 0.62, uv.y));
    col = mix(col, col + vec3(0.028, 0.034, 0.04) * wave, hazeBand * 0.65);

    // Water shimmer (Lake Union Space Needle reflection in dry-2, Elliott Bay in dry-1)
    float waterMask = 0.0;
    if (u_variant > 1.5) {
      // dry-2: Lake Union glassy water (exclude dark left shoreline foliage)
      waterMask = smoothstep(0.54, 0.60, uv.y)
                * smoothstep(0.14, 0.28, baseLum)
                * smoothstep(0.16, 0.34, uv.x + (1.0 - uv.y) * 0.22);
    } else {
      // dry-1: Elliott Bay water on left-mid
      waterMask = smoothstep(0.54, 0.59, uv.y) * (1.0 - smoothstep(0.68, 0.74, uv.y))
                * (1.0 - smoothstep(0.42, 0.50, uv.x))
                * smoothstep(0.28, 0.52, baseLum);
    }

    if (waterMask > 0.001) {
      float rip = sin(uv.y * 195.0 + u_phase * 2.0 + sin(uv.x * 22.0 - u_phase)) * 0.55
                + sin(uv.y * 110.0 - u_phase * 3.0 + uv.x * 14.0) * 0.45;
      vec2 wuv = clamp(uv + vec2(rip * 0.0022 * waterMask, rip * 0.0005 * waterMask), 0.001, 0.999);
      vec3 wCol = texture2D(u_tex, wuv).rgb;
      float reflGlint = pow(max(0.0, rip), 3.0) * smoothstep(0.32, 0.72, luma(wCol));
      col = mix(col, wCol + vec3(0.95, 0.9, 0.8) * reflGlint * 0.06, waterMask);
    }
  }
  // ------------------------------------------------------------------
  // MODE 2: RAIN (wet surface / water shimmer + photographic rain cadence)
  // ------------------------------------------------------------------
  else if (u_mode < 2.5) {
    float cadence = 0.62 + 0.38 * wave;

    if (u_variant < 1.5) {
      // raining-1: Puget Sound rain-rippled water (preserve dark foreground boughs)
      float waterMask = smoothstep(0.52, 0.58, uv.y) * smoothstep(0.09, 0.22, baseLum);
      if (waterMask > 0.001) {
        float rip = sin(uv.y * 220.0 + u_phase * 3.0 + sin(uv.x * 34.0 + u_phase)) * 0.5
                  + sin(uv.x * 120.0 - u_phase * 2.0 + uv.y * 80.0) * 0.5;
        vec2 wuv = clamp(uv + vec2(rip * 0.0016 * waterMask, rip * 0.0007 * waterMask), 0.001, 0.999);
        vec3 wCol = texture2D(u_tex, wuv).rgb;
        float impact = pow(max(0.0, sin(uv.x * 150.0 + u_phase * 4.0) * sin(uv.y * 160.0 - u_phase * 3.0)), 6.0);
        col = mix(col, wCol + vec3(0.75, 0.88, 0.87) * impact * 0.08 * cadence, waterMask);
      }
      // Subtle wet specular sheen on evergreen foliage
      float wetSheen = (1.0 - waterMask) * smoothstep(0.16, 0.42, baseLum) * (1.0 - smoothstep(0.45, 0.75, baseLum));
      col += vec3(0.02, 0.032, 0.03) * wave * wetSheen;
    } else {
      // raining-2: Old-growth emerald canopy gentle breeze sway + wet needle specular shimmer
      float swayMask = smoothstep(0.34, 0.62, uv.x) * smoothstep(0.14, 0.48, baseLum);
      vec2 suv = clamp(uv + vec2(sin(u_phase + uv.y * 5.0) * 0.0011 * swayMask, 0.0), 0.001, 0.999);
      col = mix(col, texture2D(u_tex, suv).rgb, swayMask * 0.7);
      float wetHighlight = smoothstep(0.28, 0.65, baseLum);
      float glint = sin(uv.x * 55.0 + uv.y * 40.0 + u_phase * 2.0) * 0.5 + 0.5;
      col += vec3(0.04, 0.065, 0.055) * glint * wetHighlight * cadence;
    }

    // Photographic depth-attenuated rain streaks living in the misty air
    float farRain = rainLayer(uv, 62.0, 14.0, 14.0, tNorm, 1.3);
    float nearRain = rainLayer(uv, 34.0, 9.0, 18.0, tNorm, 5.7);
    float rainIntensity = (farRain * 0.075 + nearRain * 0.11) * cadence * mix(0.45, 1.15, baseLum);
    col += vec3(0.80, 0.92, 0.91) * rainIntensity;
  }
  // ------------------------------------------------------------------
  // MODE 3: SNOW (multi-depth falling snow + water/road shimmer + warm lamp breath)
  // ------------------------------------------------------------------
  else {
    if (u_variant > 1.5) {
      // snowing-2: Green Lake dark water ripple + warm park lamp glow breath
      float lakeMask = (1.0 - smoothstep(0.46, 0.58, uv.x)) * smoothstep(0.50, 0.57, uv.y)
                     * (1.0 - smoothstep(0.32, 0.52, baseLum));
      if (lakeMask > 0.001) {
        float rip = sin(uv.y * 165.0 + u_phase * 2.0 + sin(uv.x * 20.0 - u_phase));
        vec2 wuv = clamp(uv + vec2(rip * 0.0018 * lakeMask, 0.0), 0.001, 0.999);
        col = mix(col, texture2D(u_tex, wuv).rgb, lakeMask);
      }
      float lampDist = length((uv - vec2(0.77, 0.30)) * vec2(1.4, 1.0));
      float lampHalo = exp(-lampDist * lampDist * 9.0);
      col += vec3(0.08, 0.052, 0.02) * wave * lampHalo;
    } else {
      // snowing-1: Ballard wet twilight road shimmer + warm craftsman window glow
      float roadMask = smoothstep(0.68, 0.78, uv.y) * smoothstep(0.14, 0.30, uv.x)
                     * (1.0 - smoothstep(0.38, 0.62, baseLum));
      if (roadMask > 0.001) {
        float shimmer = sin(uv.x * 70.0 + u_phase * 2.0) * 0.5 + 0.5;
        col += vec3(0.032, 0.024, 0.015) * shimmer * roadMask * wave;
      }
      float warmWindow = smoothstep(0.08, 0.22, baseCol.r - baseCol.b) * smoothstep(0.36, 0.72, baseLum);
      col += vec3(0.075, 0.048, 0.015) * wave * warmWindow;
    }

    // Soft multi-depth photographic snowfall (tinted by local light)
    float sFar = snowLayer(uv, 44.0, 24.0, 4.0, 0.18, tNorm, 2.1);
    float sMid = snowLayer(uv, 26.0, 15.0, 5.0, 0.28, tNorm, 9.4);
    float sNear = snowLayer(uv, 15.0, 9.0, 6.0, 0.36, tNorm, 17.8);
    float snowAmt = sFar * 0.22 + sMid * 0.34 + sNear * 0.26;
    // Let flakes catch warm lamp/window light where the scene is warm
    float warmth = clamp((baseCol.r - baseCol.b) * 2.2, 0.0, 1.0);
    vec3 flakeTint = mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 0.91, 0.76), warmth * 0.65);
    col = mix(col, flakeTint, clamp(snowAmt, 0.0, 0.72));
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const MODE_INDEX: Record<LivingPlateSpec['mode'], number> = {
  rainier: 0,
  dry: 1,
  rain: 2,
  snow: 3,
};

const TARGET_FPS = 24;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Low-memory "Living Plate" renderer: one optimized WebP still + a single
 * 24fps WebGL region-masked fragment shader (water shimmer, snowfield warming,
 * cloud drift, wet sheen, snowfall). Auto-pauses when hidden or off-screen,
 * respects prefers-reduced-motion, and falls back smoothly to the WebP img.
 */
export function LivingPlate({ spec, src, className = '' }: LivingPlateProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [webglReady, setWebglReady] = useState(false);

  useEffect(() => {
    setWebglReady(false);
    if (reducedMotion) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const gl =
      (canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' }) as
        | WebGLRenderingContext
        | null);
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_pos');
    const uRes = gl.getUniformLocation(program, 'u_res');
    const uTexRes = gl.getUniformLocation(program, 'u_texRes');
    const uFocus = gl.getUniformLocation(program, 'u_focus');
    const uPhase = gl.getUniformLocation(program, 'u_phase');
    const uMode = gl.getUniformLocation(program, 'u_mode');
    const uVariant = gl.getUniformLocation(program, 'u_variant');

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let disposed = false;
    let inView = true;
    let texLoaded = false;
    let texW = 1376;
    let texH = 768;
    let rafId = 0;
    let lastDraw = 0;
    const startTime = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.min(1920, Math.round(rect.width * dpr)));
      const h = Math.max(1, Math.min(1200, Math.round(rect.height * dpr)));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const draw = (now: number) => {
      if (disposed || !texLoaded) return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);

      const elapsedSec = (now - startTime) * 0.001;
      const phase = ((elapsedSec % spec.loopSec) / spec.loopSec) * Math.PI * 2;

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uTexRes, texW, texH);
      gl.uniform2f(uFocus, spec.focus[0], spec.focus[1]);
      gl.uniform1f(uPhase, phase);
      gl.uniform1f(uMode, MODE_INDEX[spec.mode]);
      gl.uniform1f(uVariant, spec.variant);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const tick = (now: number) => {
      if (disposed) return;
      if (inView && document.visibilityState === 'visible') {
        if (now - lastDraw >= FRAME_INTERVAL_MS) {
          lastDraw = now;
          draw(now);
        }
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const resumeIfActive = () => {
      if (!disposed && texLoaded && inView && document.visibilityState === 'visible' && !rafId) {
        lastDraw = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      texW = img.naturalWidth || 1376;
      texH = img.naturalHeight || 768;
      try {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        texLoaded = true;
        resize();
        draw(performance.now());
        setWebglReady(true);
        resumeIfActive();
      } catch {
        // Fallback smoothly to static/CSS poster if texture upload is blocked
      }
    };
    img.src = src;

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some(e => e.isIntersecting);
        if (inView) {
          resumeIfActive();
        } else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        resumeIfActive();
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    const onResize = () => {
      resize();
      if (texLoaded) draw(performance.now());
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      if (rafId) window.cancelAnimationFrame(rafId);
      gl.deleteTexture(texture);
      gl.deleteBuffer(posBuffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [spec, src, reducedMotion]);

  const objectPosition = `${Math.round(spec.focus[0] * 100)}% ${Math.round(spec.focus[1] * 100)}%`;

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden ${className}`}>
      {/* Immediate first-paint WebP still — also serves reduced-motion and WebGL fallback */}
      <img
        src={src}
        alt=""
        fetchPriority="high"
        decoding="async"
        className={`absolute inset-0 w-full h-full object-cover ${
          !reducedMotion && !webglReady ? 'animate-poster-drift' : ''
        }`}
        style={{ objectPosition }}
      />
      {!reducedMotion && (
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full transition-opacity duration-500 ${
            webglReady ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
