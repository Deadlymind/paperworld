"use client";
// A piece of table. What lies on it can be dragged, brought closer, pointed at and pressed.
import { type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useRef } from "react";
import { far } from "@/engine/exact";
import type { Point } from "@/engine/vec";

/** Used for the first picture, before the real size is known. */
export const usualRoom = { width: 520, height: 560 };
export type Room = typeof usualRoom;
export type Press = { /** Add to what is chosen already. */ more: boolean; touch: boolean };

type Props = {
  board: RefObject<HTMLDivElement | null>;
  room: Room;
  label: string;
  /** In pixels. `slide` is set when the drag should move the view rather than turn the model. */
  onDrag: (dx: number, dy: number, slide: boolean) => void;
  onZoom: (by: number) => void;
  onReset: () => void;
  /** Places are in pixels from the middle of the board. Null when the pointer has left. */
  onPoint: (at: Point | null) => void;
  onPress: (at: Point, press: Press) => void;
  children: ReactNode;
};
type Held = { x: number; y: number };

export function Board({ board, room, label, onDrag, onZoom, onReset, onPoint, onPress, children }: Props) {
  const held = useRef(new Map<number, Held>());
  /** Where the press began. Null once it has become a drag. */
  const pressed = useRef<Held | null>(null);

  const zoom = useRef(onZoom);
  useEffect(() => {
    zoom.current = onZoom;
  });
  useEffect(() => {
    const element = board.current;
    // Two fingers on a trackpad arrive as a wheel with Ctrl. A plain wheel scrolls the page.
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoom.current(2 ** (-event.deltaY * (event.deltaMode ? 0.05 : 0.006)));
    };
    element?.addEventListener("wheel", wheel, { passive: false });
    return () => element?.removeEventListener("wheel", wheel);
  }, [board]);

  const placeOf = (event: PointerEvent<HTMLDivElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button || held.current.size > 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pressed.current = held.current.size === 1 ? { x: event.clientX, y: event.clientY } : null;
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const mine = held.current.get(event.pointerId);
    if (!mine) {
      if (event.pointerType === "mouse") onPoint(placeOf(event));
      return;
    }
    const start = pressed.current;
    if (start) {
      if (far(event.clientX - start.x, event.clientY - start.y) < (event.pointerType === "mouse" ? 4 : 9)) return;
      pressed.current = null;
      onPoint(null);
    }
    const [dx, dy] = [event.clientX - mine.x, event.clientY - mine.y];
    const other = [...held.current].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const before = far(mine.x - other.x, mine.y - other.y);
      if (before > 20) onZoom(far(event.clientX - other.x, event.clientY - other.y) / before);
      onDrag(dx / 2, dy / 2, true);
    } else onDrag(dx, dy, event.shiftKey);
    held.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (!held.current.delete(event.pointerId) || !pressed.current) return;
    pressed.current = null;
    if (event.type === "pointerup") onPress(placeOf(event), { more: event.shiftKey || event.ctrlKey || event.metaKey, touch: event.pointerType !== "mouse" });
  };
  const key = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? 60 : 15;
    if (event.key === "ArrowLeft") onDrag(-step, 0, false);
    else if (event.key === "ArrowRight") onDrag(step, 0, false);
    else if (event.key === "ArrowUp") onDrag(0, -step, false);
    else if (event.key === "ArrowDown") onDrag(0, step, false);
    else if (event.key === "+" || event.key === "=") onZoom(1.25);
    else if (event.key === "-") onZoom(0.8);
    else if (event.key === "0") onReset();
    else return;
    event.preventDefault();
  };
  const { width, height } = room;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys turn the model
    <div ref={board} className="board" role="application" tabIndex={0} aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => onPoint(null)} onKeyDown={key}>
      <svg viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`} aria-hidden="true" focusable="false" direction="ltr">
        {children}
      </svg>
    </div>
  );
}

/** How close the eye is, and how far the picture has been pushed aside, in pixels. */
export type Lens = { zoom: number; x: number; y: number };
export const plainLens: Lens = { zoom: 1, x: 0, y: 0 };
/** Brings the picture closer without letting it slip away from its middle. */
export const zoomed = ({ zoom, x, y }: Lens, by: number): Lens => {
  const next = Math.min(8, Math.max(0.5, zoom * by));
  return { zoom: next, x: (x * next) / zoom, y: (y * next) / zoom };
};
