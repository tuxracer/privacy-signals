/**
 * The two privacy opt-out signals, each normalized to a boolean: `true` when
 * the user opted out via that signal, `false` when it is unset, declined, or
 * not exposed by this browser.
 */
export type PrivacySignals = {
  doNotTrack: boolean;
  globalPrivacyControl: boolean;
};
