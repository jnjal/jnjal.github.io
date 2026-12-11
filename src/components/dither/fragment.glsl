#version 300 es
precision highp float;

uniform vec3  uColor;
uniform float uOpacity;
uniform vec2  uResolution;
uniform float uTime;
uniform float uPixelSize;
uniform int   uShapeType; // 0=square 1=circle 2=triangle 3=diamond
uniform vec3  uLight;     // xy = موقعیت نور در فضای uv، z = شدت (۰ = خاموش)

const int SHAPE_SQUARE   = 0;
const int SHAPE_CIRCLE   = 1;
const int SHAPE_TRIANGLE = 2;
const int SHAPE_DIAMOND  = 3;

const int MAX_CLICKS = 10;
uniform vec2  uClickPos[MAX_CLICKS];
uniform float uClickTimes[MAX_CLICKS];

/* دو پاس: ۰ = نویز در رزولوشن سلولی، ۱ = کشیدن نقطه‌ها.
   نویز برای هر سلول ۸×۸ یکسانه؛ محاسبه‌ش توی هر فرگمنت (۵ اکتاو fbm)
   روی گوشی خیلی سنگین بود، پس یک‌بار توی بافت کوچیک حساب می‌شه. */
uniform int       uPass;
uniform sampler2D uFeedTex;
uniform vec2      uFeedSize;
uniform vec2      uFeedCenter;

out vec4 fragColor;

// ─────────────────────────────────────────────────────────────
// Bayer matrix helpers (ordered dithering thresholds)
// ─────────────────────────────────────────────────────────────
float Bayer2(vec2 a) {
    a = floor(a);
    return fract(a.x / 2. + a.y * a.y * .75);
}

#define Bayer4(a) (Bayer2(.5*(a))*0.25 + Bayer2(a))
#define Bayer8(a) (Bayer4(.5*(a))*0.25 + Bayer2(a))

#define FBM_OCTAVES     5
#define FBM_LACUNARITY  1.25
#define FBM_GAIN        1.
#define FBM_SCALE       4.0

float hash11(float n) { return fract(sin(n) * 43758.5453); }

float vnoise(vec3 p)
{
    vec3 ip = floor(p);
    vec3 fp = fract(p);

    float n000 = hash11(dot(ip + vec3(0.0, 0.0, 0.0), vec3(1.0, 57.0, 113.0)));
    float n100 = hash11(dot(ip + vec3(1.0, 0.0, 0.0), vec3(1.0, 57.0, 113.0)));
    float n010 = hash11(dot(ip + vec3(0.0, 1.0, 0.0), vec3(1.0, 57.0, 113.0)));
    float n110 = hash11(dot(ip + vec3(1.0, 1.0, 0.0), vec3(1.0, 57.0, 113.0)));
    float n001 = hash11(dot(ip + vec3(0.0, 0.0, 1.0), vec3(1.0, 57.0, 113.0)));
    float n101 = hash11(dot(ip + vec3(1.0, 0.0, 1.0), vec3(1.0, 57.0, 113.0)));
    float n011 = hash11(dot(ip + vec3(0.0, 1.0, 1.0), vec3(1.0, 57.0, 113.0)));
    float n111 = hash11(dot(ip + vec3(1.0, 1.0, 1.0), vec3(1.0, 57.0, 113.0)));

    vec3 w = fp * fp * fp * (fp * (fp * 6.0 - 15.0) + 10.0); // smootherstep

    float x00 = mix(n000, n100, w.x);
    float x10 = mix(n010, n110, w.x);
    float x01 = mix(n001, n101, w.x);
    float x11 = mix(n011, n111, w.x);

    float y0 = mix(x00, x10, w.y);
    float y1 = mix(x01, x11, w.y);

    return mix(y0, y1, w.z) * 2.0 - 1.0; // [-1,1]
}

float fbm2(vec2 uv, float t)
{
    vec3 p    = vec3(uv * FBM_SCALE, t);
    float amp = 1.;
    float freq = 1.;
    float sum = 1.;

    for (int i = 0; i < FBM_OCTAVES; ++i)
    {
        sum  += amp * vnoise(p * freq);
        freq *= FBM_LACUNARITY;
        amp  *= FBM_GAIN;
    }

    return sum * 0.5 + 0.5; // [0,1]
}

float maskCircle(vec2 p, float cov) {
    float r = sqrt(cov) * .25;
    float d = length(p - 0.5) - r;
    float aa = 0.5 * fwidth(d);
    return cov * (1.0 - smoothstep(-aa, aa, d * 2.));
}

float maskTriangle(vec2 p, vec2 id, float cov) {
    bool flip = mod(id.x + id.y, 2.0) > 0.5;
    if (flip) p.x = 1.0 - p.x;
    float r = sqrt(cov);
    float d  = p.y - r * (1.0 - p.x);
    float aa = fwidth(d);
    return cov * clamp(0.5 - d / aa, 0.0, 1.0);
}

float maskDiamond(vec2 p, float cov) {
    float r = sqrt(cov) * 0.564;
    return step(abs(p.x - 0.49) + abs(p.y - 0.49), r);
}

// مربع کوچک، هم‌اندازه‌ی قطر دایره — روی گوشی (DPR بالا) دایره‌ها از هم جدا دیده می‌شن،
// ولی باید مثل پیکسل‌های دایترینگ مربع باشن.
float maskSquare(vec2 p, float cov) {
    vec2 q = abs(p - 0.5);
    float aa = 0.5 * max(fwidth(q.x), fwidth(q.y));
    return cov * (1.0 - smoothstep(0.25 - aa, 0.25 + aa, max(q.x, q.y)));
}

void main() {
    float pixelSize = uPixelSize;
    float cellPixelSize = 8. * pixelSize;          // 8x8 Bayer matrix
    float aspectRatio = uResolution.x / uResolution.y;

    /* ---------- پاس ۰: نویز، موج و نور — یک‌بار برای هر سلول ---------- */
    if (uPass == 0) {
        vec2 cellId = floor(gl_FragCoord.xy) - uFeedCenter;
        vec2 cellCoord = cellId * cellPixelSize;
        vec2 uv = cellCoord / uResolution * vec2(aspectRatio, 1.0);

        float feed = fbm2(uv, uTime * 0.05);
        feed = feed * 0.5 - 0.65;

        /* نور قرمز: چون توی مقیاس سلول نرمه، همین‌جا حساب می‌شه تا
           پاس اصلی فقط یک سمپل بخونه (exp توی هر پیکسل گوشی سنگین بود). */
        float ld = distance(uv, uLight.xy);
        float halo = exp(-ld * ld * 26.0) * 0.75 + exp(-ld * ld * 4.0) * 0.35;
        halo *= uLight.z;

        /* Ripple clicks */
        const float speed     = 0.30;
        const float thickness = 0.10;
        const float dampT     = 1.0;
        const float dampR     = 10.0;

        for (int i = 0; i < MAX_CLICKS; ++i) {
            vec2 pos = uClickPos[i];
            if (pos.x < 0.0) continue;

            vec2 cuv = ((pos - uResolution * .5 - cellPixelSize * .5) / uResolution) * vec2(aspectRatio, 1.0);

            float t = max(uTime - uClickTimes[i], 0.0);
            float r = distance(uv, cuv);

            float waveR = speed * t;
            float ring  = exp(-pow((r - waveR) / thickness, 2.0));
            float atten = exp(-dampT * t) * exp(-dampR * r);
            feed = max(feed, ring * atten * 2.0);
        }

        // R = feed در [0,1]، G = halo نرمال‌شده؛ هر دو ۸ بیتی
        fragColor = vec4(
            clamp(feed * 0.5 + 0.5, 0.0, 1.0),
            clamp(halo / 1.2, 0.0, 1.0),
            0.0,
            1.0
        );
        return;
    }

    /* ---------- پاس ۱: نقطه‌های دایتر ---------- */
    vec2 fragCoord = gl_FragCoord.xy - uResolution * .5;
    vec2 pixelId  = floor(fragCoord / pixelSize);
    vec2 pixelUV  = fract(fragCoord / pixelSize);

    vec2 cellId = floor(fragCoord / cellPixelSize);
    vec4 fx = texture(uFeedTex, (cellId + uFeedCenter + 0.5) / uFeedSize);
    float feed = fx.r * 2.0 - 1.0;
    float halo = fx.g * 1.2;

    float bayer = Bayer8(fragCoord / uPixelSize) - 0.5;
    float bw    = step(0.5, feed + halo + bayer);
    /* ===== mask selection ================================= */
    float coverage = bw;
    float M;
    if      (uShapeType == SHAPE_SQUARE)   M = maskSquare(pixelUV, coverage);
    else if (uShapeType == SHAPE_CIRCLE)   M = maskCircle(pixelUV, coverage);
    else if (uShapeType == SHAPE_TRIANGLE) M = maskTriangle(pixelUV, pixelId, coverage);
    else                                   M = maskDiamond(pixelUV, coverage);
    /* ====================================================== */

    /* هاله‌ی لبه‌ی ویوپورت (قبلاً با mask-image روی بوم کشیده می‌شد؛
       حالا داخل شیدر تا یه لایه‌ی کامپوزیت اضافه روی گوشی نمونه) */
    vec2 mp = gl_FragCoord.xy / uResolution;
    float e = length(vec2((mp.x - 0.5) / 1.25, (mp.y - 0.68) / 1.10));
    float vignette;
    if (e <= 0.26) {
        vignette = 1.0;
    } else if (e <= 0.62) {
        vignette = mix(1.0, 0.7, (e - 0.26) / 0.36);
    } else {
        vignette = mix(0.7, 0.0, clamp((e - 0.62) / 0.38, 0.0, 1.0));
    }

    /* مرکز نور کمی روشن‌تر از رنگ پایه */
    vec3 color = clamp(uColor + vec3(0.10, 0.02, 0.04) * halo, 0.0, 1.0);
    // خروجی پیش‌ضرب‌شده: پیکسل‌های خاموش باید RGB=0 داشته باشن، نه رنگِ زرشکی
    float a = M * uOpacity * vignette;
    fragColor = vec4(color * a, a);
}
