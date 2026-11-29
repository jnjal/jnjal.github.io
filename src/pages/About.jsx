import { useEffect, useRef, useState } from "react";
import Reveal from "../components/Reveal";
import Icon from "../components/Icon";
import ScrambleText from "../components/lab/ScrambleText";
import useInView from "../hooks/useInView";
import useTyped, { prefersReducedMotion } from "../hooks/useTyped";
import { SKILLS, TOOLS, ABOUT, SOCIAL_LINKS, WORKER_URL, PROFILE } from "../data/content";
import avatarSrc from "../assets/avatar.jpg";
import "./About.css";

const RING_R = 42;
const RING_C = 2 * Math.PI * RING_R;

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const faNum = (n) => String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

// ساعت واقعی تهران — برای فکت «ساعت کار» (فرمت‌ها یکبار ساخته می‌شن)
const F_HOUR = new Intl.DateTimeFormat("en-GB", { timeZone: PROFILE.timezone, hour12: false, hour: "2-digit" });
const F_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: PROFILE.timezone, hour12: false, hour: "2-digit", minute: "2-digit" });
const F_RECEIPT = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: PROFILE.timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const DAY_PARTS = [
  [5, 11, "صبح"],
  [11, 14, "ظهر"],
  [14, 18, "عصر"],
  [18, 22, "شب"],
];

function partOfDay(hour) {
  const found = DAY_PARTS.find(([from, to]) => hour >= from && hour < to);
  return found ? found[2] : "نیمه‌شب";
}

function useTehranClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const time = faNum(F_TIME.format(now));
  const hour = Number(F_HOUR.format(now));

  return { time, part: partOfDay(hour) };
}

function SunIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

// تاریخ/ساعت شمسی برای رسید ارسال
function receiptDate(d) {
  try {
    return F_RECEIPT.format(d);
  } catch {
    return d.toLocaleString("fa-IR");
  }
}

// وضعیت زنده‌ی کانال‌ها — فقط همین تکه هر ۳۰ ثانیه ری‌رندر می‌شه
function ChannelStatus() {
  const { time, part } = useTehranClock();
  const night = part === "شب" || part === "نیمه‌شب";

  return (
    <span className={`channels-status${night ? " is-night" : ""}`}>
      <i aria-hidden="true" />
      {night ? `الان ${time} — احتمالاً بیدارم` : `الان ${time} ${part}ه`}
    </span>
  );
}

// فکت ساعت — ری‌رندر هر ۳۰ ثانیه فقط همین کارت رو می‌زنه، نه کل بخش درباره
function LiveFact({ fact, index }) {
  const { time, part } = useTehranClock();
  const night = part === "نیمه‌شب";

  return (
    <div className="fact">
      <div className="fact-head">
        <span className="fact-no mono">{String(index + 1).padStart(2, "0")}</span>
        <span className="fact-label mono">"{fact.label}":</span>
      </div>
      <div className="fact-title">
        {fact.title}
        <span className="fact-time mono">
          {part === "شب" || night ? <Icon name="moon" size={13} /> : <SunIcon />}
          {time}
        </span>
      </div>
      <p className="fact-text dim">
        {night
          ? `الان ${time} نیمه‌شبه؛ ساعت محبوب مغزم برای شروع کارای جدیده.`
          : `الان ${time} ${part}ه؛ ولی معمولاً شب‌ها بهتر می‌تونم با کد ور برم.`}
      </p>
    </div>
  );
}

const PROMPTS = [
  "name@jnjal:~$ name",
  "name@jnjal:~$ contact",
  "name@jnjal:~$ phone",
  "name@jnjal:~$ message",
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s()-]{5,19}$/;
const TME_RE = /^@?[A-Za-z0-9_]{4,32}$/;
const LOGIN = new Date().toString().slice(4, 24);

function Prompt({ text, typed }) {
  const done = typed.length >= text.length;
  return (
    <span className="term-prompt mono">
      {typed}
      {!done && <span className="term-caret" aria-hidden="true" />}
    </span>
  );
}

function SkillRing({ name, level, label, note, inView, delay }) {
  return (
    <Reveal delay={delay} className="skill-ring">
      <div className="ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="ring-bg" cx="50" cy="50" r={RING_R} />
          <circle
            className="ring-fill"
            cx="50"
            cy="50"
            r={RING_R}
            strokeDasharray={RING_C}
            strokeDashoffset={inView ? RING_C * (1 - level / 100) : RING_C}
          />
        </svg>
        <div className="ring-value">
          <span className="ring-label">{label}</span>
          <span className="ring-pct mono">{faNum(level)}٪</span>
        </div>
      </div>
      <div className="ring-name">{name}</div>
      {note && <div className="ring-note mono">{note}</div>}
    </Reveal>
  );
}

const onSealTilt = (e) => {
  if (prefersReducedMotion()) return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width - 0.5;
  const py = (e.clientY - r.top) / r.height - 0.5;
  el.style.setProperty("--ry", `${(px * 10).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${(-py * 10).toFixed(2)}deg`);
};

const offSealTilt = (e) => {
  e.currentTarget.style.setProperty("--rx", "0deg");
  e.currentTarget.style.setProperty("--ry", "0deg");
};

export default function About() {
  const [skillRef, skillIn] = useInView(0.2);
  const [contactRef, contactIn] = useInView(0.2);
  const [formData, setFormData] = useState({ name: "", email: "", phone: "", message: "" });
  const [receipt, setReceipt] = useState(null);
  const [sending, setSending] = useState(false);
  const receiptRef = useRef(null);
  const [error, setError] = useState("");
  const [prog, setProg] = useState(0);

  const pName = useTyped(PROMPTS[0], contactIn, 30, 150);
  const pEmail = useTyped(PROMPTS[1], contactIn, 30, 650);
  const pPhone = useTyped(PROMPTS[2], contactIn, 30, 1150);
  const pMsg = useTyped(PROMPTS[3], contactIn, 30, 1650);

  // بعد از ارسال، فوکوس میره روی رسید تا صفحه‌خوان‌ها اعلانش کنن
  useEffect(() => {
    if (receipt) receiptRef.current?.focus();
  }, [receipt]);

  useEffect(() => {
    if (!sending) return undefined;
    const id = window.setInterval(() => {
      setProg((p) => Math.min(92, p + 5 + Math.random() * 9));
    }, 170);
    return () => window.clearInterval(id);
  }, [sending]);

  const handleSubmit = async () => {
    const contact = formData.email.trim();
    if (!formData.name || !contact || !formData.message) {
      setError("همه‌ی فیلدها رو پر کن دیگه 😅");
      return;
    }
    if (!EMAIL_RE.test(contact) && !TME_RE.test(contact) && !PHONE_RE.test(contact)) {
      setError("یه ایمیل، آیدی یا شماره‌ی درست وارد کن.");
      return;
    }
    if (formData.phone && !PHONE_RE.test(formData.phone.trim())) {
      setError("این شماره یه جاش می‌لنگه.");
      return;
    }
    setSending(true);
    setError("");
    setProg(6);
    try {
      const res = await fetch(WORKER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, source: "contact" }),
      });
      if (!res.ok) throw new Error();
      setReceipt({
        id: `JNJ-${Math.floor(1000 + Math.random() * 9000)}`,
        name: formData.name.trim(),
        date: receiptDate(new Date()),
        bars: Array.from({ length: 34 }, () => 1 + Math.floor(Math.random() * 3)),
      });
      setFormData({ name: "", email: "", phone: "", message: "" });
    } catch {
      setError("پیامت نرفت؛ یه بار دیگه امتحان کن.");
      setProg(0);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <section id="about" className="section">
        <div className="container">
          <Reveal className="kicker">درباره — about.md</Reveal>
          <Reveal delay={60}>
            <h2 className="page-title about-title">
              یه دانشجوی مهندسی کامپیوتر که{" "}
              <ScrambleText className="accent-text" text="شب‌ها کد می‌زنه" delay={450} />
            </h2>
          </Reveal>

          <div className="files">
            <div className="file">
              <div className="file-head">
                <Icon name="file" size={13} className="file-icon" />
                <span className="file-name mono">✦ about.md</span>
                <span className="file-caret" aria-hidden="true" />
                <span className="file-meta">{faNum(ABOUT.paragraphs.length)} پاراگراف</span>
              </div>
              <div className="file-body">
              <div className="about-top">
            <div className="about-intro">
              {ABOUT.paragraphs.map((p, i) => (
                <Reveal key={i} delay={120 + i * 70} className="intro-row">
                  <span className="intro-no mono" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                  <p className={i === 0 ? "intro-text intro-lead" : "intro-text"}>{p}</p>
                </Reveal>
              ))}
            </div>

            <Reveal
              delay={240}
              className="about-seal"
              onMouseMove={onSealTilt}
              onMouseLeave={offSealTilt}
            >
              <svg className="seal" viewBox="0 0 140 140" aria-hidden="true">
                <defs>
                  <path id="seal-path" d="M70,70 m-52,0 a52,52 0 1,1 104,0 a52,52 0 1,1 -104,0" />
                  <clipPath id="seal-avatar-clip">
                    <circle cx="70" cy="70" r="40" />
                  </clipPath>
                </defs>
                <circle className="seal-ring" cx="70" cy="70" r="65" />
                <circle className="seal-ring seal-ring-dash" cx="70" cy="70" r="42" />
                <g className="seal-rotate">
                  <text className="seal-text">
                    <textPath href="#seal-path" startOffset="0">
                      ✦ JNJAL.GITHUB.IO ✦ FULLSTACK DEVELOPER ✦
                    </textPath>
                  </text>
                </g>
                <text className="seal-center" x="70" y="71" textAnchor="middle" dominantBaseline="central">ج</text>
                <image
                  className="seal-photo"
                  href={avatarSrc}
                  x="30"
                  y="30"
                  width="80"
                  height="80"
                  preserveAspectRatio="xMidYMid slice"
                  clipPath="url(#seal-avatar-clip)"
                />
              </svg>
              <span className="seal-caption mono">handmade on the web</span>
            </Reveal>
          </div>
              </div>
            </div>

            <div className="file">
              <div className="file-head">
                <Icon name="file" size={13} className="file-icon" />
                <span className="file-name mono">✦ facts.json</span>
                <span className="file-caret" aria-hidden="true" />
                <span className="file-meta">{faNum(ABOUT.facts.length)} کلید</span>
              </div>
              <div className="file-body">
              <Reveal delay={140} className="about-facts">
            {ABOUT.facts.map((f, i) =>
              f.live === "clock" ? (
                <LiveFact key={f.title} fact={f} index={i} />
              ) : (
                <div key={f.title} className="fact">
                  <div className="fact-head">
                    <span className="fact-no mono">{String(i + 1).padStart(2, "0")}</span>
                    <span className="fact-label mono">"{f.label}":</span>
                  </div>
                  <div className="fact-title">{f.title}</div>
                  <p className="fact-text dim">{f.text}</p>
                </div>
              )
            )}
          </Reveal>
              </div>
            </div>

            <div className="file">
              <div className="file-head">
                <Icon name="file" size={13} className="file-icon" />
                <span className="file-name mono">✦ stack.toml</span>
                <span className="file-caret" aria-hidden="true" />
                <span className="file-meta">{faNum(SKILLS.length)} مهارت · {faNum(TOOLS.length)} ابزار</span>
              </div>
              <div className="file-body">
              <div className="about-grid">
            <div ref={skillRef}>
              <h3 className="section-h">چیزایی که بیشتر باهاشون کار می‌کنم</h3>
              <div className="skills-rings">
                {SKILLS.map((s, i) => (
                  <SkillRing
                    key={s.name}
                    name={s.name}
                    level={s.level}
                    label={s.label}
                    note={s.note}
                    inView={skillIn}
                    delay={i * 110}
                  />
                ))}
              </div>
            </div>

            <div>
              <h3 className="section-h">ابزارایی که دستم می‌گیرم</h3>
              {/* فهرست خط‌کشی‌شده — عمداً بدون چیپ، تا با هدر خودِ stack.toml هم‌خانواده باشه */}
              <ol className="tools-ledger">
                {TOOLS.map((t, i) => (
                  <li key={t} className="tool-row">
                    <span className="tool-no mono" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="tool-name mono">{t}</span>
                    <span className="tool-dots" aria-hidden="true" />
                    <span className="tool-tick" aria-hidden="true">✦</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="contact" className="section">
        <div className="container">
          <Reveal className="kicker">تماس</Reveal>
          <Reveal delay={60}><h2 className="page-title">بیا حرف بزنیم</h2></Reveal>
          <Reveal delay={120} className="page-lede">
            یه پروژه توی ذهنته یا فقط می‌خوای درباره‌ی یه ایده حرف بزنی؟ پیام بده، می‌خونمش.
          </Reveal>

          <div className="contact-grid" ref={contactRef}>
            <div className="contact-side">
              <div className="channels-head">
                <span className="channels-kicker mono">✦ کانال‌های ارتباط</span>
                <ChannelStatus />
              </div>

              <div className="channels">
                {SOCIAL_LINKS.map((s, i) => (
                  <a
                    key={s.label}
                    href={s.href}
                    className="channel"
                    data-hover
                    target={s.href.startsWith("http") ? "_blank" : undefined}
                    rel={s.href.startsWith("http") ? "noopener noreferrer" : undefined}
                  >
                    <span className="channel-node" aria-hidden="true" />
                    <span className="channel-icon" aria-hidden="true">
                      <Icon name={s.icon} size={14} />
                    </span>
                    <span className="channel-main">
                      <span className="channel-label">{s.label}</span>
                      <span className="channel-value">{s.value}</span>
                    </span>
                    <span className="channel-no mono" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="channel-arrow" aria-hidden="true">↗</span>
                  </a>
                ))}
              </div>

              <p className="channel-note dim">
                معمولاً تا یه روز جواب می‌دم؛ مگر اینکه وسط یه باگ گیر کرده باشم و زمان از دستم در بره.
              </p>
            </div>

            <Reveal delay={100} className="terminal">
              <div className="terminal-bar">
                <span className="terminal-dots" aria-hidden="true"><i /><i /><i /></span>
                <span className="terminal-name mono">contact.sh</span>
              </div>

              <div className="terminal-body">
                <div className="term-meta mono">last login: {LOGIN} — tty1</div>

                {receipt ? (
                  <div className="receipt-wrap">
                    <div className="receipt-feed" role="status">
                      <div className="receipt" ref={receiptRef} tabIndex={-1}>
                        <div className="receipt-head">
                          <span className="receipt-brand">✦ jnjal.github.io</span>
                          <span className="receipt-sub">رسید پیام</span>
                        </div>

                        <div className="receipt-row">
                          <span>شماره پیگیری</span>
                          <span className="receipt-fill" aria-hidden="true" />
                          <bdi className="mono">{receipt.id}</bdi>
                        </div>
                        <div className="receipt-row">
                          <span>فرستنده</span>
                          <span className="receipt-fill" aria-hidden="true" />
                          <bdi>{receipt.name}</bdi>
                        </div>
                        <div className="receipt-row">
                          <span>تاریخ</span>
                          <span className="receipt-fill" aria-hidden="true" />
                          <bdi>{receipt.date}</bdi>
                        </div>
                        <div className="receipt-row">
                          <span>وضعیت</span>
                          <span className="receipt-fill" aria-hidden="true" />
                          <span className="receipt-status">
                            <i aria-hidden="true" />
                            رسید، می‌رسیم بهش
                          </span>
                        </div>

                        <p className="receipt-note">مرسی که پیام دادی؛ سعی می‌کنم تا یه روز جواب بدم.</p>
                        <div className="receipt-sign">✦ جنجال</div>

                        <div className="receipt-barcode" aria-hidden="true">
                          {receipt.bars.map((w, i) => (
                            <i key={i} style={{ width: `${w}px` }} />
                          ))}
                        </div>
                        <div className="receipt-code mono">{receipt.id}</div>
                      </div>
                    </div>

                    <button type="button" className="term-btn term-btn-ghost" onClick={() => setReceipt(null)} data-hover>
                      یه پیام دیگه بفرست
                    </button>
                  </div>
                ) : (
                <form className="term-form" onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
                  <label className="term-field">
                    <Prompt text={PROMPTS[0]} typed={pName} />
                    <input
                      type="text"
                      className="term-input"
                      placeholder="اسمت چیه؟"
                      value={formData.name}
                      onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                    />
                  </label>

                  <label className="term-field">
                    <Prompt text={PROMPTS[1]} typed={pEmail} />
                    <input
                      type="text"
                      className="term-input"
                      placeholder="ایمیل یا آیدی تلگرام (بدون @)"
                      value={formData.email}
                      onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                    />
                  </label>

                  <label className="term-field">
                    <Prompt text={PROMPTS[2]} typed={pPhone} />
                    <input
                      type="tel"
                      className="term-input term-input-ltr"
                      placeholder="شماره تماس (اختیاری)"
                      value={formData.phone}
                      onChange={(e) => setFormData((p) => ({ ...p, phone: e.target.value }))}
                    />
                  </label>

                  <label className="term-field">
                    <Prompt text={PROMPTS[3]} typed={pMsg} />
                    <textarea
                      rows={5}
                      className="term-input term-textarea"
                      placeholder="پروژه‌ات رو توضیح بده..."
                      value={formData.message}
                      onChange={(e) => setFormData((p) => ({ ...p, message: e.target.value }))}
                    />
                  </label>

                  {error && <div className="term-error mono">✗ {error}</div>}

                  {sending && (
                    <div className="term-progress" aria-hidden="true">
                      <span style={{ width: `${Math.round(prog)}%` }} />
                    </div>
                  )}

                  <button type="submit" className="term-btn" disabled={sending} data-hover>
                    {sending ? "در حال ارسال..." : "بفرست ببینم ▸"}
                  </button>
                </form>
                )}
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
