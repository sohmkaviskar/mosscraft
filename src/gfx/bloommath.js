// Sizes of the bloom chain. Pure maths so it can be tested without a GPU.
//
// Level 0 is half the scene size; every further level is half of the one before, rounded down, and
// never smaller than one pixel on either side.
export function bloomChain(sceneWidth, sceneHeight, levels) {
  const sizes = [];
  let w = Math.max(1, Math.floor(sceneWidth / 2));
  let h = Math.max(1, Math.floor(sceneHeight / 2));
  for (let i = 0; i < levels; i++) {
    sizes.push({ width: w, height: h });
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
  return sizes;
}
