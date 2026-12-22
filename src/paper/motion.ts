"use client";
import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";
export const calm = (): boolean => typeof matchMedia !== "undefined" && matchMedia(query).matches;
/** Whether the visitor asked for less motion. */
export const useCalm = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      const list = matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    calm,
    () => false,
  );

type Moving<Value> = {
  value: Value;
  /** Jump there and stop whatever was moving. */
  set: (next: Value | ((now: Value) => Value)) => void;
  /** Move there. Resolves true when it arrives, false when something else took over. */
  to: (target: Value, duration: number) => Promise<boolean>;
};
export type Glide = Moving<readonly number[]>;
export type Tween = Moving<number>;

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Several numbers that move together. Every new target takes over from where they are. */
export function useGlide(initial: readonly number[]): Glide {
  const [value, setValue] = useState(initial);
  const now = useRef(initial);
  const frame = useRef(0);
  const stop = useRef<() => void>(() => undefined);
  const put = useCallback((next: readonly number[]) => {
    now.current = next;
    setValue(next);
  }, []);
  const set = useCallback(
    (next: readonly number[] | ((now: readonly number[]) => readonly number[])) => {
      stop.current();
      put(typeof next === "function" ? next(now.current) : next);
    },
    [put],
  );
  const to = useCallback(
    (target: readonly number[], duration: number) => {
      stop.current();
      if (calm() || duration <= 0) {
        put(target);
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve) => {
        const from = now.current;
        const start = performance.now();
        stop.current = () => {
          cancelAnimationFrame(frame.current);
          stop.current = () => undefined;
          resolve(false);
        };
        const step = (time: number) => {
          const t = Math.min(1, Math.max(0, (time - start) / duration));
          put(from.map((value, i) => value + (target[i] - value) * ease(t)));
          if (t < 1) frame.current = requestAnimationFrame(step);
          else {
            stop.current = () => undefined;
            resolve(true);
          }
        };
        frame.current = requestAnimationFrame(step);
      });
    },
    [put],
  );
  useEffect(() => () => stop.current(), []);
  return { value, set, to };
}

/** A number that can move. */
export function useTween(initial: number): Tween {
  const { value, set: put, to: move } = useGlide([initial]);
  const set = useCallback((next: number | ((now: number) => number)) => put(([now]) => [typeof next === "function" ? next(now) : next]), [put]);
  const to = useCallback((target: number, duration: number) => move([target], duration), [move]);
  return { value: value[0], set, to };
}

/** The size of an element on screen, or undefined until it is known. */
export function useSize(target: RefObject<Element | null>): { width: number; height: number } | undefined {
  const [size, setSize] = useState<{ width: number; height: number }>();
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const watcher = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((before) => (before && Math.abs(before.width - width) < 0.5 && Math.abs(before.height - height) < 0.5 ? before : { width, height }));
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [target]);
  return size;
}
