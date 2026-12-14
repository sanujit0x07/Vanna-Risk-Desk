import { Chameleon } from "./chameleon.js";
import "./mascot.css";

/**
 * Copied from Vanna_Finance_Backend packages/shared/mascot/empty-chameleon.tsx (stylesheet path changed).
 *
 * V8 empty state (the design's Mascot.empty): the whole chameleon asleep on its tail, both eyes shut, pale skin
 * and a flat mouth, in the colour of the section it sits in. Static and decorative (the text beside it says what
 * is empty), so it renders on the server too.
 */

const hx = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mid = (a: string, b: string) =>
  "#" +
  hx(a)
    .map((v, i) => Math.round((v + hx(b)[i]!) / 2).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
const tri = (a: string, b: string) => [a, mid(a, b), b];
/** Section skins (mascot.js MOD); anything else wears the brand gradient. */
const SKIN: Record<string, string[]> = {
  earn: tri("#2FC9C1", "#11838B"),
  margin: tri("#8D61EB", "#5029A3"),
  trade: tri("#8D61EB", "#5029A3"),
  farm: tri("#FF3395", "#E2087A"),
};

export type EmptyModule = "earn" | "margin" | "trade" | "farm" | "portfolio";

export function EmptyChameleon({ module = "portfolio", width = 96, className = "" }: { module?: EmptyModule; width?: number; className?: string }) {
  const skin = SKIN[module];
  const r = Chameleon.markA({ tail: "orig", lidNear: 1, lidFar: 1, pale: true, mouth: "line", ...(skin ? { colours: skin } : { pal: "ds" }) });
  const h = Math.round((width * 90) / 140);
  return (
    <span
      className={`vm vm-empty ${className}`}
      style={{ width, height: h }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: `<svg viewBox="${r.vb}" width="${width}" height="${h}" focusable="false">${r.svg}</svg>` }}
    />
  );
}
