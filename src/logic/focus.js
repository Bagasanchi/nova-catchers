// Keyboard routing between stacked scenes (no Phaser). Keyboard events reach every running scene, so a
// scene's button focus should only react when no scene drawn above it (an overlay) is running.

/**
 * @param {string[]} order scene keys in draw order, bottom first
 * @param {(key: string) => boolean} isActive whether a scene is running
 * @param {string} key the scene asking
 */
export function acceptsKeys(order, isActive, key) {
  const i = order.indexOf(key);
  if (i < 0) return true;
  return !order.slice(i + 1).some((k) => isActive(k));
}
