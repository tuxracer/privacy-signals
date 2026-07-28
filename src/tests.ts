import { afterEach, describe, expect, it } from "vitest";
import { getPrivacySignals, isTrackingOptedOut } from ".";

/**
 * Defines a possibly-non-standard property on a host global for the duration of
 * a test, returning a cleanup that removes it again.
 */
const withProperty = (
  target: object,
  key: string,
  value: unknown,
): (() => void) => {
  const had = Object.prototype.hasOwnProperty.call(target, key);
  const previous = Reflect.get(target, key);
  Object.defineProperty(target, key, { value, configurable: true });
  return () => {
    if (had) {
      Object.defineProperty(target, key, {
        value: previous,
        configurable: true,
      });
    } else {
      Reflect.deleteProperty(target, key);
    }
  };
};

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
});

/** Puts the globals into the shape a worker global scope has. */
const enterWorkerScope = (workerNavigator: object): void => {
  cleanups.push(withProperty(globalThis, "window", undefined));
  cleanups.push(withProperty(globalThis, "WorkerGlobalScope", class {}));
  cleanups.push(withProperty(globalThis, "navigator", workerNavigator));
};

/** A navigator whose every property read throws. */
const hostileNavigator = new Proxy(
  {},
  {
    get: () => {
      throw new Error("blocked");
    },
  },
);

describe("isTrackingOptedOut", () => {
  it("is false when no signal is set", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    expect(isTrackingOptedOut()).toBe(false);
  });

  it('is true when navigator.doNotTrack is "1"', () => {
    cleanups.push(withProperty(navigator, "doNotTrack", "1"));
    expect(isTrackingOptedOut()).toBe(true);
  });

  it('is true when navigator.doNotTrack is "yes" (older browsers)', () => {
    cleanups.push(withProperty(navigator, "doNotTrack", "yes"));
    expect(isTrackingOptedOut()).toBe(true);
  });

  it('is false when navigator.doNotTrack is "0"', () => {
    cleanups.push(withProperty(navigator, "doNotTrack", "0"));
    expect(isTrackingOptedOut()).toBe(false);
  });

  it("is true when Global Privacy Control is set", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(navigator, "globalPrivacyControl", true));
    expect(isTrackingOptedOut()).toBe(true);
  });

  it("is false when Global Privacy Control is present but off", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(navigator, "globalPrivacyControl", false));
    expect(isTrackingOptedOut()).toBe(false);
  });

  it("is true when the legacy navigator.msDoNotTrack is set", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(navigator, "msDoNotTrack", "1"));
    expect(isTrackingOptedOut()).toBe(true);
  });

  it("is true when the legacy window.doNotTrack is set", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(window, "doNotTrack", "1"));
    expect(isTrackingOptedOut()).toBe(true);
  });

  it("is true when Global Privacy Control is set on window", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(window, "globalPrivacyControl", true));
    expect(isTrackingOptedOut()).toBe(true);
  });

  it("is null when there is no navigator", () => {
    cleanups.push(withProperty(globalThis, "navigator", undefined));
    expect(isTrackingOptedOut()).toBe(null);
  });

  it("is null when there is no window, as on a server runtime", () => {
    cleanups.push(withProperty(globalThis, "window", undefined));
    expect(isTrackingOptedOut()).toBe(null);
  });

  it("is null on a server runtime that defines navigator but not window", () => {
    cleanups.push(withProperty(globalThis, "navigator", { userAgent: "node" }));
    cleanups.push(withProperty(globalThis, "window", undefined));
    expect(isTrackingOptedOut()).toBe(null);
  });

  describe("in a worker, which has no window", () => {
    it("is true when WorkerNavigator reports Global Privacy Control", () => {
      enterWorkerScope({ globalPrivacyControl: true });
      expect(isTrackingOptedOut()).toBe(true);
    });

    it("is false when WorkerNavigator carries the signal but it is unset", () => {
      enterWorkerScope({ globalPrivacyControl: false, doNotTrack: null });
      expect(isTrackingOptedOut()).toBe(false);
    });

    it("is null on an edge runtime whose navigator carries no signal", () => {
      enterWorkerScope({ userAgent: "Cloudflare-Workers" });
      expect(isTrackingOptedOut()).toBe(null);
    });
  });

  it("is null when reading the signal throws", () => {
    cleanups.push(withProperty(globalThis, "navigator", hostileNavigator));
    expect(isTrackingOptedOut()).toBe(null);
  });
});

describe("getPrivacySignals", () => {
  it("reports both signals off when nothing is set", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    expect(getPrivacySignals()).toEqual({
      doNotTrack: false,
      globalPrivacyControl: false,
    });
  });

  it("attributes Do Not Track without also reporting Global Privacy Control", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", "1"));
    expect(getPrivacySignals()).toEqual({
      doNotTrack: true,
      globalPrivacyControl: false,
    });
  });

  it("attributes Global Privacy Control without also reporting Do Not Track", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(navigator, "globalPrivacyControl", true));
    expect(getPrivacySignals()).toEqual({
      doNotTrack: false,
      globalPrivacyControl: true,
    });
  });

  it("reports both when both are set", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", "1"));
    cleanups.push(withProperty(navigator, "globalPrivacyControl", true));
    expect(getPrivacySignals()).toEqual({
      doNotTrack: true,
      globalPrivacyControl: true,
    });
  });

  it("counts the legacy msDoNotTrack as Do Not Track", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(navigator, "msDoNotTrack", "yes"));
    expect(getPrivacySignals()).toEqual({
      doNotTrack: true,
      globalPrivacyControl: false,
    });
  });

  it("counts window.globalPrivacyControl as Global Privacy Control", () => {
    cleanups.push(withProperty(navigator, "doNotTrack", null));
    cleanups.push(withProperty(window, "globalPrivacyControl", true));
    expect(getPrivacySignals()).toEqual({
      doNotTrack: false,
      globalPrivacyControl: true,
    });
  });

  it("is null when there is no navigator", () => {
    cleanups.push(withProperty(globalThis, "navigator", undefined));
    expect(getPrivacySignals()).toBe(null);
  });

  it("is null on a server runtime that defines navigator but not window", () => {
    cleanups.push(withProperty(globalThis, "navigator", { userAgent: "node" }));
    cleanups.push(withProperty(globalThis, "window", undefined));
    expect(getPrivacySignals()).toBe(null);
  });

  it("reads Global Privacy Control from a WorkerNavigator", () => {
    enterWorkerScope({ globalPrivacyControl: true });
    expect(getPrivacySignals()).toEqual({
      doNotTrack: false,
      globalPrivacyControl: true,
    });
  });

  it("is null on an edge runtime whose navigator carries no signal", () => {
    enterWorkerScope({ userAgent: "Cloudflare-Workers" });
    expect(getPrivacySignals()).toBe(null);
  });

  it("is null when reading the signal throws", () => {
    cleanups.push(withProperty(globalThis, "navigator", hostileNavigator));
    expect(getPrivacySignals()).toBe(null);
  });

  it("is null when reading the signal throws in a worker scope", () => {
    enterWorkerScope(
      new Proxy(
        { globalPrivacyControl: true },
        {
          get: () => {
            throw new Error("blocked");
          },
        },
      ),
    );
    expect(getPrivacySignals()).toBe(null);
  });
});
