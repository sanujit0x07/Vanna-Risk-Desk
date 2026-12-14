import { ImageResponse } from "next/og";
import { getReplaySummaries, getTokens } from "@/lib/data";

export const dynamic = "force-dynamic";
export const alt = "Risk Desk by Vanna: lending parameters for Solana tokens";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const MARK = [
  "M59.9886 16.0614C63.1147 13.6729 67.3757 13.3951 70.7757 15.3581C74.1757 17.3211 76.0413 21.1361 75.4986 25.0161L72.1417 49.0153L72.1454 49.0174L65.6912 95.1595L102.868 66.755L114.107 73.2444L68.4972 108.093C65.3711 110.481 61.11 110.759 57.7101 108.796C54.3101 106.833 52.4445 103.018 52.9872 99.138L56.3441 75.1388L56.3404 75.1367L62.7946 28.9947L25.6183 57.3991L14.3784 50.9098L59.9886 16.0614Z",
  "M25.6183 57.3991L36.003 63.3948L33.9183 78.2994L45.9557 69.141L56.3404 75.1367L36.6411 90.1879C33.7348 92.4085 29.7734 92.6668 26.6125 90.8418C23.4545 89.0185 21.7201 85.4763 22.2206 81.872L25.6183 57.3991Z",
  "M102.868 66.755L92.4828 60.7594L94.5675 45.8547L82.5301 55.0131L72.1454 49.0174L91.8447 33.9662C94.751 31.7457 98.7124 31.4874 101.873 33.3123C105.031 35.1356 106.766 38.6778 106.265 42.2822L102.868 66.755Z",
];

/** Share card with live numbers; falls back to the plain card when the database is unreachable. */
export default async function OpengraphImage() {
  let stats: { label: string; value: string }[] = [];
  try {
    const [tokens, replays] = await Promise.all([getTokens(), getReplaySummaries()]);
    const runs = Object.values(replays);
    const flatBad = runs.reduce((s, r) => s + (r?.flat.badDebtUsd ?? 0), 0);
    const rdBad = runs.reduce((s, r) => s + (r?.riskDesk.badDebtUsd ?? 0), 0);
    const usd = (x: number) => x === 0 ? "$0" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(x);
    stats = [
      { label: "Tokens scored", value: String(tokens.length) },
      { label: "Listable", value: String(tokens.filter((t) => t.params.listable).length) },
      { label: "Bad debt, flat 75%", value: usd(flatBad) },
      { label: "Bad debt, Risk Desk", value: usd(rdBad) },
    ];
  } catch {
    stats = [];
  }

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#111111", color: "#f4f4f4", padding: 72 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="11.39 9.22 105.71 105.71">
            <defs>
              <linearGradient id="g" x1="44.21" y1="0.02" x2="128.49" y2="50.57" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#fc5457" />
                <stop offset="1" stopColor="#703ae6" />
              </linearGradient>
            </defs>
            {MARK.map((d) => (
              <path key={d.slice(0, 12)} d={d} fill="url(#g)" />
            ))}
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 44, fontWeight: 700 }}>Risk Desk</div>
            <div style={{ fontSize: 24, color: "#a9a9a9" }}>by Vanna</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.1, maxWidth: 980 }}>Lending parameters for Solana tokens, proven by replay.</div>
          <div style={{ fontSize: 26, color: "#a9a9a9" }}>Max LTV, liquidation threshold, bonus and supply cap. Published onchain.</div>
        </div>
        <div style={{ display: "flex", gap: 20 }}>
          {stats.map((s, i) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column", flex: 1, border: "1px solid #2c2c2c", borderRadius: 20, padding: "18px 22px", background: "#1a1a1a" }}>
              <div style={{ fontSize: 20, color: "#a9a9a9" }}>{s.label}</div>
              <div style={{ fontSize: 40, fontWeight: 700, color: i === 3 ? "#9f7bee" : i === 2 ? "#fd8c8e" : "#f4f4f4" }}>{s.value}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
