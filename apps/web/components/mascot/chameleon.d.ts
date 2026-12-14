/** Types for ./chameleon.js (the V8 design's chameleon drawing, copied unchanged). */
export type Look = [number, number];
export interface FaceOptions {
  hf?: number;
  state?: "safe" | "watch" | "act";
  pal?: string;
  colours?: string[];
  tile?: string | null;
  round?: boolean;
  lookNear?: Look;
  lookFar?: Look;
  lidNear?: number | "happy";
  lidFar?: number | "happy";
  eyes?: string;
  mouth?: string;
  tongue?: number;
}
export interface Drawn {
  vb: string;
  svg: string;
}
export interface ChameleonApi {
  face(o?: FaceOptions): Drawn;
  markA(o?: FaceOptions & Record<string, unknown>): Drawn;
  stateOf(hf: number): "safe" | "watch" | "act";
  LABEL: Record<"safe" | "watch" | "act", string>;
  ramp(hf: number): string;
  ringOf(hf: number): string;
  BRAND: string[];
}
export declare const Chameleon: ChameleonApi;
