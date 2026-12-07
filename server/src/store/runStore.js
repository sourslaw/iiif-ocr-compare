export function createRunStore(limit = 100) {
  const runs = new Map();

  return {
    get(runId) {
      return runs.get(runId);
    },
    set(runId, value) {
      runs.set(runId, value);
      if (runs.size > limit) {
        const oldestRunId = runs.keys().next().value;
        runs.delete(oldestRunId);
      }
    }
  };
}
