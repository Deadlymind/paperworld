// Angles and lengths from plain arithmetic.
//
// Every browser adds, multiplies and takes square roots to the same last digit,
// but may round its own sine and cosine differently. That is enough to choose
// another of two equally good nets. With these, the same model unfolds the same
// way everywhere, and the page drawn on the server is the page drawn here.

const quarter = Math.PI / 2;
/** What is left of a quarter turn after the digits a number can hold. */
const rest = 6.123233995736766e-17;

/** Sine and cosine for angles up to an eighth of a turn. */
const small = (x: number): [sine: number, cosine: number] => {
  const q = x * x;
  let [sine, cosine] = [1, 1];
  for (let n = 17; n > 1; n -= 2) sine = 1 - (q * sine) / (n * (n - 1));
  for (let n = 16; n > 0; n -= 2) cosine = 1 - (q * cosine) / (n * (n - 1));
  return [x * sine, cosine];
};

function both(x: number): [sine: number, cosine: number] {
  const turns = Math.round(x / quarter);
  const [s, c] = small(x - turns * quarter - turns * rest);
  const place = ((turns % 4) + 4) % 4;
  return place === 0 ? [s, c] : place === 1 ? [c, -s] : place === 2 ? [-s, -c] : [-c, s];
}
export const sin = (x: number): number => both(x)[0];
export const cos = (x: number): number => both(x)[1];
export const tan = (x: number): number => {
  const [s, c] = both(x);
  return s / c;
};

/** The angle whose tangent is t, for t from 0 to 1. */
function atan(t: number): number {
  // Halving the angle twice makes the series short.
  const once = t / (1 + Math.sqrt(1 + t * t));
  const twice = once / (1 + Math.sqrt(1 + once * once));
  const q = twice * twice;
  let sum = 0;
  for (let n = 23; n > 0; n -= 2) sum = 1 / n - q * sum;
  return 4 * twice * sum;
}
export function atan2(y: number, x: number): number {
  const [across, up] = [Math.abs(x), Math.abs(y)];
  if (across === 0 && up === 0) return 0;
  const angle = up > across ? quarter - atan(across / up) : atan(up / across);
  const turned = x < 0 ? Math.PI - angle : angle;
  return y < 0 ? -turned : turned;
}
export const asin = (x: number): number => atan2(x, Math.sqrt(Math.max(0, 1 - x * x)));
export const acos = (x: number): number => atan2(Math.sqrt(Math.max(0, 1 - x * x)), x);

/** The length of a step in two or three directions. */
export const far = (x: number, y: number, z = 0): number => Math.sqrt(x * x + y * y + z * z);
