import { useEffect, useRef } from "react";
import vertexSrc from "./dither/vertex.glsl?raw";
import fragmentSrc from "./dither/fragment.glsl?raw";
import "./DitherBg.css";

// افکت پس‌زمینه‌ی بایر دایترینگ — پورت WebGL2 خام از دموی Three.js
// (بدون وابستگی به three؛ یک کواد فول‌اسکرین + شیدر، با موج روی کلیک)
const SHAPE_MAP = { square: 0, circle: 1, triangle: 2, diamond: 3 };
const MAX_CLICKS = 10;

// #rrggbb → [r, g, b] نرمال‌شده
function hexToRgb(hex) {
  const h = hex.replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = Number.parseInt(full, 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export default function DitherBg({
  shape = "circle",
  pixelSize = 3,
  ink = "#9c2c44",
  opacity = 0.35,
  speed = 1,
  fps = 30,
  quality,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      // پیش‌ضرب‌شده بمونه: iOS/Safari با false، کانال آلفا رو نادیده می‌گیره
      // و پیکسل‌های شفاف (که RGB رنگی دارن) کل صفحه رو یک‌دست قرمز می‌کنن.
      premultipliedAlpha: true,
      powerPreference: "low-power",
    });
    if (!gl) return undefined; // مرورگر WebGL2 نداره؛ پس‌زمینه‌ی CSS سر جاش می‌مونه

    const compile = (type, src) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn("DitherBg shader:", gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compile(gl.VERTEX_SHADER, vertexSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return undefined;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("DitherBg link:", gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return undefined;
    }

    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);

    const u = {
      color: gl.getUniformLocation(program, "uColor"),
      opacity: gl.getUniformLocation(program, "uOpacity"),
      resolution: gl.getUniformLocation(program, "uResolution"),
      time: gl.getUniformLocation(program, "uTime"),
      pixelSize: gl.getUniformLocation(program, "uPixelSize"),
      shapeType: gl.getUniformLocation(program, "uShapeType"),
      light: gl.getUniformLocation(program, "uLight"),
      clickPos: gl.getUniformLocation(program, "uClickPos[0]"),
      clickTimes: gl.getUniformLocation(program, "uClickTimes[0]"),
      pass: gl.getUniformLocation(program, "uPass"),
      feedTex: gl.getUniformLocation(program, "uFeedTex"),
      feedSize: gl.getUniformLocation(program, "uFeedSize"),
      feedCenter: gl.getUniformLocation(program, "uFeedCenter"),
    };

    // بافت کوچیک نویز (یک texel به ازای هر سلول ۸×۸) + فریم‌بافر برای پاس اول
    const feedTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, feedTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const feedFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, feedFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, feedTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let feedW = 1;
    let feedH = 1;
    let feedCx = 0;
    let feedCy = 0;
    gl.uniform1i(u.feedTex, 0);

    const [r, g, b] = hexToRgb(ink);
    gl.uniform3f(u.color, r, g, b);
    gl.uniform1f(u.opacity, opacity);
    gl.uniform1i(u.shapeType, SHAPE_MAP[shape] ?? 0);

    const clickPos = new Float32Array(MAX_CLICKS * 2).fill(-1);
    const clickTimes = new Float32Array(MAX_CLICKS);
    let clickIx = 0;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // روی گوشی DPR معمولاً ۳ـه؛ اگر بوم رو با نسبت غیرصحیح بزرگ‌نمایی کنه،
    // نقطه‌های ریزِ بایر با فیلتر دوخطی به هم می‌ریزن (مویر/لکه‌های نامنظم).
    // پس دقیقاً با پیکسل‌های دستگاه رندر می‌کنیم تا هیچ ری‌سمپلی نباشه.
    const maxDpr = 3;
    let dpr = 1;
    let raf = 0;
    let start = performance.now();
    let lastFrame = 0;
    let pausedAt = 0;

    // ---------- نور قرمز سکشنی: موقعیت با اسکرول، روی مسیر قطری نرم ----------
    // x نرمال‌شده (-۱ سمت چپ تا +۱ سمت راست)، y در فضای uv (-۰.۵ تا ۰.۵)
    let lightX = 0.78;
    let lightY = 0.28;
    let targetX = 0.78;
    let targetY = 0.28;

    let lastW = 0;
    let lastH = 0;
    let maxScroll = 1;

    // ارتفاع صفحه فقط وقتی عوض بشه دوباره خونده می‌شه؛ خوندنِ scrollHeight
    // توی هر فریم باعث layout اجباری و لگ روی گوشی می‌شد.
    const measureScroll = () => {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    };

    const updateLightTarget = () => {
      const p = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      const ang = Math.PI * p;
      targetX = Math.cos(ang) * 0.78;
      targetY = Math.cos(ang) * 0.28 + Math.sin(ang) * 0.14;
    };

    measureScroll();
    updateLightTarget();
    lightX = targetX;
    lightY = targetY;

    const resize = (force = false) => {
      const cssW = canvas.clientWidth || window.innerWidth;
      const cssH = canvas.clientHeight || window.innerHeight;
      const q = quality ?? 1;
      const nextDpr = Math.min(window.devicePixelRatio || 1, maxDpr) * q;
      // روی iOS نوار آدرس ارتفاع ویوپورت رو کم/زیاد می‌کنه (~۹۰px)؛
      // این تغییر نباید بوم رو ری‌سایز کنه، وگرنه پترن موقع اسکرول جابه‌جا می‌شه.
      if (
        !force &&
        lastW === cssW &&
        Math.abs(cssH - lastH) < 120 &&
        Math.abs(nextDpr - dpr) < 0.01
      ) {
        return;
      }
      lastW = cssW;
      lastH = cssH;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.resolution, canvas.width, canvas.height);

      const dotPx = Math.max(1, pixelSize * dpr);
      gl.uniform1f(u.pixelSize, dotPx);

      // شبکه‌ی نویز: یک texel برای هر سلول ۸×۸ نقطه
      const cellPx = 8 * dotPx;
      feedW = Math.max(1, Math.ceil(canvas.width / cellPx));
      feedH = Math.max(1, Math.ceil(canvas.height / cellPx));
      feedCx = Math.floor(feedW / 2);
      feedCy = Math.floor(feedH / 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, feedTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, feedW, feedH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.uniform2f(u.feedSize, feedW, feedH);
      gl.uniform2f(u.feedCenter, feedCx, feedCy);

      measureScroll();

      if (reduced) draw(0); // برای کاربرهای reduced-motion، فریم ثابت با ابعاد جدید
    };

    const draw = (t) => {
      gl.uniform1f(u.time, t);
      gl.uniform3f(u.light, lightX * (canvas.width / canvas.height) * 0.5, lightY, 1);
      gl.uniform2fv(u.clickPos, clickPos);
      gl.uniform1fv(u.clickTimes, clickTimes);

      // پاس ۰ — نویز و موج‌ها در رزولوشن سلولی
      // بافت نباید هم‌زمان به فریم‌بافر وصل و به سمپلر bind باشه (حلقه‌ی بازخورد)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, feedFbo);
      gl.viewport(0, 0, feedW, feedH);
      gl.uniform1i(u.pass, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // پاس ۱ — پترن نهایی روی صفحه
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1i(u.pass, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, feedTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    // نرخ رندر پس‌زمینه: روی دستگاه ضعیف (فریم‌های کشیده‌ی مرورگر) خودش پایین می‌آد
    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 720;
    const maxFps = coarse ? Math.min(fps, 24) : fps;
    const minFps = 12;
    let targetFps = maxFps;
    let rafPrev = 0;
    let slowStreak = 0;

    const loop = (now) => {
      raf = requestAnimationFrame(loop);

      const dt = rafPrev ? now - rafPrev : 16.7;
      rafPrev = now;
      if (coarse && dt > 16 && dt < 200) {
        // چند فریم پیوسته زیر ~۳۰fps یعنی GPU/مرورگر جواب نمی‌ده
        if (dt > 33) slowStreak = Math.min(slowStreak + 1, 120);
        else slowStreak = Math.max(slowStreak - 2, 0);

        if (slowStreak >= 30 && targetFps > minFps) {
          targetFps = Math.max(minFps, targetFps - 2);
          slowStreak = 0;
        } else if (slowStreak === 0 && targetFps < maxFps) {
          targetFps = Math.min(maxFps, targetFps + 1);
        }
      }

      if (now - lastFrame < 1000 / targetFps) return;
      lastFrame = now;
      // حرکت نرم نور به‌سمت موقعیت اسکرول
      updateLightTarget();
      lightX += (targetX - lightX) * 0.12;
      lightY += (targetY - lightY) * 0.12;
      draw(((now - start) / 1000) * speed);
    };

    // موج روی هر کلیک — مختصات از پنجره به پیکسل‌های canvas (محور Y برعکس GL)
    const onPointerDown = (e) => {
      if (e.button !== 0) return;
      clickPos[clickIx * 2] = e.clientX * dpr;
      clickPos[clickIx * 2 + 1] = (window.innerHeight - e.clientY) * dpr;
      clickTimes[clickIx] = ((performance.now() - start) / 1000) * speed;
      clickIx = (clickIx + 1) % MAX_CLICKS;
    };

    const onVisibility = () => {
      if (document.hidden) {
        pausedAt = performance.now();
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!reduced && !raf) {
        // زمان از دست نره؛ بعد از برگشتن به تب، انیمیشن از همون‌جا ادامه بده
        start += performance.now() - pausedAt;
        lastFrame = 0;
        rafPrev = 0;
        raf = requestAnimationFrame(loop);
      }
    };

    const onContextLost = (e) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      raf = 0;
    };

    resize(true);

    if (reduced) {
      draw(0); // فقط یک فریم ثابت
    } else {
      raf = requestAnimationFrame(loop);
      window.addEventListener("pointerdown", onPointerDown, { passive: true });
    }

    const onResize = () => resize();
    window.addEventListener("resize", onResize);
    window.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onContextLost);

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
    ro?.observe(canvas);

    // ارتفاع محتوا (مثلاً بعد از عوض‌شدن صفحه) برای محاسبه‌ی مسیر نور
    const pageRo =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureScroll) : null;
    pageRo?.observe(document.body);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      pageRo?.disconnect();
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl.deleteTexture(feedTex);
      gl.deleteFramebuffer(feedFbo);
      gl.deleteProgram(program);
      // عمداً context رو نمی‌کشیم: React (StrictMode) افکت رو دوباره mount می‌کنه
      // و canvas با context ازدست‌رفته دیگه قابل استفاده نیست.
    };
  }, [shape, pixelSize, ink, opacity, speed, fps, quality]);

  return <canvas ref={canvasRef} className="dither-bg" aria-hidden="true" />;
}
