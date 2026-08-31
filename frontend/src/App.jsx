import React, { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Upload,
  Aperture,
  Sparkles,
  ChevronRight,
  Send,
  RotateCcw,
  ScanEye,
  BookOpen,
  Clock,
  Layers,
  ShieldCheck,
  MessageCircleQuestion,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Cell,
  ResponsiveContainer,
} from "recharts";

/* ------------------------------------------------------------------ */

// The base classifier only ever predicts these five — shown on the confident-result page.
const DECADES = ["1930s", "1940s", "1950s", "1960s", "1970s"];
// The clarification agent can additionally reach for "1980s+" once it has evidence the
// photo is more recent than the classifier's range — only relevant once you escalate.
const EXTENDED_DECADES = [...DECADES, "1980s+"];

function topDecadeOf(probs, decades = DECADES) {
  // Only consider the decades actually being charted — if the backend ever returns a
  // stray/extra key, it shouldn't silently become the "top" decade.
  const known = decades.filter((d) => probs[d] != null);
  const pool = known.length ? known : Object.keys(probs);
  return pool.sort((a, b) => probs[b] - probs[a])[0];
}

// Home page context — the 3-step flow and the feature highlights below the upload dial.
const HOW_IT_WORKS = [
  {
    icon: Upload,
    title: "Upload",
    text: "Drop in any undated photograph — a print, a scan, or a digital file.",
  },
  {
    icon: ScanEye,
    title: "Read the evidence",
    text: "Clothing, vehicles, print grain and colour tone are weighed by the model.",
  },
  {
    icon: Clock,
    title: "Get dated",
    text: "A decade estimate with confidence — or a few quick questions if it's unsure.",
  },
];

const FEATURES = [
  {
    icon: Layers,
    title: "Multi-signal analysis",
    text: "Trained across five decades of visual style, not just a single cue.",
  },
  {
    icon: ShieldCheck,
    title: "Explainable, not a black box",
    text: "Confident results ship with a GradCAM heatmap of what the model saw.",
  },
  {
    icon: MessageCircleQuestion,
    title: "Asks when it's unsure",
    text: "Low-confidence photos start a short clarifying conversation, not a guess.",
  },
];

/* ------------------------------------------------------------------ */
/* Iris aperture — the signature element                              */
/* ------------------------------------------------------------------ */

function IrisAperture({ stage, onFile, previewUrl, dragActive, onDragOver, onDragLeave, onDrop }) {
  const blades = 10;
  const isOpen = stage !== "idle";
  const isBusy = stage === "analyzing";
  const inputRef = useRef(null);

  const openPicker = () => {
    if (stage === "idle") inputRef.current?.click();
  };

  const handleChange = (e) => {
    const file = e.target.files?.[0];
    if (file) onFile(file);
    e.target.value = ""; // allow re-selecting the same file later
  };

  return (
    <div
      className={`iris-wrap ${dragActive ? "iris-drag" : ""}`}
      onClick={openPicker}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      role="button"
      tabIndex={0}
      aria-label="Upload a photograph to date"
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && openPicker()}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="iris-file-input"
        onChange={handleChange}
      />
      <svg viewBox="0 0 240 240" className="iris-svg">
        <defs>
          <clipPath id="irisClip">
            <circle cx="120" cy="120" r="93" />
          </clipPath>
        </defs>
        <circle cx="120" cy="120" r="118" className="iris-ring" />
        <circle cx="120" cy="120" r="94" className="iris-ring-inner" />

        {previewUrl && (
          <image
            href={previewUrl}
            x="26" y="26" width="188" height="188"
            preserveAspectRatio="xMidYMid slice"
            clipPath="url(#irisClip)"
            opacity={isOpen ? 1 : 0.35}
          />
        )}

        {Array.from({ length: blades }).map((_, i) => {
          const angle = (360 / blades) * i;
          return (
            <motion.polygon
              key={i}
              points="120,120 165,40 178,52"
              className="iris-blade"
              style={{ transformOrigin: "120px 120px" }}
              initial={false}
              animate={{
                rotate: angle,
                scale: isOpen ? 0.18 : 1,
                opacity: isOpen ? 0.15 : 1,
              }}
              transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: i * 0.018 }}
            />
          );
        })}
        <motion.circle
          cx="120"
          cy="120"
          r="6"
          className="iris-center"
          animate={isBusy ? { scale: [1, 1.6, 1], opacity: [1, 0.4, 1] } : { scale: 1, opacity: 1 }}
          transition={isBusy ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" } : {}}
        />
      </svg>
      {stage === "idle" && (
        <div className="iris-label">
          <Aperture size={15} strokeWidth={1.6} />
          <span>{dragActive ? "Drop to load" : "Click or drop a photograph"}</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Light-meter confidence gauge                                       */
/* ------------------------------------------------------------------ */

function LightMeterGauge({ value }) {
  const pct = Math.round(value * 100);
  const angle = -90 + pct * 1.8; // -90..+90 across a semicircle
  return (
    <div className="gauge-wrap">
      <svg viewBox="0 0 200 120" className="gauge-svg">
        <path d="M 14 106 A 86 86 0 0 1 186 106" className="gauge-track" />
        <path
          d="M 14 106 A 86 86 0 0 1 186 106"
          className="gauge-fill"
          style={{
            strokeDasharray: `${(pct / 100) * 270} 270`,
          }}
        />
        <motion.line
          x1="100"
          y1="106"
          x2="100"
          y2="30"
          className="gauge-needle"
          style={{ transformOrigin: "100px 106px" }}
          initial={{ rotate: -90 }}
          animate={{ rotate: angle }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
        />
        <circle cx="100" cy="106" r="5" className="gauge-hub" />
      </svg>
      <div className="gauge-readout">
        <span className="gauge-number">{pct}</span>
        <span className="gauge-percent">%</span>
      </div>
      <div className="gauge-caption">confidence</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Probability distribution bars                                      */
/* ------------------------------------------------------------------ */

function ProbabilityBars({ probs, decades = DECADES }) {
  const top = topDecadeOf(probs, decades);
  const data = decades.map((d) => ({ decade: d, value: Math.round((probs[d] ?? 0) * 100) }));
  const isExtended = decades.length > DECADES.length;
  return (
    <div className="prob-bars">
      <ResponsiveContainer width="100%" height={isExtended ? 196 : 168}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 18, left: 0, bottom: 4 }}>
          <XAxis type="number" hide domain={[0, 100]} />
          <YAxis
            type="category"
            dataKey="decade"
            width={isExtended ? 60 : 54}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--parchment-dim)", fontFamily: "var(--font-mono)", fontSize: 12 }}
          />
          <Bar dataKey="value" radius={[3, 3, 3, 3]} barSize={isExtended ? 13 : 14} isAnimationActive={true}>
            {data.map((entry) => (
              <Cell
                key={entry.decade}
                fill={entry.decade === top ? "var(--gold)" : "rgba(230, 225, 200, 0.16)"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Result card — confident path (GradCAM-style explanation)           */
/* ------------------------------------------------------------------ */

function ConfidentResult({ data, onReset, onEscalate, escalating }) {
  const top = topDecadeOf(data.probs);
  return (
    <motion.div
      className="result-grid"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="plate">
        <div className="plate-photo">
          {data.overlayImage ? (
            <img src={data.overlayImage} alt="GradCAM evidence overlay" className="plate-img" />
          ) : (
            <>
              <div className="heat-glow" />
              <ScanEye size={34} strokeWidth={1.3} className="plate-icon" />
              <span className="plate-caption">{data.imageLabel}</span>
            </>
          )}
        </div>
        <div className="stamp">
          <span className="stamp-decade">{top}</span>
          <span className="stamp-sub">dated</span>
        </div>
      </div>

      <div className="panel-col">
        <LightMeterGauge value={data.probs[top]} />
        <ProbabilityBars probs={data.probs} />
      </div>

      <div className="cards-col">
        <div className="index-card">
          <div className="index-card-head">
            <Sparkles size={14} strokeWidth={1.6} />
            <span>Visual evidence</span>
          </div>
          <p>{data.evidence}</p>
        </div>
        <div className="index-card">
          <div className="index-card-head">
            <BookOpen size={14} strokeWidth={1.6} />
            <span>Historical context — {top}</span>
          </div>
          <p>{data.context}</p>
        </div>
        <div className="btn-row">
          <button className="ghost-btn" onClick={onReset}>
            <RotateCcw size={13} strokeWidth={1.8} />
            Analyse another
          </button>
          <button className="gold-btn" onClick={onEscalate} disabled={escalating}>
            <ChevronRight size={13} strokeWidth={1.8} />
            {escalating ? "Starting…" : "Not satisfied? Check further"}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Result card — uncertain path (agent clarification thread)          */
/* ------------------------------------------------------------------ */

function DarkroomThread({ data, onReset }) {
  const [answer, setAnswer] = useState("");
  const [history, setHistory] = useState([]);
  const [done, setDone] = useState(false);
  const [finalText, setFinalText] = useState(null);
  const [activeQuestion, setActiveQuestion] = useState(data.firstQuestion);
  const [busy, setBusy] = useState(false);
  const [threadError, setThreadError] = useState(null);
  const [liveProbs, setLiveProbs] = useState(data.probs);

  const submitAnswer = useCallback(async () => {
    if (!answer.trim() || busy) return;
    const givenAnswer = answer.trim();
    setBusy(true);
    setThreadError(null);

    try {
      const res = await fetch(`${data.apiBase}/clarify/continue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: data.sessionId, user_answer: givenAnswer }),
      });
      if (!res.ok) throw new Error("Clarify continue failed");
      const result = await res.json();

      setHistory((h) => [...h, { q: activeQuestion, a: givenAnswer }]);
      setAnswer("");

      // Reflects live if the backend sends updated probs — see note below.
      if (result.probs) setLiveProbs(result.probs);

      if (result.type === "final") {
        setFinalText(result.text);
        setDone(true);
      } else {
        setActiveQuestion(result.question);
      }
    } catch (err) {
      console.error(err);
      setThreadError("Lost connection to ChronoLens. You can still restart below.");
    } finally {
      setBusy(false);
    }
  }, [answer, busy, activeQuestion, data]);

  // The clarification agent can reach for "1980s+" — show that bucket only here,
  // not on the confident-result page where it's always meaningless (always 0).
  const top = topDecadeOf(liveProbs, EXTENDED_DECADES);

  return (
    <motion.div
      className="thread-wrap"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      {data.previewUrl && (
        <div className="plate thread-plate">
          <div className="plate-photo">
            <img src={data.previewUrl} alt="Your uploaded photograph" className="plate-img" />
          </div>
        </div>
      )}

      <div className="thread-left">
        <div className="thread-head">
          <div>
            <span className="thread-eyebrow">Low confidence — clarifying</span>
            <h3>{data.imageLabel}</h3>
          </div>
          <button className="ghost-btn thread-restart-btn" onClick={onReset}>
            <RotateCcw size={13} strokeWidth={1.8} />
            Start new photo
          </button>
        </div>

        <div className="thread-log">
          {history.map((h, i) => (
            <motion.div
              key={i}
              className="thread-turn"
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35 }}
            >
              <div className="bubble bubble-agent">{h.q}</div>
              <div className="bubble bubble-user">{h.a}</div>
            </motion.div>
          ))}

          {!done && activeQuestion && (
            <motion.div
              className="thread-turn"
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35 }}
            >
              <div className="bubble bubble-agent bubble-typing">{activeQuestion}</div>
            </motion.div>
          )}

          {done && (
            <motion.div
              className="thread-final"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="stamp stamp-inline">
                <span className="stamp-decade">{top}</span>
              </div>
              <p>{finalText}</p>
            </motion.div>
          )}

          {threadError && <div className="upload-error">{threadError}</div>}
        </div>

        {!done && (
          <div className="thread-input-row">
            <input
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !busy && submitAnswer()}
              placeholder="Describe what you see…"
              className="thread-input"
              disabled={busy}
            />
            <button
              className="send-btn"
              onClick={submitAnswer}
              disabled={busy}
              aria-label="Send answer"
              style={{ opacity: busy ? 0.5 : 1 }}
            >
              <Send size={15} strokeWidth={1.8} />
            </button>
          </div>
        )}
      </div>

      <div className="thread-right">
        <LightMeterGauge value={liveProbs[top]} />
        <ProbabilityBars probs={liveProbs} decades={EXTENDED_DECADES} />
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Main app                                                            */
/* ------------------------------------------------------------------ */

// In production, set VITE_API_BASE (in Vercel/Netlify env vars) to your deployed backend's
// URL, e.g. https://your-space.hf.space. Falls back to localhost for local dev.
const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

export default function ChronoLensApp() {
  const [stage, setStage] = useState("idle"); // idle | analyzing | confident | uncertain
  const [previewUrl, setPreviewUrl] = useState(null);
  const [currentFile, setCurrentFile] = useState(null); // keep the actual File so the agent can see it too
  const [dragActive, setDragActive] = useState(false);
  const [liveResult, setLiveResult] = useState(null); // holds the real /predict + /explain payload
  const [error, setError] = useState(null);
  const [escalating, setEscalating] = useState(false);

  // --- real upload path -------------------------------------------------
  const handleFile = async (file) => {
    setError(null);
    setPreviewUrl(URL.createObjectURL(file));
    setCurrentFile(file);
    setStage("analyzing");

    try {
      const form = new FormData();
      form.append("file", file);

      const predictRes = await fetch(`${API_BASE}/predict`, { method: "POST", body: form });
      if (!predictRes.ok) throw new Error("Prediction request failed");
      const predictData = await predictRes.json();

      if (!predictData.needs_clarification) {
        // High confidence — fetch the GradCAM explanation
        const explainForm = new FormData();
        explainForm.append("file", file);
        const explainRes = await fetch(`${API_BASE}/explain`, { method: "POST", body: explainForm });
        if (!explainRes.ok) throw new Error("Explain request failed");
        const explainData = await explainRes.json();

        setLiveResult({
          type: "confident",
          probs: predictData.probs,
          overlayImage: `data:image/png;base64,${explainData.overlay_image_base64}`,
          context: explainData.context,
        });
        setStage("confident");
      } else {
        // Low confidence — start the agent clarification session,
        // sending the actual photo so the agent can genuinely see it
        const clarifyForm = new FormData();
        clarifyForm.append("file", file);
        const clarifyRes = await fetch(`${API_BASE}/clarify/start`, {
          method: "POST",
          body: clarifyForm,
        });
        if (!clarifyRes.ok) throw new Error("Clarify request failed");
        const clarifyData = await clarifyRes.json();

        setLiveResult({
          type: "uncertain",
          probs: predictData.probs,
          sessionId: clarifyData.session_id,
          firstQuestion: clarifyData.question,
        });
        setStage("uncertain");
      }
    } catch (err) {
      console.error(err);
      setError("Couldn't reach ChronoLens right now. Check that the backend is running.");
      setStage("idle");
    }
  };

  // --- escalation path: user wasn't satisfied with a confident result,
  // so we start a REAL agent session — sending the same photo again so
  // Claude can actually see it and ask genuine, grounded questions -----
  const escalateToAgent = async () => {
    if (!currentFile) return;
    setEscalating(true);
    setError(null);

    try {
      const clarifyForm = new FormData();
      clarifyForm.append("file", currentFile);
      const clarifyRes = await fetch(`${API_BASE}/clarify/start`, {
        method: "POST",
        body: clarifyForm,
      });
      if (!clarifyRes.ok) throw new Error("Clarify request failed");
      const clarifyData = await clarifyRes.json();

      setLiveResult((prev) => ({
        type: "uncertain",
        probs: prev.probs,
        sessionId: clarifyData.session_id,
        firstQuestion: clarifyData.question,
      }));
      setStage("uncertain");
    } catch (err) {
      console.error(err);
      setError("Couldn't reach the clarification agent right now.");
    } finally {
      setEscalating(false);
    }
  };

  const onDragOver = (e) => { e.preventDefault(); setDragActive(true); };
  const onDragLeave = (e) => { e.preventDefault(); setDragActive(false); };
  const onDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const reset = () => {
    setStage("idle");
    setLiveResult(null);
    setPreviewUrl(null);
    setCurrentFile(null);
    setError(null);
  };

  return (
    <div className="cl-root">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300..700&family=Sora:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');

        .cl-root {
          --bg: #06201f;
          --bg-2: #0a2b29;
          --panel: #0e3433;
          --panel-2: #123f3e;
          --teal-line: #1f5957;
          --gold: #d4af37;
          --gold-bright: #f0d584;
          --gold-deep: #8c6d1f;
          --parchment: #efe6cf;
          --parchment-dim: #b9c9c4;
          --ink: #10201e;
          --font-display: 'Fraunces', Georgia, serif;
          --font-ui: 'Sora', -apple-system, BlinkMacSystemFont, sans-serif;
          --font-mono: 'JetBrains Mono', ui-monospace, monospace;

          font-family: var(--font-ui);
          background:
            radial-gradient(ellipse at 20% -10%, rgba(212,175,55,0.07), transparent 55%),
            radial-gradient(ellipse at 90% 110%, rgba(212,175,55,0.05), transparent 50%),
            var(--bg);
          color: var(--parchment);
          min-height: 100%;
          padding: 56px 24px 72px;
          box-sizing: border-box;
        }
        .cl-root * { box-sizing: border-box; }

        .cl-shell { max-width: min(1360px, 94vw); margin: 0 auto; }

        .cl-header {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          margin-bottom: 44px;
          border-bottom: 1px solid var(--teal-line);
          padding-bottom: 18px;
        }
        .cl-brand {
          font-family: var(--font-display);
          font-optical-sizing: auto;
          font-weight: 500;
          font-size: 28px;
          letter-spacing: 0.01em;
          color: var(--parchment);
        }
        .cl-brand em {
          font-style: italic;
          color: var(--gold);
        }
        .cl-tag {
          font-family: var(--font-mono);
          font-size: 11px;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: var(--parchment-dim);
        }

        .idle-section { position: relative; }
        .hero-glow {
          position: absolute;
          top: -100px; left: 50%;
          transform: translateX(-50%);
          width: 680px; height: 440px;
          max-width: 140vw;
          background: radial-gradient(circle, rgba(212,175,55,0.16), transparent 65%);
          filter: blur(6px);
          pointer-events: none;
          z-index: 0;
        }

        .hero { position: relative; z-index: 1; text-align: center; margin-bottom: 40px; }
        .hero-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          margin-bottom: 16px;
          border: 1px solid rgba(212,175,55,0.35);
          border-radius: 999px;
          background: rgba(212,175,55,0.07);
          color: var(--gold-bright);
          font-family: var(--font-mono);
          font-size: 10.5px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .hero h1 {
          font-family: var(--font-display);
          font-weight: 400;
          font-size: 40px;
          line-height: 1.15;
          margin: 0 0 12px;
          color: var(--parchment);
        }
        .hero h1 em { color: var(--gold); font-style: italic; font-weight: 500; }
        .hero p {
          font-size: 14.5px;
          color: var(--parchment-dim);
          max-width: 500px;
          margin: 0 auto;
          line-height: 1.6;
        }

        /* --- iris --- */
        .iris-stage {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 22px;
          padding: 20px 0 8px;
        }
        .iris-wrap {
          width: 220px; height: 220px;
          cursor: pointer;
          position: relative;
          filter: drop-shadow(0 0 40px rgba(212,175,55,0.08));
          transition: transform 0.3s cubic-bezier(.16,1,.3,1), filter 0.3s ease;
        }
        .iris-wrap:hover {
          transform: translateY(-2px) scale(1.015);
          filter: drop-shadow(0 0 52px rgba(212,175,55,0.16));
        }
        .iris-svg { width: 100%; height: 100%; overflow: visible; }
        .iris-ring { fill: none; stroke: var(--teal-line); stroke-width: 1.5; }
        .iris-ring-inner { fill: var(--panel); stroke: rgba(212,175,55,0.25); stroke-width: 1; }
        .iris-blade { fill: var(--panel-2); stroke: var(--gold-deep); stroke-width: 0.75; }
        .iris-center { fill: var(--gold); }
        .iris-label {
          position: absolute; bottom: -34px; left: 0; right: 0;
          display: flex; align-items: center; justify-content: center; gap: 7px;
          font-family: var(--font-mono);
          font-size: 11.5px; letter-spacing: 0.04em;
          color: var(--parchment-dim);
        }
        .iris-file-input { display: none; }
        .iris-drag .iris-ring-inner { fill: var(--panel-2); stroke: var(--gold); stroke-width: 1.5; }
        .upload-error {
          margin-top: 18px;
          font-family: var(--font-ui);
          font-size: 12.5px;
          color: #e8a5a5;
          background: rgba(220,90,90,0.08);
          border: 1px solid rgba(220,90,90,0.3);
          border-radius: 8px;
          padding: 9px 14px;
          text-align: center;
          max-width: 360px;
        }
        .plate-img {
          width: 100%; height: 100%;
          object-fit: cover;
          border-radius: 2px;
        }

        .analyzing-caption {
          font-family: var(--font-mono);
          font-size: 12px;
          letter-spacing: 0.08em;
          color: var(--gold-bright);
          text-transform: uppercase;
        }

        /* --- home: how it works --- */
        .how-it-works {
          position: relative;
          z-index: 1;
          display: flex;
          align-items: stretch;
          justify-content: center;
          gap: 10px;
          max-width: 820px;
          margin: 56px auto 0;
        }
        .step-card {
          position: relative;
          flex: 1;
          min-width: 0;
          background: var(--panel);
          border: 1px solid var(--teal-line);
          border-radius: 8px;
          padding: 18px 16px 16px;
          text-align: left;
          transition: border-color 0.2s ease, transform 0.2s ease;
        }
        .step-card:hover { border-color: rgba(212,175,55,0.4); transform: translateY(-2px); }
        .step-icon {
          width: 30px; height: 30px;
          display: flex; align-items: center; justify-content: center;
          border-radius: 8px;
          background: rgba(212,175,55,0.1);
          border: 1px solid rgba(212,175,55,0.3);
          color: var(--gold-bright);
          margin-bottom: 12px;
        }
        .step-num {
          position: absolute;
          top: 16px; right: 16px;
          font-family: var(--font-mono);
          font-size: 11px;
          color: rgba(185,201,196,0.35);
        }
        .step-card h4 {
          font-family: var(--font-ui);
          font-size: 13.5px;
          font-weight: 600;
          margin: 0 0 5px;
          color: var(--parchment);
        }
        .step-card p {
          font-size: 12px;
          line-height: 1.55;
          margin: 0;
          color: var(--parchment-dim);
        }
        .step-arrow {
          align-self: center;
          flex-shrink: 0;
          color: rgba(185,201,196,0.35);
          margin-top: 30px;
        }

        /* --- home: feature highlights --- */
        .feature-row {
          position: relative;
          z-index: 1;
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 14px;
          max-width: 920px;
          margin: 20px auto 0;
        }
        .feature-card {
          background: linear-gradient(160deg, rgba(18,63,62,0.55), rgba(14,52,51,0.55));
          border: 1px solid var(--teal-line);
          border-radius: 8px;
          padding: 18px 17px;
          text-align: left;
          transition: border-color 0.2s ease, transform 0.2s ease, background 0.2s ease;
        }
        .feature-card:hover {
          border-color: rgba(212,175,55,0.4);
          transform: translateY(-2px);
          background: linear-gradient(160deg, rgba(18,63,62,0.85), rgba(14,52,51,0.85));
        }
        .feature-icon {
          width: 32px; height: 32px;
          display: flex; align-items: center; justify-content: center;
          border-radius: 50%;
          background: rgba(212,175,55,0.1);
          border: 1px solid rgba(212,175,55,0.3);
          color: var(--gold-bright);
          margin-bottom: 12px;
        }
        .feature-card h4 {
          font-family: var(--font-ui);
          font-size: 13.5px;
          font-weight: 600;
          margin: 0 0 5px;
          color: var(--parchment);
        }
        .feature-card p {
          font-size: 12px;
          line-height: 1.55;
          margin: 0;
          color: var(--parchment-dim);
        }

        @media (max-width: 720px) {
          .how-it-works { flex-direction: column; }
          .step-arrow { display: none; }
          .step-num { display: none; }
          .feature-row { grid-template-columns: 1fr; }
        }

        /* --- results: confident path --- */
        .result-grid {
          display: grid;
          grid-template-columns: 1.1fr 1fr 1.2fr;
          gap: 20px;
          margin-top: 12px;
        }
        .plate {
          background: var(--parchment);
          border-radius: 3px;
          padding: 14px;
          position: relative;
          box-shadow: 0 14px 30px -10px rgba(0,0,0,0.5), 0 0 0 6px rgba(0,0,0,0.15) inset;
        }
        .plate-photo {
          background: linear-gradient(160deg, #1a3f3d, #0c2726);
          border-radius: 2px;
          height: 230px;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 10px;
          position: relative;
          overflow: hidden;
        }
        .heat-glow {
          position: absolute; inset: 0;
          background: radial-gradient(circle at 55% 45%, rgba(212,175,55,0.5), transparent 45%),
                      radial-gradient(circle at 30% 70%, rgba(212,175,55,0.25), transparent 40%);
          mix-blend-mode: screen;
        }
        .plate-icon { color: rgba(239,230,207,0.5); z-index: 1; }
        .plate-caption {
          font-family: var(--font-mono);
          font-size: 11px;
          color: rgba(239,230,207,0.55);
          z-index: 1;
          text-align: center;
          padding: 0 12px;
        }
        .stamp {
          position: absolute;
          top: 10px; right: 10px;
          border: 1.5px solid var(--gold-deep);
          border-radius: 4px;
          padding: 5px 10px 6px;
          transform: rotate(4deg);
          background: rgba(239,230,207,0.92);
          text-align: center;
        }
        .stamp-decade {
          display: block;
          font-family: var(--font-mono);
          font-weight: 600;
          font-size: 14px;
          color: var(--gold-deep);
          letter-spacing: 0.03em;
        }
        .stamp-sub {
          display: block;
          font-family: var(--font-mono);
          font-size: 8px;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: var(--gold-deep);
          opacity: 0.75;
        }
        .stamp-inline { position: static; transform: rotate(0); display: inline-block; margin-bottom: 10px; }

        .panel-col {
          background: var(--panel);
          border: 1px solid var(--teal-line);
          border-radius: 6px;
          padding: 18px 16px;
          display: flex; flex-direction: column; align-items: center; gap: 6px;
        }

        .cards-col { display: flex; flex-direction: column; gap: 12px; }
        .index-card {
          background: var(--parchment);
          color: var(--ink);
          border-radius: 3px;
          padding: 14px 15px;
          box-shadow: 0 8px 18px -8px rgba(0,0,0,0.4);
        }
        .index-card-head {
          display: flex; align-items: center; gap: 6px;
          font-family: var(--font-mono);
          font-size: 10.5px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--gold-deep);
          margin-bottom: 7px;
        }
        .index-card p {
          font-size: 13px;
          line-height: 1.55;
          margin: 0;
          color: #26332f;
        }

        .ghost-btn {
          font-family: var(--font-ui);
          font-size: 12.5px;
          font-weight: 500;
          color: var(--parchment-dim);
          background: transparent;
          border: 1px solid var(--teal-line);
          border-radius: 999px;
          padding: 9px 14px;
          cursor: pointer;
          display: flex; align-items: center; justify-content: center; gap: 6px;
          transition: all 0.2s ease;
        }
        .ghost-btn:hover { border-color: var(--gold); color: var(--gold-bright); }

        .btn-row { display: flex; gap: 10px; }
        .btn-row .ghost-btn { flex: 0 0 auto; }
        .gold-btn {
          font-family: var(--font-ui);
          font-size: 12.5px;
          font-weight: 600;
          color: var(--ink);
          background: linear-gradient(160deg, var(--gold-bright), var(--gold));
          border: 1px solid var(--gold-deep);
          border-radius: 999px;
          padding: 9px 14px;
          cursor: pointer;
          flex: 1;
          display: flex; align-items: center; justify-content: center; gap: 6px;
          transition: transform 0.15s ease, opacity 0.15s ease;
        }
        .gold-btn:hover { transform: translateY(-1px); }
        .gold-btn:disabled { opacity: 0.6; cursor: default; transform: none; }

        /* --- gauge --- */
        .gauge-wrap { position: relative; width: min(200px, 100%); }
        .gauge-svg { width: 100%; }
        .gauge-track { fill: none; stroke: rgba(239,230,207,0.12); stroke-width: 8; stroke-linecap: round; }
        .gauge-fill { fill: none; stroke: var(--gold); stroke-width: 8; stroke-linecap: round;
          transition: stroke-dasharray 1s cubic-bezier(.16,1,.3,1); }
        .gauge-needle { stroke: var(--gold-bright); stroke-width: 2.5; stroke-linecap: round; }
        .gauge-hub { fill: var(--gold-bright); }
        .gauge-readout {
          position: absolute; bottom: 6px; left: 0; right: 0;
          display: flex; align-items: baseline; justify-content: center; gap: 2px;
        }
        .gauge-number { font-family: var(--font-mono); font-size: 26px; font-weight: 500; color: var(--parchment); }
        .gauge-percent { font-family: var(--font-mono); font-size: 13px; color: var(--parchment-dim); }
        .gauge-caption {
          text-align: center;
          font-family: var(--font-mono);
          font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase;
          color: var(--parchment-dim);
          margin-top: 2px;
        }

        .prob-bars { width: 100%; margin-top: 8px; }

        /* --- darkroom thread (uncertain path) --- */
        .thread-wrap {
          display: grid;
          grid-template-columns: 0.85fr 1.3fr 1fr;
          gap: 20px;
          align-items: start;
        }
        .thread-plate {
          padding: 10px;
        }
        .thread-plate .plate-photo { height: auto; aspect-ratio: 4 / 5; }
        .thread-left {
          background: var(--panel);
          border: 1px solid var(--teal-line);
          border-radius: 6px;
          padding: 20px;
          display: flex; flex-direction: column;
        }
        .thread-head {
          margin-bottom: 14px;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }
        .thread-restart-btn { flex-shrink: 0; white-space: nowrap; }
        .thread-eyebrow {
          font-family: var(--font-mono);
          font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase;
          color: var(--gold);
        }
        .thread-head h3 {
          font-family: var(--font-display);
          font-size: 19px; font-weight: 400;
          margin: 4px 0 0;
          color: var(--parchment);
        }
        .thread-log {
          flex: 1;
          display: flex; flex-direction: column; gap: 12px;
          margin-bottom: 16px;
          min-height: 160px;
        }
        .thread-turn { display: flex; flex-direction: column; gap: 6px; }
        .bubble {
          font-size: 13px; line-height: 1.5;
          padding: 10px 13px;
          border-radius: 8px;
          max-width: 92%;
        }
        .bubble-agent {
          background: var(--panel-2);
          border: 1px solid var(--teal-line);
          color: var(--parchment);
          align-self: flex-start;
          border-top-left-radius: 2px;
        }
        .bubble-typing { border-color: var(--gold); }
        .bubble-user {
          background: var(--gold);
          color: var(--ink);
          align-self: flex-end;
          border-top-right-radius: 2px;
          font-weight: 500;
        }
        .thread-final {
          background: var(--parchment);
          color: var(--ink);
          border-radius: 4px;
          padding: 14px 15px;
        }
        .thread-final p { font-size: 13px; line-height: 1.55; margin: 0; color: #26332f; }

        .thread-input-row { display: flex; gap: 8px; }
        .thread-input {
          flex: 1;
          background: var(--bg-2);
          border: 1px solid var(--teal-line);
          border-radius: 999px;
          padding: 10px 16px;
          color: var(--parchment);
          font-family: var(--font-ui);
          font-size: 13px;
          outline: none;
        }
        .thread-input:focus { border-color: var(--gold); }
        .thread-input::placeholder { color: rgba(185,201,196,0.5); }
        .send-btn {
          width: 38px; height: 38px;
          border-radius: 50%;
          border: 1px solid var(--gold-deep);
          background: var(--gold);
          color: var(--ink);
          display: flex; align-items: center; justify-content: center;
          cursor: pointer;
          transition: transform 0.15s ease;
        }
        .send-btn:hover { transform: scale(1.06); }

        .thread-right {
          background: var(--panel);
          border: 1px solid var(--teal-line);
          border-radius: 6px;
          padding: 18px 16px;
          display: flex; flex-direction: column; align-items: center; gap: 6px;
          height: fit-content;
        }

        @media (max-width: 900px) {
          .thread-wrap { grid-template-columns: 1fr; }
        }
        @media (max-width: 760px) {
          .result-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      <div className="cl-shell">
        <header className="cl-header">
          <div className="cl-brand">
            Chrono<em>Lens</em>
          </div>
          <div className="cl-tag">Photograph dating agent</div>
        </header>

        {stage === "idle" && (
          <div className="idle-section">
            <motion.div
              className="hero-glow"
              aria-hidden="true"
              animate={{ opacity: [0.55, 1, 0.55], scale: [1, 1.06, 1] }}
              transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
            />

            <motion.div
              className="hero"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="hero-badge">
                <Sparkles size={12} strokeWidth={1.8} />
                <span>AI-powered photograph dating</span>
              </div>
              <h1>
                Every photograph <em>remembers</em> its decade.
              </h1>
              <p>
                Upload an undated photograph. ChronoLens reads the visual evidence —
                clothing, vehicles, print grain, colour tone — and dates it, showing
                its reasoning as it goes. When the evidence is ambiguous, an AI agent
                asks a few targeted questions instead of guessing.
              </p>
            </motion.div>

            <motion.div
              className="iris-stage"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            >
              <IrisAperture
                stage={stage}
                onFile={handleFile}
                previewUrl={previewUrl}
                dragActive={dragActive}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
              />
              {error && <div className="upload-error">{error}</div>}
            </motion.div>

            <motion.div
              className="how-it-works"
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: "-40px" }}
              variants={{ show: { transition: { staggerChildren: 0.1 } } }}
            >
              {HOW_IT_WORKS.map((step, i) => (
                <React.Fragment key={step.title}>
                  <motion.div
                    className="step-card"
                    variants={{
                      hidden: { opacity: 0, y: 12 },
                      show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } },
                    }}
                  >
                    <div className="step-icon">
                      <step.icon size={16} strokeWidth={1.6} />
                    </div>
                    <div className="step-num">0{i + 1}</div>
                    <h4>{step.title}</h4>
                    <p>{step.text}</p>
                  </motion.div>
                  {i < HOW_IT_WORKS.length - 1 && (
                    <ChevronRight size={16} strokeWidth={1.6} className="step-arrow" aria-hidden="true" />
                  )}
                </React.Fragment>
              ))}
            </motion.div>

            <motion.div
              className="feature-row"
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: "-40px" }}
              variants={{ show: { transition: { staggerChildren: 0.1 } } }}
            >
              {FEATURES.map((f) => (
                <motion.div
                  key={f.title}
                  className="feature-card"
                  variants={{
                    hidden: { opacity: 0, y: 12 },
                    show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } },
                  }}
                >
                  <div className="feature-icon">
                    <f.icon size={17} strokeWidth={1.6} />
                  </div>
                  <h4>{f.title}</h4>
                  <p>{f.text}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
        )}

        {stage === "analyzing" && (
          <div className="iris-stage" style={{ paddingTop: 64 }}>
            <IrisAperture stage={stage} previewUrl={previewUrl} />
            <div className="analyzing-caption">Reading visual evidence…</div>
          </div>
        )}

        <AnimatePresence mode="wait">
          {stage === "confident" && liveResult && (
            <ConfidentResult
              data={{
                imageLabel: "Your photograph",
                probs: liveResult.probs,
                overlayImage: liveResult.overlayImage,
                evidence:
                  "Highlighted regions show what the model focused on when dating this photograph.",
                context: liveResult.context,
              }}
              onReset={reset}
              onEscalate={escalateToAgent}
              escalating={escalating}
            />
          )}
          {stage === "uncertain" && liveResult && (
            <DarkroomThread
              data={{
                imageLabel: "Your photograph",
                probs: liveResult.probs,
                live: true,
                sessionId: liveResult.sessionId,
                firstQuestion: liveResult.firstQuestion,
                apiBase: API_BASE,
                previewUrl,
              }}
              onReset={reset}
            />
          )}
        </AnimatePresence>
        {error && stage !== "idle" && <div className="upload-error" style={{ margin: "20px auto 0" }}>{error}</div>}
      </div>
    </div>
  );
}
