// When background meaning indexing may run (R16.1, Dana: "way too laggy to do anything").
//
// R16 started every pending meaning index the moment the app opened and ran it flat out: the
// embedding model on every CPU core, a whole-file re-seal after every batch of 8-32 sections, for
// minutes per book. This gate decides, before every batch, whether indexing may run now:
//
//   - never while the person is touching the screen or typing (it waits until they've been idle),
//   - never while the app is in the background or the person has paused it,
//   - policy "idle" (default, Dana's choice): whenever the person is idle,
//   - policy "charging": only while the phone is charging, or for a book the person asked for
//     (opened it in the reader, downloaded or imported it, or tapped Build / Re-index),
//   - policy "manual": only for what the person asked for,
//
// and after each batch it rests at least twice as long as the batch took, so indexing uses at most
// about a third of one core. Pure and timer-injected so tests run without a phone.

export const INDEX_POLICIES = ["charging", "idle", "manual"];
export const DEFAULT_INDEX_POLICY = "idle";
export const IDLE_MS = 4000;
export const REST_RATIO = 2;
export const MIN_REST_MS = 150;
export const CHECKPOINT_MS = 8000;

export function createIndexGate({
  now = () => Date.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  policy = DEFAULT_INDEX_POLICY,
  idleMs = IDLE_MS,
  restRatio = REST_RATIO,
  minRestMs = MIN_REST_MS,
  pollMs = 500
} = {}) {
  const state = {
    policy: INDEX_POLICIES.includes(policy) ? policy : DEFAULT_INDEX_POLICY,
    charging: false,
    active: true,
    interacting: false,
    paused: false,
    lastInteraction: now(),
    running: null, // key of the job that last got a turn
    waiting: new Map() // key -> reason it is waiting
  };
  const demanded = new Set();
  const listeners = new Set();
  const wakers = new Set();

  function emit() {
    const snap = status();
    for (const fn of listeners) fn(snap);
  }

  function wake() {
    for (const fn of [...wakers]) fn();
  }

  function set(patch) {
    Object.assign(state, patch);
    emit();
    wake();
  }

  /** Why a job may not run right now, or null when it may. */
  function blockedBy({ key = null, demand = false } = {}) {
    if (state.paused) return "paused";
    if (!state.active) return "background";
    if (state.interacting) return "in-use";
    if (now() - state.lastInteraction < idleMs) return "in-use";
    const asked = demand || (key != null && demanded.has(key));
    if (!asked && state.policy !== "idle" && !(state.policy === "charging" && state.charging)) {
      return state.policy === "charging" ? "not-charging" : "manual";
    }
    // One job at a time (R16 ran every pending book at once). The job holding the turn keeps it
    // across its batches until it finishes; a book the person asked for goes before the rest.
    if (key != null && state.running != null && state.running !== key) return "queued";
    if (key != null && state.running == null && !asked) {
      for (const [other, why] of state.waiting) {
        if (other !== key && demanded.has(other) && (why === "queued" || why === "in-use")) return "queued";
      }
    }
    return null;
  }

  function sleep(ms) {
    return new Promise((resolve) => {
      let timer = null;
      const done = () => {
        wakers.delete(done);
        if (timer != null) clearTimer(timer);
        resolve();
      };
      wakers.add(done);
      timer = setTimer(done, ms);
    });
  }

  function status() {
    const all = [...state.waiting.values()];
    // While one book runs, the others queued behind it are not the headline.
    const reasons = state.running != null ? all.filter((r) => r !== "queued") : all;
    return {
      policy: state.policy,
      charging: state.charging,
      paused: state.paused,
      running: state.running,
      waiting: state.waiting.size,
      reason: reasons[0] || null,
      demanded: [...demanded]
    };
  }

  return {
    /** Resolves when the job may run its next batch. */
    async wait(opts = {}) {
      const key = opts.key ?? null;
      for (;;) {
        if (opts.cancelled?.()) {
          if (key != null && state.waiting.delete(key)) emit();
          return false;
        }
        const why = blockedBy(opts);
        if (!why) {
          if (key != null && state.waiting.delete(key)) emit();
          if (state.running !== key) {
            state.running = key;
            emit();
          }
          return true;
        }
        if (key != null && state.waiting.get(key) !== why) {
          state.waiting.set(key, why);
          // Paused, background, charger or manual: give the turn up. A few seconds of use: keep it,
          // so the same book carries on when the person stops touching the screen.
          if (state.running === key && why !== "in-use") {
            state.running = null;
            wake();
          }
          emit();
        }
        const idleLeft = idleMs - (now() - state.lastInteraction);
        // eslint-disable-next-line no-await-in-loop
        await sleep(why === "in-use" && idleLeft > 0 ? Math.min(idleLeft + 5, pollMs * 4) : pollMs);
      }
    },
    /** Resolves once the person is idle and the app is in front (ignores pause and policy). For
     *  light one-off work such as opening an index that is already built. */
    async whenIdle() {
      for (;;) {
        const busy = !state.active || state.interacting || now() - state.lastInteraction < idleMs;
        if (!busy) return true;
        const idleLeft = idleMs - (now() - state.lastInteraction);
        // eslint-disable-next-line no-await-in-loop
        await sleep(idleLeft > 0 ? Math.min(idleLeft + 5, pollMs * 4) : pollMs);
      }
    },
    /** Whether a job could run right now (no waiting). */
    allowed(opts = {}) {
      return blockedBy(opts) == null;
    },
    blockedBy,
    /** Rest after a batch: at least restRatio times the batch's own time. */
    rest(batchMs = 0) {
      return sleep(Math.max(minRestMs, Math.round((Number(batchMs) || 0) * restRatio)));
    },
    /** The job for this key is finished (or cancelled). */
    finish(key) {
      demanded.delete(key);
      const changed = state.waiting.delete(key) || state.running === key;
      if (state.running === key) {
        state.running = null;
        wake(); // the next book in the queue
      }
      if (changed) emit();
    },
    /** The person asked for this one (opened, downloaded, imported, Build / Re-index). */
    demand(key) {
      if (key == null) return;
      demanded.add(key);
      emit();
      wake();
    },
    isDemanded: (key) => demanded.has(key),
    /** Re-check every waiting job now (one was cancelled, or something changed). */
    poke: wake,
    noteInteraction() {
      state.lastInteraction = now();
    },
    setInteracting(on) {
      const next = on === true;
      if (next === state.interacting) return;
      state.lastInteraction = now();
      set({ interacting: next });
    },
    setActive(on) {
      if ((on !== false) === state.active) return;
      set({ active: on !== false });
    },
    setCharging(on) {
      if ((on === true) === state.charging) return;
      set({ charging: on === true });
    },
    setPolicy(next) {
      if (!INDEX_POLICIES.includes(next) || next === state.policy) return;
      set({ policy: next });
    },
    pause() {
      if (!state.paused) set({ paused: true });
    },
    resume() {
      if (state.paused) set({ paused: false });
    },
    status,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
}

/** One line for the Library: what background indexing is doing and why. */
export function formatIndexGate(snap) {
  if (!snap) return "";
  const policy = snap.policy === "idle"
    ? "Builds meaning indexes whenever you're not using the phone."
    : snap.policy === "manual"
      ? "Builds a meaning index only for a book you open, add, or tap Build on."
      : "Builds meaning indexes while the phone is charging, or for a book you open, add, or tap Build on.";
  if (snap.paused) return `Indexing is paused. ${policy}`;
  if (snap.running && !snap.reason) {
    const more = snap.waiting ? ` ${snap.waiting} more ${snap.waiting === 1 ? "waits" : "wait"} their turn.` : "";
    return `Indexing one book in the background, paced so the phone stays quick.${more} ${policy}`;
  }
  const why = {
    "in-use": "Indexing waits while you use the phone.",
    background: "Indexing waits while Yehsa is in the background.",
    "not-charging": "Indexing waits for the charger.",
    queued: "One book indexes at a time; the others wait their turn.",
    manual: "Indexing waits until you ask for it."
  }[snap.reason];
  return why ? `${why} ${policy}` : policy;
}
