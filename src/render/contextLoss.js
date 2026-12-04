// WebGL context loss (tab discard, GPU reset, driver update). Calling
// preventDefault on the loss event asks the browser to restore the context;
// three.js rebuilds its GL state when it comes back. The renderer checks
// isLost() to skip drawing in between and gets onRestored() to re-size and
// refresh what the lost context held.
export function watchContextLoss(canvas, { onLost, onRestored } = {}) {
  let lost = false;
  function handleLost(event) {
    event.preventDefault();
    lost = true;
    onLost?.();
  }
  function handleRestored() {
    lost = false;
    onRestored?.();
  }
  canvas.addEventListener('webglcontextlost', handleLost, false);
  canvas.addEventListener('webglcontextrestored', handleRestored, false);
  return {
    isLost: () => lost,
    dispose() {
      canvas.removeEventListener('webglcontextlost', handleLost, false);
      canvas.removeEventListener('webglcontextrestored', handleRestored, false);
    },
  };
}
