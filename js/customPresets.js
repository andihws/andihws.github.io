// User-made color presets, kept in the browser's localStorage so they survive
// reloads. Nothing is sent anywhere; clearing site data removes them.
//
// Usage:
//   const store = createCustomPresets({ nameFor });
//   store.global                 // [preset]: saved across plays
//   store.forPlay(workId)        // [preset]: saved for one play
//   store.save({ label, scope, colors, stack })   returns the new preset
//   store.rename(id, label)
//   store.remove(id)
//
// Presets have the same shape as the built-in ones in presets.js
// ({ id, label, legend, apply() }) plus custom: true and a scope.
//
// Stored form (JSON array under STORAGE_KEY):
//   { id, label, scope: "global" | "play", workId?, stack?: [workId],
//     colors: { workId: { charId: color } } }

function createCustomPresets({ nameFor }) {
  const STORAGE_KEY = "shakespeare-viz.custom-presets.v1";
  const LEGEND_NAMES = 3;   // names listed per legend color before "+N more"

  function readAll() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(list) ? list.filter(p => p && p.id && p.colors) : [];
    } catch {
      return [];
    }
  }

  function writeAll(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;   // storage full or disabled: keep working without saving
    }
  }

  let saved = readAll();

  // One legend entry per color, naming the characters that use it.
  function legendFor(stored) {
    const byColor = new Map();
    Object.entries(stored.colors).forEach(([workId, map]) => {
      Object.entries(map).forEach(([charId, color]) => {
        if (!byColor.has(color)) byColor.set(color, []);
        byColor.get(color).push(nameFor(charId, workId));
      });
    });
    return [...byColor].map(([color, names]) => {
      const unique = [...new Set(names)];
      const shown = unique.slice(0, LEGEND_NAMES).join(", ");
      const more = unique.length - LEGEND_NAMES;
      return { color, label: more > 0 ? `${shown} +${more} more` : shown };
    });
  }

  function toPreset(stored) {
    return {
      id: stored.id,
      label: stored.label,
      scope: stored.scope,
      custom: true,
      legend: legendFor(stored),
      apply: () => ({
        colors: new Map(Object.entries(stored.colors)
          .map(([workId, map]) => [workId, new Map(Object.entries(map))])),
        rowColors: new Map(Object.keys(stored.colors).map(w => [w, null])),
        stack: stored.stack?.slice(),
        keepOrder: true   // restore the stack exactly as it was saved
      })
    };
  }

  // colors: Map<workId, Map<charId, color>>
  function save({ label, scope, colors, stack }) {
    const plain = {};
    colors.forEach((map, workId) => {
      plain[workId] = Object.fromEntries([...map].filter(([, c]) => c));
    });
    const stored = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: String(label).trim() || "Untitled",
      scope,
      colors: plain
    };
    if (scope === "global") stored.stack = stack.slice();
    else stored.workId = [...colors.keys()][0];
    saved.push(stored);
    const ok = writeAll(saved);
    return { preset: toPreset(stored), persisted: ok };
  }

  function rename(id, label) {
    const stored = saved.find(p => p.id === id);
    if (!stored) return;
    stored.label = String(label).trim() || stored.label;
    writeAll(saved);
  }

  function remove(id) {
    saved = saved.filter(p => p.id !== id);
    writeAll(saved);
  }

  return {
    get global() { return saved.filter(p => p.scope === "global").map(toPreset); },
    forPlay: workId => saved.filter(p => p.scope === "play" && p.workId === workId).map(toPreset),
    save,
    rename,
    remove
  };
}
