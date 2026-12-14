// Copied from the V8 design (1_Latest_UI/Vanna Web App V8, shared/chameleon.js) so every chameleon and share card is drawn exactly as
// designed. Changes from the design copy: `window.X =` → `globalThis.X =` (safe to import during server rendering) and an ES
// export at the end. Pure string builders: no DOM access.
/* Vanna chameleon: Option A (round 1 geometric mark) with its ring eyes and the round 1 tail.
   markA() = full body, face() = head only, the health-factor gauge.
   v3, 19 Oct 2026 (Opinder's notes):
   - The health factor is one continuous ramp along the brand gradient, not three state skins. The nose colour
     (Violet #703AE6) is the healthiest end, the tail-tip colour (Imperial Red #FC5457) is the liquidation line at 1.10,
     and below it the colour deepens to Imperial Red 700. Moving the HF slides the colour; it never jumps.
   - Moods: eyes "stars" | "x" | "spiral" | "sad" | "closed" | "happy", mouths "smile" | "line" | "frown" | "open" |
     "wavy" | "grin" | "wail", eyes also "cry" (squeezed shut), poses "belly" (belly-up, rekt), "flat" (lying on the branch) and "tilt", and "pale" skin for sleep (chameleons shut both eyes
     and turn pale at night).
   - The viewBox grows with the tongue, so a long strike is never cut off.
   Health states follow the docs: healthy means strictly above 1.10. Safe >= 1.50, Watch above 1.10, Liquidation at or below 1.10. */
(function () {
  const INK = "#111111";
  const BRAND = ["#FC5457", "#B6479E", "#703AE6"];          // the logo gradient: Imperial Red 500 to Violet 500, tail to nose
  // HF ramp stops: [hf, colour]. Liquidation line at 1.10 = the tail tip, 2.50 = the nose.
  const RAMP = [[1.0, "#B33C3E"], [1.1, "#FC5457"], [1.5, "#B6479E"], [2.5, "#703AE6"]];
  const HF_MIN = 1.0, HF_MAX = 2.5;
  const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const toHex = a => "#" + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
  const mix = (a, b, t) => { const A = hx(a), B = hx(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
  function ramp(hf) {
    const h = Math.max(HF_MIN, Math.min(HF_MAX, hf));
    for (let i = 1; i < RAMP.length; i++) if (h <= RAMP[i][0]) { const [h0, c0] = RAMP[i - 1], [h1, c1] = RAMP[i]; return mix(c0, c1, (h - h0) / (h1 - h0)); }
    return RAMP[RAMP.length - 1][1];
  }
  // skin for an account at this HF: the nose wears ramp(hf), the body runs back toward the riskier end
  const rampSkin = hf => [ramp(hf - 0.45), ramp(hf - 0.2), ramp(hf)];
  // ring on the dark dial: a lighter tint of the same colour so it reads at 24 px
  const ringOf = hf => mix(ramp(hf), "#FFFFFF", 0.38);
  const SKINS = {
    ds: BRAND, mkt: BRAND,                                     // mkt retired 18 Oct; alias of the brand skin
    safe: rampSkin(1.86), watch: rampSkin(1.32), act: rampSkin(1.06),   // compatibility: sampled from the ramp
    liq: ["#8F2F31", "#B33C3E", "#FC5457"],                    // liquidated: the red end of the ramp
    grey: ["#949494", "#595959", "#2C2C2C"]                    // kept for old renders; no longer used for losses
  };
  const RING = { safe: ringOf(1.86), watch: ringOf(1.32), act: ringOf(1.06) };
  const stateOf = hf => hf >= 1.5 ? "safe" : hf > 1.1 ? "watch" : "act";
  const LABEL = { safe: "Safe", watch: "Watch", act: "Liquidation" };
  let n = 0; const uid = p => p + "_" + (++n);
  const f = v => (Math.round(v * 100) / 100).toString();

  function grad(id, c, x1, y1, x2, y2) {
    return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">` +
      c.map((col, i) => `<stop offset="${(i / (c.length - 1)).toFixed(2)}" stop-color="${col}"/>`).join("") + `</linearGradient>`;
  }
  function sp(cx, cy, r0, r1, a0, sweep, k) {
    const p = []; for (let i = 0; i <= k; i++) { const t = i / k, a = (a0 + sweep * t) * Math.PI / 180, r = r0 + (r1 - r0) * t; p.push([cx + r * Math.cos(a), cy - r * Math.sin(a)]); } return p;
  }
  function arc(cx, cy, r, frac) {
    frac = Math.max(0, Math.min(0.999, frac));
    const a0 = -Math.PI / 2, a1 = a0 + 2 * Math.PI * frac;
    return `M${f(cx + r * Math.cos(a0))} ${f(cy + r * Math.sin(a0))} A${f(r)} ${f(r)} 0 ${frac > .5 ? 1 : 0} 1 ${f(cx + r * Math.cos(a1))} ${f(cy + r * Math.sin(a1))}`;
  }
  const hfFrac = hf => (hf - HF_MIN) / (HF_MAX - HF_MIN);
  const W = "#FFFFFF";

  // One eye = one health-factor ring: dark dial, ring (white, or the ramp arc filled to the HF), pupil that points on its own.
  // o.kind: undefined (ring eye) | "stars" | "x" | "spiral" | "sad"; o.lid: 0..1 | "happy"
  function eye(cx, cy, R, look, o, skinRef) {
    const dial = R * .84, rr = R * .6, sw = R * .2; let s = `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(dial)}" fill="${INK}"/>`;
    if (o.lid === "happy") return s + `<path d="M${f(cx - rr)} ${f(cy + rr * .35)} Q${f(cx)} ${f(cy - rr * .95)} ${f(cx + rr)} ${f(cy + rr * .35)}" stroke="${W}" stroke-width="${f(sw * .85)}" stroke-linecap="round" fill="none"/>`;
    if (o.lid >= .98 || o.kind === "closed") return s + `<path d="M${f(cx - rr)} ${f(cy)} Q${f(cx)} ${f(cy + rr * .55)} ${f(cx + rr)} ${f(cy)}" stroke="${W}" stroke-width="${f(sw * .8)}" stroke-linecap="round" fill="none"/>`;
    if (o.kind === "cry") return s + `<path d="M${f(cx - rr * 1.05)} ${f(cy - rr * .45)} L${f(cx)} ${f(cy + rr * .3)} L${f(cx + rr * 1.05)} ${f(cy - rr * .45)}" stroke="${W}" stroke-width="${f(sw * .9)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    if (o.kind === "x") { const k = rr * .78; return s + `<path d="M${f(cx - k)} ${f(cy - k)} L${f(cx + k)} ${f(cy + k)} M${f(cx + k)} ${f(cy - k)} L${f(cx - k)} ${f(cy + k)}" stroke="${W}" stroke-width="${f(sw * .95)}" stroke-linecap="round"/>`; }
    if (o.kind === "spiral") { const p = sp(cx, cy, rr * 1.05, 0.4, 90, 760, 60); return s + `<path d="M${p.map(q => f(q[0]) + " " + f(q[1])).join(" L")}" stroke="${W}" stroke-width="${f(sw * .55)}" stroke-linecap="round" fill="none"/>`; }
    if (o.kind === "stars") { // a five-point star in place of the pupil, ring still showing the HF if there is one
      const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? rr * .42 : rr * 1.02; pts.push(f(cx + r * Math.cos(a)) + "," + f(cy + r * Math.sin(a))); }
      return s + `<polygon points="${pts.join(" ")}" fill="#FFD25A" stroke="#FFD25A" stroke-width="${f(sw * .35)}" stroke-linejoin="round"/>`;
    }
    const ringCol = o.hf !== undefined && o.state ? ringOf(o.hf) : null;
    if (ringCol) {
      s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" stroke="${W}" stroke-opacity=".18" stroke-width="${f(sw)}" fill="none"/>`;
      s += `<path d="${arc(cx, cy, rr, Math.max(hfFrac(o.hf), .04))}" stroke="${ringCol}" stroke-width="${f(sw)}" stroke-linecap="round" fill="none"/>`;
    } else s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" stroke="${W}" stroke-width="${f(sw)}" fill="none"/>`;
    const lk = o.kind === "sad" ? [look[0] * .4, .8] : look;
    s += `<circle cx="${f(cx + lk[0] * R * .3)}" cy="${f(cy + lk[1] * R * .3)}" r="${f(R * .22)}" fill="${W}"/>`;
    const lid = o.kind === "sad" ? Math.max(o.lid || 0, .5) : o.lid;
    if (lid > 0) { // upper lid in skin colour (sad = a heavy half lid with the pupil looking down)
      const h = dial * 2 * lid, cid = uid("lid");
      s += `<clipPath id="${cid}"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(dial + .2)}"/></clipPath><rect x="${f(cx - dial - 1)}" y="${f(cy - dial - 1)}" width="${f(dial * 2 + 2)}" height="${f(h + 1)}" fill="url(#${skinRef})" clip-path="url(#${cid})"/>`;
      s += `<path d="M${f(cx - dial * .92)} ${f(cy - dial + h)} L${f(cx + dial * .92)} ${f(cy - dial + h)}" stroke="${INK}" stroke-width="${f(sw * .5)}" stroke-linecap="round"/>`;
    }
    return s;
  }
  function tailPath(kind) {
    if (kind === "orig") return { pts: sp(26, 62, 21, 7, 80, 330, 60), w0: 11, w1: 11 };
    const coil = kind === "spiral" ? sp(12, 60, 13, 4, 100, 420, 70) : sp(11, 60, 11, 8, 100, 250, 40);
    const e = coil[0], lead = [];
    for (let i = 0; i < 14; i++) { const t = i / 14, u = 1 - t; lead.push([u * u * 31 + 2 * u * t * 19 + t * t * e[0], u * u * 43 + 2 * u * t * 49 + t * t * e[1]]); }
    return { pts: lead.concat(coil), w0: 12, w1: kind === "spiral" ? 3.5 : 4.5 };
  }
  function stroke(pts, w0, w1, paint) {
    if (w0 === w1) return `<path d="M${pts.map(p => f(p[0]) + " " + f(p[1])).join(" L")}" stroke="${paint}" stroke-width="${w0}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    let s = ""; for (let i = 0; i < pts.length - 1; i++) { const w = w0 + (w1 - w0) * (i / (pts.length - 2)); s += `<path d="M${f(pts[i][0])} ${f(pts[i][1])} L${f(pts[i + 1][0])} ${f(pts[i + 1][1])}" stroke="${paint}" stroke-width="${f(w)}" stroke-linecap="round"/>`; } return s;
  }
  const MOUTH = {
    smile: `<path d="M125.5 41 Q115 50 103.5 46" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none"/>`,
    line: `<path d="M125.5 41 Q115 48.5 104 48.5" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none"/>`,
    frown: `<path d="M125 43.5 Q115 42 104 49" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" fill="none"/>`,
    open: `<path d="M107 46 L125 39 L120 49 Z" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
    grin: `<path d="M104 45 Q114 53 126 40 L121 49 Q113 52 104 45 Z" fill="${INK}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`,
    wail: `<path d="M103 46 Q111 60 123 53 L127 40 Z" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
    wavy: `<path d="M125 43 Q122 40 119 43 T113 43 T107 44 T103 46" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none"/>`
  };
  const NEAR = [103, 30, 11.5], FAR = [116.5, 17.5, 7.5];
  function parts(o, g) {
    const P = `url(#${g})`; let b = "";
    if (o.tail !== false) { const t = tailPath(o.tail || "orig"); b += stroke(t.pts, t.w0, t.w1, P); }
    b += `<path d="M30 42 C 38 22 66 16 92 25" stroke="${P}" stroke-width="21" stroke-linecap="round" fill="none"/>`;
    if (o.legs !== false) b += `<path d="M48 36 L51 64" stroke="${P}" stroke-width="8" stroke-linecap="round"/><path d="M84 36 L87 64" stroke="${P}" stroke-width="8" stroke-linecap="round"/>`;
    b += `<path d="M86 12 L124 36 L118 46 L100 50 L88 40 Z" fill="${P}" stroke="${P}" stroke-width="8" stroke-linejoin="round"/>`;
    const m = o.mouth === undefined ? "smile" : o.mouth;
    if (MOUTH[m]) b += MOUTH[m];
    if (o.tongue) { const L = typeof o.tongue === "number" ? o.tongue : 13; b += `<path d="M121 43 L${f(121 + L)} 43" stroke="#FF3395" stroke-width="3.2" stroke-linecap="round"/><circle cx="${f(122 + L)}" cy="43" r="3.6" fill="#FF3395"/>`; }
    const e = { state: o.state, hf: o.hf };
    if (o.small) { b += `<circle cx="103" cy="30" r="${f(NEAR[2] * .7)}" fill="${INK}"/><circle cx="101.6" cy="29.2" r="${f(NEAR[2] * .3)}" fill="#FFFFFF"/>`; return b; }
    const kN = o.eyeNear || o.eyes, kF = o.eyeFar || o.eyes;
    if (o.far !== false) { b += `<circle cx="${FAR[0]}" cy="${FAR[1]}" r="${f(FAR[2] * 1.18)}" fill="${P}"/>` + eye(FAR[0], FAR[1], FAR[2], o.lookFar || [.7, -.4], Object.assign({}, e, { lid: o.lidFar || 0, kind: kF }), g); }
    b += `<circle cx="${NEAR[0]}" cy="${NEAR[1]}" r="${f(NEAR[2] * 1.12)}" fill="${P}"/>` + eye(NEAR[0], NEAR[1], NEAR[2], o.lookNear || [-.7, -.1], Object.assign({}, e, { lid: o.lidNear || 0, kind: kN }), g);
    return b;
  }
  function skinOf(o) {
    let c;
    if (o.colours) c = o.colours;
    else if (o.hf !== undefined && o.skinFollowsState !== false) c = rampSkin(o.hf);
    else c = SKINS[o.pal || "ds"] || BRAND;
    return o.pale ? c.map(x => mix(x, "#FFFFFF", typeof o.pale === "number" ? o.pale : 0.42)) : c;
  }
  function pose(o, body) {
    if (o.pose === "belly") return `<g transform="translate(0 94) scale(1 -1)">${body}</g>`;   // belly-up, legs in the air
    if (o.pose === "tilt") return `<g transform="rotate(-10 70 46)">${body}</g>`;
    if (o.pose === "flat") return `<g transform="translate(0 50) scale(1.12 .42) translate(-6 0)">${body}</g>`;   // flattened onto the branch, cartoon style
    return body;
  }
  // Full body. o: {pal, colours, hf, state, tail, legs, mouth, far, eyes, eyeNear, eyeFar, lookNear, lookFar, lidNear, lidFar,
  //               tongue, small, pale, pose, extra, mono, vb}
  function markA(o = {}) {
    if (o.hf !== undefined && !o.state) o = Object.assign({}, o, { state: stateOf(o.hf) });
    const g = uid("a"); const c = o.mono ? [o.mono, o.mono] : skinOf(o);
    const L = o.tongue ? (typeof o.tongue === "number" ? o.tongue : 13) : 0;
    const right = Math.max(140, 122 + L + 6);
    const vb = o.vb || (o.pose === "belly" ? `0 4 ${right} 94` : `0 2 ${right} 90`);
    return { vb, svg: `<defs>${grad(g, c, 10, 84, 128, 8)}</defs>${pose(o, parts(o, g))}${o.extra || ""}` };
  }
  // Head only: the health-factor gauge. o: {hf, pal, colours, tile, round, lookNear, lookFar, eyes, mouth, lidNear}
  function face(o = {}) {
    if (o.hf !== undefined && !o.state) o = Object.assign({}, o, { state: stateOf(o.hf) });
    const g = uid("f"), cp = uid("fc"), c = skinOf(o);
    const clip = o.round === false ? `<rect x="68" y="-5" width="70" height="70" rx="16"/>` : `<circle cx="103" cy="30" r="35"/>`;
    let s = `<defs>${grad(g, c, 10, 84, 128, 8)}<clipPath id="${cp}">${clip}</clipPath></defs><g clip-path="url(#${cp})">`;
    if (o.tile !== null) s += `<rect x="60" y="-10" width="90" height="90" fill="${o.tile || "#1E1E1E"}"/>`;
    s += parts(Object.assign({ legs: false, tail: false, lookNear: [.6, .2], lookFar: [.1, .4] }, o), g) + `</g>`;
    return { vb: "68 -5 70 70", svg: s };
  }
  globalThis.Chameleon = { markA, face, stateOf, LABEL, RING, SKINS, BRAND, RAMP, ramp, rampSkin, ringOf, mix, hfFrac };
})();

export const Chameleon = globalThis.Chameleon;
