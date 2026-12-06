import { useEffect, useRef } from "react";
import "./DitherGradient.css";

// گرادیان دایتری‌شده — همون زبان بصری پس‌زمینه (بایر ۸×۸) روی هر کانتینری.
// به‌جای گرادیان نرم CSS، شدت گرادیان به «چگالی نقطه‌ها» تبدیل می‌شه.
const BAYER8 = new Float32Array(
  [
    0, 32, 8, 40, 2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44, 4, 36, 14, 46, 6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47, 7, 39, 13, 45, 5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ].map((v) => (v + 0.5) / 64)
);

const TAU = Math.PI * 2;
const colorCache = new Map();
let probe = null;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function parseColor(css) {
  const hit = colorCache.get(css);
  if (hit) return hit;
  if (typeof document === "undefined") return { r: 0, g: 0, b: 0, a: 0 };
  if (!probe) {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    probe = c.getContext("2d", { willReadFrequently: true });
  }
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "rgba(0, 0, 0, 0)";
  probe.fillStyle = css;
  probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data;
  const out = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  colorCache.set(css, out);
  return out;
}

function parsePair(v, fallback) {
  if (Array.isArray(v)) return [v[0], v[1] ?? v[0]];
  if (typeof v === "string") {
    const p = v.trim().split(/\s+/);
    const num = (s, fb) => {
      const n = Number.parseFloat(s);
      return Number.isFinite(n) ? (s.includes("%") ? n / 100 : n) : fb;
    };
    return [num(p[0], fallback[0]), num(p[1] ?? p[0], fallback[1])];
  }
  return fallback;
}

// استاپ‌ها با رنگ پیش‌ضرب‌شده درهم می‌شن تا لبه‌ی «شفاف» تیره نشه
function buildStops(stops) {
  const list = stops
    .map(([at, color]) => ({ at: clamp01(at), ...parseColor(color) }))
    .sort((a, b) => a.at - b.at);
  if (list[0].at > 0) list.unshift({ ...list[0], at: 0 });
  const last = list[list.length - 1];
  if (last.at < 1) list.push({ ...last, at: 1 });

  let maxA = 0;
  let minA = 1;
  for (const s of list) {
    s.pr = s.r * s.a;
    s.pg = s.g * s.a;
    s.pb = s.b * s.a;
    if (s.a > maxA) maxA = s.a;
    if (s.a < minA) minA = s.a;
  }
  return { list, maxA: maxA || 1, opaque: minA > 0.999 };
}

function sampleAt(list, t) {
  let i = 0;
  while (i < list.length - 2 && t > list[i + 1].at) i += 1;
  const a = list[i];
  const b = list[i + 1];
  const span = b.at - a.at;
  const f = span > 0 ? clamp01((t - a.at) / span) : 0;
  const alpha = a.a + (b.a - a.a) * f;
  if (alpha <= 0.001) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (a.pr + (b.pr - a.pr) * f) / alpha,
    g: (a.pg + (b.pg - a.pg) * f) / alpha,
    b: (a.pb + (b.pb - a.pb) * f) / alpha,
    a: alpha,
  };
}

export default function DitherGradient({
  type = "radial",
  stops = [],
  at = "50% 50%",
  size = [1, 1],
  angle = 0,
  pixelSize = 2,
  opacity = 1,
  className = "",
}) {
  const canvasRef = useRef(null);
  const stateRef = useRef({});
  const drawRef = useRef(() => {});

  // پارامترهای آخر رو نگه می‌داریم تا رندر با هر تغییر (حتی تغییر تیک ساعت) از نو ساخته نشه
  useEffect(() => {
    stateRef.current = { type, stops, at, size, angle, pixelSize, opacity };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return undefined;

    let raf = 0;

    const render = () => {
      const s = stateRef.current;
      const w = Math.round(canvas.clientWidth);
      const h = Math.round(canvas.clientHeight);
      if (w < 1 || h < 1 || !s.stops.length) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const { list, maxA, opaque } = buildStops(s.stops);
      const step = Math.max(1, Math.round(s.pixelSize));
      const dotAlpha = Math.round(255 * clamp01(maxA * s.opacity));
      const [cx, cy] = parsePair(s.at, [0.5, 0.5]);
      const centerX = cx * w;
      const centerY = cy * h;

      let gradientAt;
      if (s.type === "linear") {
        const [sx, sy] = parsePair(s.size, [1, 1]);
        const rad = ((s.angle - 90) * Math.PI) / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
        const len = Math.abs(w * ux * sx) + Math.abs(h * uy * sy) || 1;
        gradientAt = (x, y) =>
          0.5 + ((x - centerX) * ux + (y - centerY) * uy) / len;
      } else if (s.type === "conic") {
        const from = (s.angle * Math.PI) / 180;
        gradientAt = (x, y) => {
          let a = Math.atan2(x - centerX, -(y - centerY)) - from;
          a = ((a % TAU) + TAU) % TAU;
          return a / TAU;
        };
      } else {
        const [sx, sy] = parsePair(s.size, [1, 1]);
        const rx = Math.max(1, sx * w);
        const ry = Math.max(1, sy * h);
        gradientAt = (x, y) =>
          Math.hypot((x - centerX) / rx, (y - centerY) / ry);
      }

      const img = ctx.createImageData(w, h);
      const data = img.data;

      for (let y = 0; y < h; y += step) {
        const gy = (y / step) | 0;
        for (let x = 0; x < w; x += step) {
          const t = clamp01(gradientAt(x + step * 0.5, y + step * 0.5));
          const c = sampleAt(list, t);
          // گرادیانِ تمام‌رنگ: لایه‌ی پایه رنگ آخر، نقطه‌ها رنگ اول با چگالی نزولی
          const density = opaque ? 1 - t : c.a / maxA;
          if (density <= 0) continue;
          const gx = (x / step) | 0;
          if (density > BAYER8[(gy & 7) * 8 + (gx & 7)]) {
            const i = (y * w + x) * 4;
            data[i] = c.r;
            data[i + 1] = c.g;
            data[i + 2] = c.b;
            data[i + 3] = opaque ? 255 : dotAlpha;
          }
        }
      }

      ctx.putImageData(img, 0, 0);
    };

    drawRef.current = render;

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(render);
    };

    schedule();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(canvas);
    window.addEventListener("resize", schedule);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", schedule);
      drawRef.current = () => {};
    };
  }, []);

  // بازرندر فقط وقتی پارامترها عوض می‌شن (نه با هر تیک ساعتِ صفحه)
  const signature = JSON.stringify([type, stops, at, size, angle, pixelSize, opacity]);
  useEffect(() => {
    drawRef.current();
  }, [signature]);

  return (
    <span className={`dither-grad${className ? ` ${className}` : ""}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </span>
  );
}
