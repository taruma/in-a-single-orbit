/**
 * WebGL2 port of master49/lighting.js + finish.py Phase 2 lutyuv midtone lift.
 * Replaces 9x CPU getImageData readbacks and 6x Canvas2D blurs with GPU fragment shaders
 * for real-time 24fps playback in `hyperframes play` / `preview` and fast renders.
 */
(function () {
  "use strict";

  const VERT_SRC = `#version 300 es
  in vec2 aPos;
  out vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }`;

  const EXTRACT_SRC = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uBase;
  uniform sampler2D uMask;
  uniform sampler2D uBeam;
  uniform int uMode; // 0 = emit, 1 = panel, 2 = rays
  out vec4 fragColor;
  void main() {
    vec4 base = texture(uBase, vUv);
    if (uMode == 0) {
      float l = 0.23 * base.r + 0.66 * base.g + 0.11 * base.b;
      float k = max(0.0, (l - (137.0 / 255.0)) / (118.0 / 255.0));
      fragColor = vec4(base.rgb * k, 1.0);
    } else if (uMode == 1) {
      float a = texture(uMask, vUv).a;
      fragColor = vec4(base.rgb * a, 1.0);
    } else {
      vec4 b = texture(uBeam, vUv);
      fragColor = vec4(b.rgb, b.a * b.b);
    }
  }`;

  const BLUR_SRC = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uTex;
  uniform vec2 uDir;      // (1/w, 0) or (0, 1/h)
  uniform float uSigma;
  uniform int uRadius;
  out vec4 fragColor;
  void main() {
    vec4 sum = vec4(0.0);
    float wSum = 0.0;
    float inv2s2 = 0.5 / max(0.0001, uSigma * uSigma);
    // Use 2-sample paired linear tap when radius is large (>24) to stay fast & smooth.
    if (uRadius > 24) {
      for (int i = -64; i <= 64; i += 2) {
        if (i < -uRadius || i > uRadius) continue;
        float fi = float(i);
        float w0 = exp(-fi * fi * inv2s2);
        float w1 = (i + 1 <= uRadius) ? exp(-(fi + 1.0) * (fi + 1.0) * inv2s2) : 0.0;
        float w = w0 + w1;
        float offset = (w > 0.0) ? (fi * w0 + (fi + 1.0) * w1) / w : fi;
        sum += texture(uTex, vUv + uDir * offset) * w;
        wSum += w;
      }
    } else {
      for (int i = -24; i <= 24; i++) {
        if (i < -uRadius || i > uRadius) continue;
        float fi = float(i);
        float w = exp(-fi * fi * inv2s2);
        sum += texture(uTex, vUv + uDir * fi) * w;
        wSum += w;
      }
    }
    fragColor = sum / max(0.0001, wSum);
  }`;

  const COMPOSITE_SRC = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uBase;
  uniform sampler2D uMask;
  uniform sampler2D uSoft;
  uniform sampler2D uHalo;
  uniform sampler2D uBroad;
  uniform sampler2D uSpill;
  uniform sampler2D uGlow;
  uniform sampler2D uMist;

  uniform vec2 uSize;
  uniform float uCel;
  uniform float uWeight;
  uniform float uStrength;
  uniform uint uFrameSeed;
  uniform float uBlurScale;
  uniform int uApplyLift;
  uniform float uLiftStrength;
  uniform float uLiftPower;

  out vec4 fragColor;

  uint lcg(uint s) {
    return s * 1664525u + 1013904223u;
  }

  void main() {
    vec4 base = texture(uBase, vUv);
    vec4 mask = texture(uMask, vUv);
    vec4 soft = texture(uSoft, vUv);
    vec4 halo = texture(uHalo, vUv);
    vec4 broad = texture(uBroad, vUv);
    vec4 spill = texture(uSpill, vUv);
    float glowA = texture(uGlow, vUv).a;
    float mistA = texture(uMist, vUv).a;

    // Match master49/lighting.js top-down coordinate system:
    // py = 0 (top) -> y = -1; py = H-1 (bottom) -> y = +1.
    float px = vUv.x * uSize.x;
    float py = (1.0 - vUv.y) * uSize.y;
    float x = (px - 0.5 * uSize.x) / (0.5 * uSize.x);
    float y = py / (0.5 * uSize.y) - 1.0;
    float r = x * x + y * y;

    float m = mask.a;
    float far = mask.r;
    float def = m * far * mix(0.39, 0.73, uCel) * uBlurScale;

    // 3-sample triangular grain matching master49/lighting.js LCG amplitude.
    uint seed = uFrameSeed ^ (uint(px) * 747796405u + uint(py) * 2891336453u);
    float n = 0.0;
    seed = lcg(seed); n += float(seed) / 4294967296.0 - 0.5;
    seed = lcg(seed); n += float(seed) / 4294967296.0 - 0.5;
    seed = lcg(seed); n += float(seed) / 4294967296.0 - 0.5;

    float lum = (base.r + base.g * 2.0 + base.b) * 0.25;
    float shadow = (1.0 - lum) * (1.0 - lum);
    float air = exp(-2.8 * pow(y + 0.18 - 0.36 * x, 2.0) - 1.25 * x * x) * uStrength;

    vec3 shade = vec3(mix(0.0, 1.0, uCel), mix(3.0, 8.0, uCel), mix(5.0, 21.0, uCel)) / 255.0;
    vec3 warm = vec3(12.0, mix(5.0, 3.0, uCel), mix(-4.0, -5.0, uCel)) / 255.0;
    vec3 haze = vec3(mix(3.0, 10.0, uCel), mix(4.0, 20.0, uCel), mix(5.0, 36.0, uCel)) / 255.0;
    vec3 fog = vec3(mix(6.0, 11.0, uCel), mix(7.0, 17.0, uCel), mix(8.0, 26.0, uCel)) / 255.0;

    float contrast = mix(1.055, 1.095, uCel);
    float pivot = 112.0 / 255.0;
    float vig = 1.0 - mix(0.092, 0.166, uCel) * min(1.5, r * r * 0.58) * (1.0 - 0.68 * m);

    vec3 v = mix(base.rgb, soft.rgb, def);
    v = (v - pivot) * contrast + pivot + shade * shadow + warm * (lum * lum);
    v *= vig;

    vec3 rayCol = vec3(0.5, 0.78, 1.0);
    float rayAmt = glowA * mix(0.19, 0.48, uCel) + mistA * mix(0.14, 0.51, uCel);

    vec3 b = halo.rgb * mix(0.225, 0.41, uCel) + broad.rgb * mix(0.09, 0.29, uCel);
    b += spill.rgb * (1.0 - m) * mix(0.24, 0.48, uCel);
    b += rayCol * rayAmt;
    b += air * haze * (1.0 - 0.8 * m);
    b += far * m * fog;

    float grainAmp = mix(3.5, 4.6, uCel) / 255.0;
    vec3 lit = v + b * (1.0 - max(vec3(0.0), v)) * uStrength + n * grainAmp;
    vec3 outRgb = clamp(mix(base.rgb, lit, uWeight), 0.0, 1.0);

    // Exact equivalent of FFmpeg finish.py lutyuv midtone lift on frames 674..838.
    if (uApplyLift == 1) {
      float Y = 16.0 + 65.481 * outRgb.r + 128.553 * outRgb.g + 24.966 * outRgb.b;
      float yn = clamp((Y - 16.0) / 219.0, 0.0, 1.0);
      float dY = uLiftStrength * pow(max(0.0, sin(3.14159265359 * yn)), uLiftPower);
      outRgb = clamp(outRgb + vec3(dY / 219.0), 0.0, 1.0);
    }

    fragColor = vec4(outRgb, 1.0);
  }`;

  function easeAt(idx, a, b) {
    const x = Math.max(0, Math.min(1, (idx - a) / (b - a)));
    return x * x * (3 - 2 * x);
  }

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(`WebGL2 shader compile error: ${msg}`);
    }
    return s;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const prog = gl.createProgram();
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const msg = gl.getProgramInfoLog(prog);
      throw new Error(`WebGL2 program link error: ${msg}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  function createTarget(gl, w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  function createInputTex(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function create(width, height, targetCanvas) {
    const canvas = targetCanvas || document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new Error("WebGL2 unavailable");
    }

    const extractProg = createProgram(gl, VERT_SRC, EXTRACT_SRC);
    const blurProg = createProgram(gl, VERT_SRC, BLUR_SRC);
    const compProg = createProgram(gl, VERT_SRC, COMPOSITE_SRC);

    // Fullscreen quad
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const loc = gl.getAttribLocation(compProg, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    // Input textures
    const baseTex = createInputTex(gl);
    const maskTex = createInputTex(gl);
    const beamTex = createInputTex(gl);

    // Multi-resolution FBO pyramid
    const w2 = Math.max(1, Math.round(width / 2));
    const h2 = Math.max(1, Math.round(height / 2));
    const w4 = Math.max(1, Math.round(width / 4));
    const h4 = Math.max(1, Math.round(height / 4));
    const w8 = Math.max(1, Math.round(width / 8));
    const h8 = Math.max(1, Math.round(height / 8));

    const soft = createTarget(gl, width, height);
    const temp1 = createTarget(gl, width, height);

    const emit2 = createTarget(gl, w2, h2);
    const halo = createTarget(gl, w2, h2);
    const rays2 = createTarget(gl, w2, h2);
    const glow = createTarget(gl, w2, h2);
    const mist = createTarget(gl, w2, h2);
    const temp2 = createTarget(gl, w2, h2);

    const panel4 = createTarget(gl, w4, h4);
    const spill = createTarget(gl, w4, h4);
    const temp4 = createTarget(gl, w4, h4);

    const emit8 = createTarget(gl, w8, h8);
    const broad = createTarget(gl, w8, h8);
    const temp8 = createTarget(gl, w8, h8);

    const scale = width / 1280;

    function upload(tex, sourceCanvas) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    }

    function bindTex(unit, tex, prog, name) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(prog, name), unit);
    }

    function drawPass(target) {
      if (target) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.viewport(0, 0, target.w, target.h);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function extract(mode, target) {
      gl.useProgram(extractProg);
      bindTex(0, baseTex, extractProg, "uBase");
      bindTex(1, maskTex, extractProg, "uMask");
      bindTex(2, beamTex, extractProg, "uBeam");
      gl.uniform1i(gl.getUniformLocation(extractProg, "uMode"), mode);
      drawPass(target);
    }

    function blur(srcTex, tempTarget, dstTarget, sigma, radius) {
      gl.useProgram(blurProg);
      gl.uniform1f(gl.getUniformLocation(blurProg, "uSigma"), sigma);
      gl.uniform1i(gl.getUniformLocation(blurProg, "uRadius"), radius);
      // Horizontal
      bindTex(0, srcTex, blurProg, "uTex");
      gl.uniform2f(gl.getUniformLocation(blurProg, "uDir"), 1 / tempTarget.w, 0);
      drawPass(tempTarget);
      // Vertical
      bindTex(0, tempTarget.tex, blurProg, "uTex");
      gl.uniform2f(gl.getUniformLocation(blurProg, "uDir"), 0, 1 / dstTarget.h);
      drawPass(dstTarget);
    }

    // The base already contains the color panels. travel.js supplies depth and beams separately.
    // When changing the gallery lift or focus timing, compare the curves in lighting-cpu.js at the same frame.
    function apply(dstCtx, baseCanvas, maskCanvas, beamCanvas, idx, opts = {}) {
      gl.bindVertexArray(vao);
      upload(baseTex, baseCanvas);
      upload(maskTex, maskCanvas);
      upload(beamTex, beamCanvas);

      // Extract passes into appropriately scaled buffers
      extract(0, emit2);
      extract(0, emit8);
      extract(1, panel4);
      extract(2, rays2);

      // Gaussian blurs (sigma scaled cleanly to each buffer's resolution and output width)
      blur(baseTex, temp1, soft, 1.55 * scale, Math.max(2, Math.round(4.65 * scale)));
      blur(emit2.tex, temp2, halo, 6.5 * scale, Math.min(24, Math.max(4, Math.round(19.5 * scale))));
      blur(emit8.tex, temp8, broad, 10.0 * scale, Math.min(32, Math.max(6, Math.round(28 * scale))));
      blur(panel4.tex, temp4, spill, 8.0 * scale, Math.min(24, Math.max(4, Math.round(24 * scale))));
      blur(rays2.tex, temp2, glow, 2.5 * scale, Math.min(16, Math.max(2, Math.round(7.5 * scale))));
      blur(rays2.tex, temp2, mist, 11.5 * scale, Math.min(36, Math.max(6, Math.round(32 * scale))));

      const cel =
        0.15 * easeAt(idx, 48, 216) +
        0.22 * easeAt(idx, 216, 500) +
        0.21 * easeAt(idx, 500, 665) -
        0.08 * easeAt(idx, 674, 760);
      const blurScale = 1 - easeAt(idx, 674, 690);
      const weight = 1 - easeAt(idx, 800, 839);
      const strength =
        0.84 +
        0.06 * easeAt(idx, 48, 120) +
        0.2 * easeAt(idx, 120, 216) -
        0.32 * easeAt(idx, 216, 432) +
        0.25 * easeAt(idx, 432, 600) -
        0.05 * easeAt(idx, 674, 760);

      const liftCfg = opts.liftConfig || { startFrame: 674, endFrame: 838, strength: 10, power: 1.25 };
      const applyLift = opts.phase2Lift !== false && idx >= liftCfg.startFrame && idx <= liftCfg.endFrame;

      gl.useProgram(compProg);
      bindTex(0, baseTex, compProg, "uBase");
      bindTex(1, maskTex, compProg, "uMask");
      bindTex(2, soft.tex, compProg, "uSoft");
      bindTex(3, halo.tex, compProg, "uHalo");
      bindTex(4, broad.tex, compProg, "uBroad");
      bindTex(5, spill.tex, compProg, "uSpill");
      bindTex(6, glow.tex, compProg, "uGlow");
      bindTex(7, mist.tex, compProg, "uMist");

      gl.uniform2f(gl.getUniformLocation(compProg, "uSize"), width, height);
      gl.uniform1f(gl.getUniformLocation(compProg, "uCel"), cel);
      gl.uniform1f(gl.getUniformLocation(compProg, "uWeight"), weight);
      gl.uniform1f(gl.getUniformLocation(compProg, "uStrength"), strength);
      gl.uniform1ui(gl.getUniformLocation(compProg, "uFrameSeed"), (481 + idx * 733) >>> 0);
      gl.uniform1f(gl.getUniformLocation(compProg, "uBlurScale"), blurScale);
      gl.uniform1i(gl.getUniformLocation(compProg, "uApplyLift"), applyLift ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(compProg, "uLiftStrength"), liftCfg.strength);
      gl.uniform1f(gl.getUniformLocation(compProg, "uLiftPower"), liftCfg.power);

      drawPass(null);
      if (dstCtx) {
        dstCtx.drawImage(canvas, 0, 0);
      } else {
        gl.flush();
      }
    }

    return { apply, canvas, gl };
  }

  window.RecapLightingGL = { create };
})();
