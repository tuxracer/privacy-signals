import type { PrivacySignals } from "./types.js";

export type { PrivacySignals } from "./types.js";

/** The navigator properties browsers have exposed these signals on. */
const NAVIGATOR_SIGNAL_KEYS = [
  "doNotTrack",
  "msDoNotTrack",
  "globalPrivacyControl",
];

/**
 * Reads a possibly-absent property off a host object (navigator/window) as
 * `unknown`, so the non-standard privacy signals below can be checked without
 * a type assertion or a global type augmentation.
 */
const readProperty = (source: object, key: string): unknown =>
  Reflect.get(source, key);

/**
 * True when a value represents an opted-out privacy signal. Global Privacy
 * Control reports a boolean `true`; Do Not Track reports a string, "1" in
 * modern browsers and "yes" in some older ones.
 */
const isOptedOutSignal = (value: unknown): boolean =>
  value === true || value === "1" || value === "yes";

/**
 * True when this looks like a worker global scope. Read off globalThis rather
 * than referenced directly, since WorkerGlobalScope is not in the DOM lib.
 */
const isWorkerScope = (): boolean =>
  readProperty(globalThis, "WorkerGlobalScope") !== undefined;

/**
 * True when the navigator actually carries one of these signals. Workers can
 * read them (the GPC spec exposes globalPrivacyControl on WorkerNavigator), but
 * server runtimes that define a worker-shaped global scope cannot: Cloudflare
 * Workers gives navigator only userAgent and sendBeacon. Testing for the
 * property itself is what tells the two apart.
 */
const navigatorCarriesSignal = (): boolean =>
  NAVIGATOR_SIGNAL_KEYS.some((key) => key in navigator);

/**
 * Reads both privacy opt-out signals separately: legacy Do Not Track (from
 * navigator.doNotTrack, the old navigator.msDoNotTrack, and window.doNotTrack)
 * and Global Privacy Control (from navigator and window). Use this when the
 * distinction matters, e.g. GPC carries legal weight under CCPA/CPRA that Do
 * Not Track does not.
 *
 * Returns `null` when the signals cannot be read at all: reading threw, or
 * this is not a context that carries them. Server runtimes (Node 21+, Deno,
 * Bun, edge) define a minimal global `navigator`, so a navigator-only check
 * would report no opt-out on the server and assert something that was never
 * actually read. A `null` is not consent, so treat it as unknown rather than
 * as permission to track.
 */
export const getPrivacySignals = (): PrivacySignals | null => {
  if (typeof navigator === "undefined") {
    return null;
  }
  try {
    const inWindow = typeof window !== "undefined";
    if (!inWindow && !(isWorkerScope() && navigatorCarriesSignal())) {
      return null;
    }
    const doNotTrackValues = [
      readProperty(navigator, "doNotTrack"),
      readProperty(navigator, "msDoNotTrack"),
      ...(inWindow ? [readProperty(window, "doNotTrack")] : []),
    ];
    const globalPrivacyControlValues = [
      readProperty(navigator, "globalPrivacyControl"),
      ...(inWindow ? [readProperty(window, "globalPrivacyControl")] : []),
    ];
    return {
      doNotTrack: doNotTrackValues.some(isOptedOutSignal),
      globalPrivacyControl: globalPrivacyControlValues.some(isOptedOutSignal),
    };
  } catch {
    return null;
  }
};

/**
 * Whether the browser signals that the user does not want to be tracked, via
 * either the legacy Do Not Track setting or the newer Global Privacy Control
 * signal. Checks every place browsers have exposed these: navigator.doNotTrack,
 * window.doNotTrack, the old navigator.msDoNotTrack, and globalPrivacyControl
 * on both navigator and window.
 *
 * Returns `true` when the user has opted out via either signal, `false` when
 * the signals were readable and reported no opt-out, and `null` when they
 * cannot be read at all (see getPrivacySignals). A `null` is not consent, so
 * treat it as unknown rather than as permission to track.
 */
export const isTrackingOptedOut = (): boolean | null => {
  const signals = getPrivacySignals();
  if (signals === null) {
    return null;
  }
  return signals.doNotTrack || signals.globalPrivacyControl;
};
