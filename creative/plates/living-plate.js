/**
 * Standalone Living Plate engine for creative/plates/index.html.
 *
 * - Runs a single 24fps WebGL region-masked fragment shader directly on one WebP texture
 *   (water shimmer, snowfield warming, high cloud advection, rain cadence, depth snowfall).
 * - Automatically pauses via IntersectionObserver when off-screen and visibilitychange when hidden.
 * - Falls back seamlessly to subtle periodic CSS scene breathing when opened via file://
 *   (where browsers block WebGL texImage2D on local images) or when prefers-reduced-motion is set.
 */
(function initLivingPlates() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;

  const VERT = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      v_uv.y = 1.0 - v_uv.y;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FRAG = `
    precision mediump float;
    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform vec2 u_texRes;
    uniform vec2 u_focus;
    uniform float u_phase;
    uniform float u_mode;
    uniform float u_variant;
    varying vec2 v_uv;
    const float TAU = 6.28318530718;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    vec2 coverUV(vec2 s) {
      float va = u_res.x / max(u_res.y, 1.0);
      float ta = u_texRes.x / max(u_texRes.y, 1.0);
      vec2 sc = va > ta ? vec2(1.0, ta / va) : vec2(va / ta, 1.0);
      return (s - u_focus) * sc + u_focus;
    }

    float snowLayer(vec2 uv, float cols, float rows, float speedY, float swayAmp, float tNorm, float seed) {
      vec2 g = uv * vec2(cols, rows);
      g.y -= tNorm * speedY;
      g.x += sin(u_phase + g.y * 0.35 + seed) * swayAmp + tNorm * 1.0;
      vec2 id = floor(g);
      vec2 f = fract(g) - 0.5;
      vec2 wid = vec2(mod(id.x, cols), mod(id.y, rows));
      float h = hash21(wid + seed);
      if (h < 0.78) return 0.0;
      vec2 off = vec2(hash21(wid + seed + 13.7) - 0.5, hash21(wid + seed + 29.3) - 0.5) * 0.55;
      float d = length(f - off);
      float r = mix(0.05, 0.14, fract(h * 17.3));
      return smoothstep(r, r * 0.25, d) * mix(0.35, 0.9, fract(h * 31.7));
    }

    float rainLayer(vec2 uv, float cols, float rows, float speedY, float tNorm, float seed) {
      vec2 sl = vec2(uv.x + uv.y * 0.18, uv.y);
      vec2 g = sl * vec2(cols, rows);
      g.y -= tNorm * speedY;
      vec2 id = floor(g);
      vec2 f = fract(g) - 0.5;
      vec2 wid = vec2(mod(id.x, cols), mod(id.y, rows));
      float h = hash21(wid + seed);
      if (h < 0.72) return 0.0;
      float xOff = (hash21(wid + seed + 7.1) - 0.5) * 0.65;
      return smoothstep(0.055, 0.008, abs(f.x - xOff))
           * smoothstep(0.46, 0.05, abs(f.y))
           * mix(0.35, 0.95, fract(h * 19.1));
    }

    void main() {
      float tNorm = u_phase / TAU;
      float wave = 0.5 - 0.5 * cos(u_phase);
      vec2 uv = coverUV(v_uv);
      uv = (uv - u_focus) / (1.0 + 0.0055 * wave) + u_focus;
      vec3 baseCol = texture2D(u_tex, clamp(uv, 0.001, 0.999)).rgb;
      float baseLum = luma(baseCol);
      vec3 col = baseCol;

      if (u_mode < 0.5) {
        float waterMask = (u_variant < 1.5)
          ? smoothstep(0.44, 0.52, uv.x) * (1.0 - smoothstep(0.84, 0.92, uv.x))
            * smoothstep(0.60, 0.68, uv.y) * (1.0 - smoothstep(0.84, 0.94, uv.y))
            * smoothstep(0.08, 0.24, baseLum) * (1.0 - smoothstep(0.58, 0.75, baseLum))
          : smoothstep(0.53, 0.60, uv.y) * smoothstep(0.04, 0.16, baseLum);
        if (waterMask > 0.001) {
          float rip = sin(uv.y * 170.0 + u_phase * 2.0 + sin(uv.x * 24.0 - u_phase)) * 0.5
                    + sin(uv.y * 95.0 - u_phase * 3.0 + uv.x * 16.0) * 0.5;
          vec3 wCol = texture2D(u_tex, clamp(uv + vec2(rip * 0.0016 * waterMask, rip * 0.0004 * waterMask), 0.001, 0.999)).rgb;
          float glint = pow(max(0.0, rip), 3.0) * smoothstep(0.22, 0.65, luma(wCol));
          col = mix(col, wCol + vec3(1.0, 0.84, 0.62) * glint * 0.065, waterMask);
        }
        float skyMask = 1.0 - smoothstep(0.26, 0.42, uv.y);
        col += vec3(0.02, 0.018, 0.014) * ((sin(uv.x * 5.0 - u_phase + uv.y * 3.0) * 0.5 + 0.5) - 0.5) * skyMask;
        float snowBox = (u_variant < 1.5)
          ? smoothstep(0.47, 0.56, uv.x) * (1.0 - smoothstep(0.88, 0.96, uv.x))
            * smoothstep(0.24, 0.31, uv.y) * (1.0 - smoothstep(0.46, 0.54, uv.y))
          : smoothstep(0.56, 0.62, uv.x) * (1.0 - smoothstep(0.80, 0.86, uv.x))
            * smoothstep(0.34, 0.40, uv.y) * (1.0 - smoothstep(0.48, 0.54, uv.y));
        col += vec3(0.11, 0.065, 0.025) * wave * snowBox * smoothstep(0.28, 0.64, baseLum);
      } else if (u_mode < 1.5) {
        float skyMask = (1.0 - smoothstep(0.36, 0.52, uv.y)) * smoothstep(0.18, 0.40, baseLum);
        if (skyMask > 0.001) {
          float f0 = fract(tNorm), f1 = fract(tNorm + 0.5);
          vec3 c0 = texture2D(u_tex, clamp(uv + vec2(-0.012, 0.0) * (f0 - 0.5), 0.001, 0.999)).rgb;
          vec3 c1 = texture2D(u_tex, clamp(uv + vec2(-0.012, 0.0) * (f1 - 0.5), 0.001, 0.999)).rgb;
          float cl = (sin(uv.x * 6.0 - u_phase) * 0.5 + 0.5) * 0.028;
          col = mix(col, mix(c0, c1, abs(2.0 * f0 - 1.0)) + vec3(0.85, 0.92, 0.98) * cl, skyMask * 0.72);
        }
        float hazeBand = smoothstep(0.38, 0.48, uv.y) * (1.0 - smoothstep(0.50, 0.62, uv.y));
        col = mix(col, col + vec3(0.028, 0.034, 0.04) * wave, hazeBand * 0.65);
        float waterMask = (u_variant > 1.5)
          ? smoothstep(0.54, 0.60, uv.y) * smoothstep(0.14, 0.28, baseLum) * smoothstep(0.16, 0.34, uv.x + (1.0 - uv.y) * 0.22)
          : smoothstep(0.54, 0.59, uv.y) * (1.0 - smoothstep(0.68, 0.74, uv.y)) * (1.0 - smoothstep(0.42, 0.50, uv.x)) * smoothstep(0.28, 0.52, baseLum);
        if (waterMask > 0.001) {
          float rip = sin(uv.y * 195.0 + u_phase * 2.0 + sin(uv.x * 22.0 - u_phase)) * 0.55
                    + sin(uv.y * 110.0 - u_phase * 3.0 + uv.x * 14.0) * 0.45;
          vec3 wCol = texture2D(u_tex, clamp(uv + vec2(rip * 0.0022 * waterMask, rip * 0.0005 * waterMask), 0.001, 0.999)).rgb;
          float glint = pow(max(0.0, rip), 3.0) * smoothstep(0.32, 0.72, luma(wCol));
          col = mix(col, wCol + vec3(0.95, 0.9, 0.8) * glint * 0.06, waterMask);
        }
      } else if (u_mode < 2.5) {
        float cadence = 0.62 + 0.38 * wave;
        if (u_variant < 1.5) {
          float waterMask = smoothstep(0.52, 0.58, uv.y) * smoothstep(0.09, 0.22, baseLum);
          if (waterMask > 0.001) {
            float rip = sin(uv.y * 220.0 + u_phase * 3.0 + sin(uv.x * 34.0 + u_phase)) * 0.5
                      + sin(uv.x * 120.0 - u_phase * 2.0 + uv.y * 80.0) * 0.5;
            vec3 wCol = texture2D(u_tex, clamp(uv + vec2(rip * 0.0016 * waterMask, rip * 0.0007 * waterMask), 0.001, 0.999)).rgb;
            float imp = pow(max(0.0, sin(uv.x * 150.0 + u_phase * 4.0) * sin(uv.y * 160.0 - u_phase * 3.0)), 6.0);
            col = mix(col, wCol + vec3(0.75, 0.88, 0.87) * imp * 0.08 * cadence, waterMask);
          }
          float wetSheen = (1.0 - waterMask) * smoothstep(0.16, 0.42, baseLum) * (1.0 - smoothstep(0.45, 0.75, baseLum));
          col += vec3(0.02, 0.032, 0.03) * wave * wetSheen;
        } else {
          float sway = smoothstep(0.34, 0.62, uv.x) * smoothstep(0.14, 0.48, baseLum);
          col = mix(col, texture2D(u_tex, clamp(uv + vec2(sin(u_phase + uv.y * 5.0) * 0.0011 * sway, 0.0), 0.001, 0.999)).rgb, sway * 0.7);
          float glint = sin(uv.x * 55.0 + uv.y * 40.0 + u_phase * 2.0) * 0.5 + 0.5;
          col += vec3(0.04, 0.065, 0.055) * glint * smoothstep(0.28, 0.65, baseLum) * cadence;
        }
        float rainAmt = (rainLayer(uv, 62.0, 14.0, 14.0, tNorm, 1.3) * 0.075 + rainLayer(uv, 34.0, 9.0, 18.0, tNorm, 5.7) * 0.11)
                      * cadence * mix(0.45, 1.15, baseLum);
        col += vec3(0.80, 0.92, 0.91) * rainAmt;
      } else {
        if (u_variant > 1.5) {
          float lakeMask = (1.0 - smoothstep(0.46, 0.58, uv.x)) * smoothstep(0.50, 0.57, uv.y) * (1.0 - smoothstep(0.32, 0.52, baseLum));
          if (lakeMask > 0.001) {
            float rip = sin(uv.y * 165.0 + u_phase * 2.0 + sin(uv.x * 20.0 - u_phase));
            col = mix(col, texture2D(u_tex, clamp(uv + vec2(rip * 0.0018 * lakeMask, 0.0), 0.001, 0.999)).rgb, lakeMask);
          }
          float ld = length((uv - vec2(0.77, 0.30)) * vec2(1.4, 1.0));
          col += vec3(0.08, 0.052, 0.02) * wave * exp(-ld * ld * 9.0);
        } else {
          float road = smoothstep(0.68, 0.78, uv.y) * smoothstep(0.14, 0.30, uv.x) * (1.0 - smoothstep(0.38, 0.62, baseLum));
          col += vec3(0.032, 0.024, 0.015) * (sin(uv.x * 70.0 + u_phase * 2.0) * 0.5 + 0.5) * road * wave;
          float win = smoothstep(0.08, 0.22, baseCol.r - baseCol.b) * smoothstep(0.36, 0.72, baseLum);
          col += vec3(0.075, 0.048, 0.015) * wave * win;
        }
        float snowAmt = snowLayer(uv, 44.0, 24.0, 4.0, 0.18, tNorm, 2.1) * 0.22
                      + snowLayer(uv, 26.0, 15.0, 5.0, 0.28, tNorm, 9.4) * 0.34
                      + snowLayer(uv, 15.0, 9.0, 6.0, 0.36, tNorm, 17.8) * 0.26;
        float warmth = clamp((baseCol.r - baseCol.b) * 2.2, 0.0, 1.0);
        col = mix(col, mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 0.91, 0.76), warmth * 0.65), clamp(snowAmt, 0.0, 0.72));
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  const MODE_MAP = { rainier: 0, dry: 1, rain: 2, snow: 3 };
  const FRAME_MS = 1000 / 24;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }

  document.querySelectorAll('[data-living-plate]').forEach((container) => {
    const modeName = container.dataset.mode || 'dry';
    const variant = Number(container.dataset.variant || '1');
    const loopSec = Number(container.dataset.loop || '10');
    const focusX = Number(container.dataset.fx || '0.5');
    const focusY = Number(container.dataset.fy || '0.5');
    const imgEl = container.querySelector('img');
    if (!imgEl) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'lp-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.insertBefore(canvas, imgEl.nextSibling);

    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) {
      container.classList.add('lp-css-fallback');
      return;
    }

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      container.classList.add('lp-css-fallback');
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTexRes = gl.getUniformLocation(prog, 'u_texRes');
    const uFocus = gl.getUniformLocation(prog, 'u_focus');
    const uPhase = gl.getUniformLocation(prog, 'u_phase');
    const uMode = gl.getUniformLocation(prog, 'u_mode');
    const uVariant = gl.getUniformLocation(prog, 'u_variant');

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let ready = false;
    let inView = false;
    let raf = 0;
    let lastDraw = 0;
    let texW = 1376, texH = 768;
    const t0 = performance.now();

    function resize() {
      const r = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.min(1376, Math.round(r.width * dpr)));
      const h = Math.max(1, Math.min(768, Math.round(r.height * dpr)));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function draw(now) {
      if (!ready) return;
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      const phase = (((now - t0) * 0.001 % loopSec) / loopSec) * Math.PI * 2;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uTexRes, texW, texH);
      gl.uniform2f(uFocus, focusX, focusY);
      gl.uniform1f(uPhase, phase);
      gl.uniform1f(uMode, MODE_MAP[modeName] ?? 1);
      gl.uniform1f(uVariant, variant);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function tick(now) {
      if (!inView || document.visibilityState !== 'visible') {
        raf = 0;
        return;
      }
      if (now - lastDraw >= FRAME_MS) {
        lastDraw = now;
        draw(now);
      }
      raf = requestAnimationFrame(tick);
    }

    function kick() {
      if (ready && inView && document.visibilityState === 'visible' && !raf) {
        lastDraw = 0;
        raf = requestAnimationFrame(tick);
      }
    }

    function upload() {
      texW = imgEl.naturalWidth || 1376;
      texH = imgEl.naturalHeight || 768;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgEl);
        ready = true;
        resize();
        draw(performance.now());
        canvas.classList.add('ready');
        kick();
      } catch {
        // file:// security restriction on texImage2D — fall back cleanly to CSS breathing
        canvas.remove();
        container.classList.add('lp-css-fallback');
      }
    }

    if (imgEl.complete && imgEl.naturalWidth > 0) upload();
    else imgEl.addEventListener('load', upload, { once: true });

    const io = new IntersectionObserver((entries) => {
      inView = entries.some((e) => e.isIntersecting);
      container.classList.toggle('lp-paused', !inView);
      if (inView) kick();
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }, { threshold: 0.05 });
    io.observe(container);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') kick();
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    });
    window.addEventListener('resize', () => { resize(); if (ready) draw(performance.now()); });
  });
})();
