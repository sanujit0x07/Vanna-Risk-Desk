export type LoanStatus = "safe" | "close" | "liquidated";

/** Safe, close (within 10% of the threshold price) or liquidated, for a loan of `debt` against `collateralValue`. */
export function statusOf(debt: number, collateralValue: number, threshold: number): LoanStatus {
  if (debt <= 0) return "safe";
  const ltv = debt / collateralValue;
  if (ltv >= threshold) return "liquidated";
  return 1 - ltv / threshold < 0.1 ? "close" : "safe";
}

const LOOK: Record<LoanStatus, { label: string; mark: string }> = {
  safe: { label: "Safe", mark: "bg-blue-800" },
  close: { label: "Close to liquidation", mark: "bg-red-500" },
  liquidated: { label: "Liquidated", mark: "bg-red-700" },
};

/** Status with a shape and a word, never color alone. */
export function Status({ status }: { status: LoanStatus }) {
  const l = LOOK[status];
  return (
    <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
      <span aria-hidden className={`inline-block size-2.5 ${l.mark} ${status === "safe" ? "rounded-full" : status === "close" ? "rotate-45" : ""}`} />
      {l.label}
    </span>
  );
}
