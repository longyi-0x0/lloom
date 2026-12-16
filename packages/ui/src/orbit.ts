export interface OrbitAngles {
  tilt: number;
  rotation: number;
}

export function mountOrbit(stage: HTMLElement, options: {
  active(): boolean;
  initial?: OrbitAngles;
  tiltProperty?: string;
  rotationProperty?: string;
}) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const initial = options.initial ?? { tilt: 0, rotation: 0 };
  let angles = initial;
  let gesture: { pointerId: number; x: number; y: number; start: OrbitAngles } | undefined;
  let didDrag = false;

  function set({ tilt, rotation }: OrbitAngles) {
    const offset = rotation - initial.rotation;
    angles = {
      tilt: Math.max(0, Math.min(85, tilt)),
      rotation: initial.rotation + ((offset + 180) % 360 + 360) % 360 - 180,
    };
    stage.style.setProperty(options.tiltProperty ?? "--lloom-orbit-tilt", `${angles.tilt}deg`);
    stage.style.setProperty(options.rotationProperty ?? "--lloom-orbit-rotation", `${angles.rotation}deg`);
  }

  function stop() {
    if (!gesture) return;
    const { pointerId } = gesture;
    gesture = undefined;
    stage.classList.remove("is-orbiting");
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
  }

  stage.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    didDrag = false;
    if (options.active()) gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: angles };
  }, { signal });
  stage.addEventListener("pointermove", event => {
    if (event.pointerId !== gesture?.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!didDrag) {
      if (Math.hypot(dx, dy) < 5) return;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add("is-orbiting");
      didDrag = true;
    }
    set({ tilt: gesture.start.tilt + dy * 0.35, rotation: gesture.start.rotation + dx * 0.45 });
  }, { signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    stage.addEventListener(type, event => {
      if (event.pointerId === gesture?.pointerId && (type !== "lostpointercapture" || event.target === stage)) stop();
    }, { signal });
  }
  stage.addEventListener("pointerleave", event => {
    if (!didDrag && event.pointerId === gesture?.pointerId) stop();
  }, { signal });
  for (const type of ["click", "dblclick"] as const) {
    stage.addEventListener(type, event => {
      if (!didDrag || !event.detail) return;
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true, signal });
  }

  set(initial);
  return {
    get angles() { return { ...angles }; },
    set,
    stop,
    reset() { set(initial); },
    handleKey(event: KeyboardEvent, verticalDirection = 1) {
      if (!options.active()) return false;
      const horizontal = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const vertical = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
      if (!horizontal && !vertical) return false;
      set({ tilt: angles.tilt + vertical * verticalDirection * 8, rotation: angles.rotation + horizontal * 12 });
      event.preventDefault();
      return true;
    },
    destroy() {
      stop();
      listeners.abort();
    },
  };
}
