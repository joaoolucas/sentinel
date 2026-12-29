"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { layoutFibres, radiusFor, tipRadius, toneFor, type Fibre } from "@/lib/iris";
import { gradeFor } from "@/lib/scanner/score";

const TAU = Math.PI * 2;
/** The reading line points left, towards the text. */
const MERIDIAN = Math.PI;
const SPEED = TAU / 900; // one turn in 15 minutes
const READ_EVERY = 3200;
const INTRO = 1500;
const RINGS: [number, string][] = [[40, "D"], [60, "C"], [75, "B"], [90, "A"]];

const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface Props {
  fibres: Fibre[];
  /** Capability bits to single out. 0 shows every server. */
  highlight?: number;
  scanning?: boolean;
}

export function SurveyIris({ fibres, highlight = 0, scanning = false }: Props) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useMemo(() => layoutFibres(fibres), [fibres]);
  const [current, setCurrent] = useState(() => nearest(layout.angles, MERIDIAN));
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);

  // The draw loop reads live values from here, so React renders only when the readout changes.
  const live = useRef({ rotation: 0, highlight, mix: highlight ? 1 : 0, shown: highlight, scanning, paused, picked: -1, current, turnTo: null as number | null, dirty: true });
  useEffect(() => {
    Object.assign(live.current, { highlight, scanning, paused, current, dirty: true });
    if (highlight) live.current.shown = highlight;
  }, [highlight, scanning, paused, current]);

  // Part of the disc is outside the page, so turn it until the singled-out servers face the text.
  useEffect(() => {
    if (!highlight) return;
    let [x, y] = [0, 0];
    fibres.forEach((f, i) => {
      if (!(f.caps & highlight)) return;
      x += Math.cos(layout.angles[i]);
      y += Math.sin(layout.angles[i]);
    });
    live.current.turnTo = wrap(MERIDIAN - Math.atan2(y, x));
    live.current.dirty = true;
  }, [highlight, fibres, layout]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const font = getComputedStyle(el).fontFamily;
    let size = 0;
    let frame = 0;
    let visible = true;
    let last = performance.now();
    let began = 0;
    let lastRead = last;
    let readNow = false;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const s = live.current;
      const dt = Math.min(64, now - last);
      last = now;
      if (!visible || size === 0) return;
      if (!began) began = now;

      const motion = !still.matches;
      const intro = motion ? Math.min(1, (now - began) / INTRO) : 1;
      const turning = motion && !s.paused && s.picked < 0 && !document.hidden;
      if (turning) s.rotation = wrap(s.rotation + SPEED * (dt / 1000) * (s.scanning ? 60 : 1));
      if (s.turnTo !== null) {
        const left = wrap(s.turnTo - s.rotation + Math.PI) - Math.PI;
        const arrived = !motion || Math.abs(left) < 0.004;
        s.rotation = wrap(s.rotation + (arrived ? left : left * Math.min(1, dt / 220)));
        if (arrived) {
          s.turnTo = null;
          readNow = true;
        }
        s.dirty = true;
      }
      const target = s.highlight ? 1 : 0;
      const before = s.mix;
      s.mix = motion ? s.mix + (target - s.mix) * Math.min(1, dt / 90) : target;
      if (Math.abs(target - s.mix) < 0.004) s.mix = target;
      if (!turning && intro === 1 && before === s.mix && !s.dirty) return;
      s.dirty = false;

      if (readNow || (turning && !s.scanning && now - lastRead > READ_EVERY)) {
        lastRead = now;
        readNow = false;
        setManual(false);
        setCurrent(nearest(layout.angles, wrap(MERIDIAN - s.rotation), (i) => !s.highlight || (fibres[i].caps & s.highlight) !== 0));
      }
      paint(ctx, size, s, intro);
    };

    const paint = (c: CanvasRenderingContext2D, px: number, s: typeof live.current, intro: number) => {
      const dpr = el.width / px;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, px, px);
      c.translate(px / 2, px / 2);
      const R = (px / 2) * 0.885;
      const unit = px / 760;

      c.lineWidth = 1;
      c.strokeStyle = "rgba(232,236,226,.13)";
      for (const [score] of RINGS) {
        c.beginPath();
        c.arc(0, 0, R * radiusFor(score), 0, TAU);
        c.stroke();
      }

      const fibreAt = (i: number, on: boolean) => {
        const fibre = fibres[i];
        const a = layout.angles[i] + s.rotation;
        const grow = easeOut(Math.min(1, Math.max(0, intro * 1.9 - (layout.angles[i] / TAU) * 0.9)));
        if (grow === 0) return;
        const r = R * (1 - (1 - radiusFor(fibre.score)) * grow);
        const match = s.shown === 0 || (fibre.caps & s.shown) !== 0;
        let alpha = match ? 1 : 1 - s.mix * 0.8;
        if (s.scanning) alpha *= 0.25 + 0.75 * Math.pow(1 - wrap(MERIDIAN - a) / TAU, 6);
        const [x, y] = [Math.cos(a), Math.sin(a)];
        c.strokeStyle = c.fillStyle = toneFor(fibre.score);
        c.globalAlpha = on ? 1 : alpha * 0.62;
        c.lineWidth = on ? 2 : Math.max(0.7, 1.05 * unit);
        c.beginPath();
        c.moveTo(x * R, y * R);
        c.lineTo(x * r, y * r);
        c.stroke();
        c.globalAlpha = on ? 1 : alpha;
        c.beginPath();
        c.arc(x * r, y * r, tipRadius(fibre.stars) * Math.max(0.62, unit) + (on ? 1.5 : 0), 0, TAU);
        c.fill();
        c.globalAlpha = 1;
      };
      for (let i = 0; i < fibres.length; i++) if (i !== s.current) fibreAt(i, false);

      // Sector scale on the rim, with labels where the arc is long enough to hold one.
      c.font = `500 ${Math.max(9, 10.5 * unit)}px ${font}`;
      c.textBaseline = "middle";
      for (const sector of layout.sectors) {
        c.strokeStyle = "rgba(232,236,226,.55)";
        c.beginPath();
        c.arc(0, 0, R + 7 * unit, sector.from + s.rotation, sector.to + s.rotation);
        c.stroke();
        const text = `${sector.label} ${sector.count}`;
        if ((sector.to - sector.from) * R > c.measureText(text).width + 14) {
          curvedText(c, text, (sector.from + sector.to) / 2 + s.rotation, R + 22 * unit);
        }
      }

      // Reading line and grade scale.
      c.strokeStyle = "#c9f655";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(-R * radiusFor(0), 0);
      c.lineTo(-R - 7 * unit, 0);
      c.stroke();
      c.textAlign = "center";
      for (const [score, grade] of RINGS) {
        const x = -R * radiusFor(score);
        c.fillStyle = "#0b0d0b";
        c.fillRect(x - 6, 5, 12, 14);
        c.fillStyle = "#c9f655";
        c.fillRect(x - 0.5, -4, 1, 8);
        c.fillText(grade, x, 12.5);
      }
      // Last, so the scale never hides the server being read.
      if (!s.scanning && fibres[s.current]) fibreAt(s.current, true);
    };

    const resize = new ResizeObserver(([entry]) => {
      size = entry.contentRect.width;
      const dpr = Math.min(2, devicePixelRatio || 1);
      el.width = el.height = Math.round(size * dpr);
      live.current.dirty = true;
    });
    resize.observe(el);
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      live.current.dirty = true;
    });
    seen.observe(el);
    const repaint = () => (live.current.dirty = true);
    document.fonts.ready.then(repaint);
    still.addEventListener("change", repaint);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      still.removeEventListener("change", repaint);
    };
  }, [fibres, layout]);

  const pick = (i: number) => {
    live.current.picked = i;
    setManual(true);
    setCurrent(i);
  };
  const locate = (e: React.PointerEvent | React.MouseEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2];
    const r = Math.hypot(x, y) / (box.width / 2);
    if (r > 1 || r < 0.28) return -1;
    return nearest(layout.angles, wrap(Math.atan2(y, x) - live.current.rotation), (i) => !highlight || (fibres[i].caps & highlight) !== 0);
  };
  const step = (by: number) => {
    let i = current;
    do i = (i + by + fibres.length) % fibres.length;
    while (highlight && !(fibres[i].caps & highlight) && i !== current);
    pick(i);
  };

  const server = fibres[current];
  if (!server) return null;
  const open = (i: number) => router.push(`/r/${fibres[i].repo}`);

  return (
    <div className="survey-iris" data-scanning={scanning || undefined}>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`Scores of ${fibres.length} popular MCP servers. Use the arrow keys to move between servers and Enter to open a report. The ranking page has the same data as a table.`}
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          const i = locate(e);
          if (i >= 0 && i !== live.current.picked) pick(i);
          e.currentTarget.style.cursor = i >= 0 ? "pointer" : "default";
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") live.current.picked = -1;
        }}
        onBlur={() => (live.current.picked = -1)}
        onClick={(e) => {
          const i = locate(e);
          if (i < 0) return;
          // On touch the first tap reads a server and the second one opens it.
          if (i === live.current.picked) open(i);
          else pick(i);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowDown") step(1);
          else if (e.key === "ArrowLeft" || e.key === "ArrowUp") step(-1);
          else if (e.key === "Enter") open(current);
          else return;
          e.preventDefault();
        }}
      />
      <div className="readout" aria-live={manual ? "polite" : "off"}>
        {scanning ? (
          <p className="readout-name">Opening the report</p>
        ) : (
          <>
            <p className="readout-rank">No. {server.rank}</p>
            <p className="readout-score" data-grade={gradeFor(server.score)}>{server.score}<span>{gradeFor(server.score)}</span></p>
            <p className="readout-name">{server.repo.split("/")[1]}</p>
            <p className="readout-owner">{server.repo.split("/")[0]}</p>
          </>
        )}
      </div>
      <button type="button" className="iris-pause" aria-pressed={paused} onClick={() => setPaused(!paused)}>
        {paused ? "Resume rotation" : "Pause rotation"}
      </button>
    </div>
  );
}

/** Index of the angle closest to `at`, among those that pass the test. */
function nearest(angles: number[], at: number, test: (i: number) => boolean = () => true): number {
  let best = 0;
  let distance = Infinity;
  for (let i = 0; i < angles.length; i++) {
    const d = Math.abs(wrap(angles[i] - at + Math.PI) - Math.PI);
    if (d < distance && test(i)) [best, distance] = [i, d];
  }
  return best;
}

function curvedText(c: CanvasRenderingContext2D, text: string, middle: number, radius: number) {
  const below = Math.sin(middle) > 0;
  const width = c.measureText(text).width;
  const direction = below ? -1 : 1;
  let a = middle - (direction * width) / 2 / radius;
  c.fillStyle = "rgba(232,236,226,.82)";
  c.textAlign = "center";
  for (const letter of text) {
    const w = c.measureText(letter).width / radius;
    a += (direction * w) / 2;
    c.save();
    c.rotate(a + (below ? -Math.PI / 2 : Math.PI / 2));
    c.fillText(letter, 0, below ? radius : -radius);
    c.restore();
    a += (direction * w) / 2;
  }
}
