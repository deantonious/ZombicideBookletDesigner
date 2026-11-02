/** Weight multiplier for templates carrying a focus tag (the wizard's presets / `GeneratorSettings.focus`). */
export const FOCUS_BOOST = 3;

/** `FOCUS_BOOST` when the template carries at least one of the focus tags, else 1 (also 1 for an empty / missing focus). */
export function focusMultiplier(tags: readonly string[], focus: readonly string[] | undefined): number {
  return focus && focus.length > 0 && tags.some((t) => focus.includes(t)) ? FOCUS_BOOST : 1;
}
