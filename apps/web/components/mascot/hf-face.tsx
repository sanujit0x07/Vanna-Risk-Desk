"use client";

import { useEffect, useRef, useState } from "react";
import { Chameleon, type FaceOptions, type Look } from "./chameleon.js";
import "./mascot.css";

/**
 * Copied from Vanna_Finance_Backend packages/shared/mascot/hf-face.tsx. Changes: dark mode is read from the `dark` class on
 * <html> (Risk Desk has no theme context) and `label` can replace the built-in aria label.
 *
 * The V8 health-factor face: the Vanna chameleon's head, drawn by the design's chameleon.js. The skin follows the
 * health-factor ramp (violet when healthy, red at the 1.10 liquidation line) and the near eye's ring fills to the
 * live value. As in the design it blinks every 4–7 s and each eye glances on its own; on top of that both eyes
 * follow the mouse anywhere on the page, then drift back to glancing a few seconds after it stops.
 *
 * - `hf`: the account's health factor. No debt (Infinity, ≥ 100, null) draws the brand-skin face with plain rings.
 * - One shared requestAnimationFrame loop drives every face on the page; it pauses while the tab is hidden and
 *   does nothing for users who prefer reduced motion (the face is then static).
 * - The SVG is built from numbers by chameleon.js, never from user text, so injecting it is safe.
 */

const VB = { x: 68, y: -5, w: 70, h: 70 };
/** Eye centres in the face's viewBox (chameleon.js NEAR / FAR). */
const EYES: [number, number][] = [
  [103, 30],
  [116.5, 17.5],
];
const BASE: [Look, Look] = [
  [0.6, 0.2],
  [0.1, 0.4],
];
/** Lighter backing disc on dark pages (mascot.js DARK_TILE); the rim comes from mascot.css. */
const DARK_TILE = "#2E2C35";
const LIQ = 1.1;

/** Health factor to draw, or null for "no debt". */
const live = (hf: number | null | undefined) => (hf != null && Number.isFinite(hf) && hf < 100 ? Math.round(hf * 100) / 100 : null);

/** Give the eye ring arcs a path length so they can fill on entry (mascot.js ringify). */
const ringify = (s: string) => s.replace(/<path d="(M[^"]+ A[^"]+)" stroke="(#[0-9A-Fa-f]{6})"/g, '<path class="vm-r" pathLength="100" d="$1" stroke="$2"');

interface FaceState {
  el: HTMLElement;
  opts: FaceOptions;
  size: number;
  look: [Look, Look];
  target: [Look, Look];
  lid: number;
  blinkAt: number;
  glanceAt: [number, number];
  painted: string;
  first: boolean;
  /** Drawn mirrored (facing left); the pointer maths below mirrors with it. */
  mirror: boolean;
}

function paint(f: FaceState) {
  const o: FaceOptions = { ...f.opts, lookNear: f.look[0], lookFar: f.look[1] };
  if (f.lid > 0) o.lidNear = o.lidFar = f.lid;
  const r = Chameleon.face(o);
  const svg = `<svg viewBox="${r.vb}" width="${f.size}" height="${f.size}"${f.first ? ' class="vm-fill"' : ""} aria-hidden="true" focusable="false">${ringify(r.svg)}</svg>`;
  if (svg === f.painted) return;
  f.painted = svg;
  f.el.innerHTML = svg;
  f.first = false;
}

/* ---------- one loop for every face ---------- */
const faces = new Set<FaceState>();
const pointer = { x: 0, y: 0, at: -Infinity };
let raf = 0;
const FOLLOW_MS = 3000;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const rnd = (): Look => [Math.random() * 1.6 - 0.8, Math.random() * 1.2 - 0.6];
const near = (a: Look, b: Look) => Math.abs(a[0] - b[0]) < 0.004 && Math.abs(a[1] - b[1]) < 0.004;

function tick(now: number) {
  raf = 0;
  if (!faces.size || document.hidden) return;
  const following = now - pointer.at < FOLLOW_MS;
  faces.forEach((f) => {
    const box = f.el.getBoundingClientRect();
    if (!box.width || box.bottom < 0 || box.top > innerHeight) return;
    // blink: 120 ms every 4–7 s
    if (now >= f.blinkAt) {
      const t = now - f.blinkAt;
      if (t >= 120) {
        f.lid = 0;
        f.blinkAt = now + 4000 + Math.random() * 3000;
      } else f.lid = Math.min(t < 60 ? t / 60 : 1 - (t - 60) / 60, 0.99);
    }
    for (let i = 0; i < 2; i++) {
      if (following) {
        // point each pupil at the cursor: direction from the eye's centre on screen, length easing up to 1
        // Mirrored face: the eye sits at the opposite x on screen, and a pupil drawn "right" moves left.
        const fx = (EYES[i]![0] - VB.x) / VB.w;
        const ex = box.left + (f.mirror ? 1 - fx : fx) * box.width;
        const ey = box.top + ((EYES[i]![1] - VB.y) / VB.h) * box.height;
        const dx = pointer.x - ex;
        const dy = pointer.y - ey;
        const d = Math.hypot(dx, dy) || 1;
        const m = Math.min(1, d / 160);
        f.target[i] = [((f.mirror ? -dx : dx) / d) * m, (dy / d) * m];
      } else if (now >= f.glanceAt[i]!) {
        f.target[i] = rnd();
        f.glanceAt[i] = now + 1500 + Math.random() * 1500;
      }
      // ease toward the target (~300 ms)
      const a = f.look[i]!;
      const b = f.target[i]!;
      f.look[i] = near(a, b) ? b : [a[0] + (b[0] - a[0]) * 0.18, a[1] + (b[1] - a[1]) * 0.18];
    }
    paint(f);
  });
  raf = requestAnimationFrame(tick);
}
const start = () => {
  if (!raf && faces.size && !reduced()) raf = requestAnimationFrame(tick);
};
const onMove = (e: PointerEvent) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.at = performance.now();
  start();
};
const onVisible = () => {
  if (!document.hidden) start();
};

/**
 * The chameleon is drawn facing right. It always looks toward the health factor it stands for (V23 design): next to the number on
 * its right (Options / Perps header, Margin, Spot, Farm) it faces right as drawn; in the Portfolio card's right corner, with the
 * number on its left, pass `mirror` to face it left (design `.pf-face{transform:scaleX(-1)}`). Its eyes still follow the pointer
 * correctly either way. (Until 2026-11-23 `mirror` defaulted on, so every header face looked away from its number.)
 */
export function HfFace({
  hf,
  size = 56,
  className = "",
  mirror = false,
  label: labelOverride,
}: {
  hf: number | null | undefined;
  size?: number;
  className?: string;
  mirror?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const isDark = useDarkClass();
  const h = live(hf);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opts: FaceOptions = h == null ? { pal: "ds" } : { hf: h };
    if (isDark) opts.tile = DARK_TILE;
    const now = performance.now();
    const f: FaceState = {
      el,
      opts,
      size,
      look: [BASE[0], BASE[1]],
      target: [BASE[0], BASE[1]],
      lid: 0,
      blinkAt: now + 2500 + Math.random() * 2500,
      glanceAt: [now + 1200 + Math.random() * 600, now + 2100 + Math.random() * 600],
      painted: "",
      first: true,
      mirror,
    };
    paint(f);
    faces.add(f);
    if (faces.size === 1) {
      addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("visibilitychange", onVisible);
    }
    start();
    return () => {
      faces.delete(f);
      if (!faces.size) {
        removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVisible);
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      }
    };
  }, [h, size, isDark, mirror]);

  const label = labelOverride ?? (
    h == null ? "No debt" : h <= LIQ ? `Health factor ${h.toFixed(2)}, at the liquidation line` : `Health factor ${h.toFixed(2)}, ${Chameleon.LABEL[Chameleon.stateOf(h)]}`);
  return (
    <span
      ref={ref}
      className={`vm vm-face ${className}`}
      style={{ width: size, height: size, transform: mirror ? "scaleX(-1)" : undefined }}
      role="img"
      aria-label={label}
    />
  );
}

/** Whether <html> carries the `dark` class, kept in step with the theme toggle. */
function useDarkClass() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

/** "Safe" / "Watch" / "Liquidation" for a health factor, or null without debt. */
export function hfStateLabel(hf: number | null | undefined): string | null {
  const h = live(hf);
  return h == null ? null : Chameleon.LABEL[Chameleon.stateOf(h)];
}
