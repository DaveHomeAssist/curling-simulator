import { planAiShot } from './planner.js';

// Runs the AI shot search off the main thread so the game keeps drawing while
// the opponent reads the house.
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, shot: planAiShot(data.request) });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error?.message || error) });
  }
};
