// Colours in the way paper shows them: darker in the shade without turning grey.
import { clamp } from "./vec";

type Triple = [number, number, number];
const split = (hex: string): Triple => {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
  const value = Number.parseInt(full.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
const toLinear = (value: number) => (value <= 10.31475 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4);
const fromLinear = (value: number) => Math.round(255 * clamp(value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055, 0, 1));
const join = (triple: Triple) => `#${triple.map((value) => fromLinear(value).toString(16).padStart(2, "0")).join("")}`;

export const isHex = (text: unknown): text is string => typeof text === "string" && /^#[0-9a-f]{6}$/i.test(text);

/** Lightness, strength and hue as the eye sees them (OKLCH). */
function toEye(hex: string): Triple {
  const [r, g, b] = split(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const [L, A, B] = [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function fromEye([L, C, H]: Triple): string {
  const [A, B] = [C * Math.cos(H), C * Math.sin(H)];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return join([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]);
}

/** Paper in the shade (0 to 1) or in full light (0 to -1). White turns blue in the shade, yellow turns orange. */
export function tone(hex: string, shade: number): string {
  const [L, C, H] = toEye(hex);
  if (shade <= 0) return fromEye([L + (1 - L) * -shade * 0.35, C * (1 + shade * 0.12), H]);
  if (C < 0.03) return fromEye([L * (1 - 0.24 * shade), 0.004 + 0.045 * shade, 4.35]);
  const warm = Math.exp(-(((H - 1.55) / 0.42) ** 2));
  return fromEye([L * (1 - (0.27 - 0.05 * warm) * shade), C * (1 - 0.14 * shade), H - warm * 0.3 * shade]);
}

/** A mix of two colours, evenly to the eye. */
export function blend(a: string, b: string, t: number): string {
  const [x, y] = [split(a).map(toLinear), split(b).map(toLinear)];
  const root = (value: number) => Math.cbrt(value);
  return join(x.map((value, i) => (root(value) + (root(y[i]) - root(value)) * t) ** 3) as Triple);
}

/** Brightness as contrast rules count it, 0 to 1. */
export const brightness = (hex: string): number => {
  const [r, g, b] = split(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [x, y] = [brightness(a), brightness(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
export const inkOn = (hex: string): string => (contrast(hex, "#ffffff") >= 3.2 ? "#ffffff" : "#17324d");
/** The same paper in a second colour that shows on it: for numbers and patterns nobody chose a colour for. */
export function partner(hex: string): string {
  const [L, C, H] = toEye(hex);
  return C < 0.03 ? (L > 0.6 ? "#8aa4ba" : "#dce8f2") : fromEye([L > 0.62 ? L * 0.68 : Math.min(0.94, L + 0.3), C * 0.75, H]);
}
