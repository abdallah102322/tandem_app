/** Subtle tactile feedback on supported devices (no-op elsewhere). */
export function haptic(pattern: number | number[] = 8): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* haptics are purely optional polish */
  }
}

export const haptics = {
  tap: () => haptic(8),
  success: () => haptic(16),
  error: () => haptic([28, 36, 28]),
  unlock: () => haptic([22, 42, 26]),
  nudge: () => haptic([35, 25, 35]),
};
