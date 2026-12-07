// Cleaning helpers for play text, shared by the bar tooltip and the script
// window: speaker names and roles, speech lines with stage directions marked,
// and act/scene locations.
//
// Usage:
//   const playText = createPlayText({ characters, chapters });
//   playText.cleanSpeaker("romeo")            -> { name: "Romeo", role: "son to Montague" }
//   playText.cleanLines(row.PlainText)        -> [[{ text, direction }], ...]   one array per line
//   playText.formatLocation("romeojuliet", 1, 1) -> "Act 1, Scene 1 · Verona. A public place."
//
// `characters` - rows from filtered_tables/characters ({ CharID, CharName, Description })
// `chapters`   - rows of { WorkID, Section, Chapter, Description } from filtered_tables/chapters

function createPlayText({ characters, chapters }) {
  const STAGE_DIRECTION_ID = "xxx";

  // Decode HTML entities such as "&#8217;" without parsing the string as HTML.
  function decodeEntities(s) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = s;
    return textarea.value.trim();
  }

  function titleCase(s) {
    return s.replace(/\b\w/g, ch => ch.toUpperCase());
  }

  const charById = new Map(
    characters.map(c => [String(c.CharID).trim().toLowerCase(), c])
  );

  const sceneByKey = new Map(
    chapters.map(c => [`${c.WorkID}.${+c.Section}.${+c.Chapter}`, decodeEntities(c.Description || "")])
  );

  function isStageDirection(charId) {
    return String(charId ?? "").trim().toLowerCase() === STAGE_DIRECTION_ID;
  }

  function cleanSpeaker(charId) {
    const id = String(charId ?? "").trim().toLowerCase();
    if (!id || id === STAGE_DIRECTION_ID) return { name: "Stage direction", role: "" };

    const c = charById.get(id);
    // Some names are missing ("?") in the data; fall back to the ID without
    // its play suffix ("-rj"), made readable.
    const fallback = titleCase(id.replace(/-[a-z0-9]+$/, ""));
    const name = c && c.CharName && c.CharName !== "?" ? c.CharName : fallback;
    return { name, role: c ? (c.Description || "").trim() : "" };
  }

  // Turn raw PlainText into lines of segments: [{ text, direction }].
  // "[p]" separates lines; "[...]" marks stage directions, which may span lines.
  function cleanLines(text) {
    const rawLines = String(text ?? "").trim().split("[p]");
    const lines = [];
    let inDirection = false;

    rawLines.forEach(raw => {
      const segments = [];
      let buffer = "";
      const flush = () => {
        const t = buffer.replace(/\s+/g, " ").trim();
        if (t) segments.push({ text: t, direction: inDirection });
        buffer = "";
      };

      for (const ch of raw) {
        if (ch === "[") { flush(); inDirection = true; }
        else if (ch === "]") { flush(); inDirection = false; }
        else buffer += ch;
      }
      flush();

      if (segments.length) lines.push(segments);
    });

    return lines;
  }

  function sceneLabel(act, scene) {
    const a = +act, s = +scene;
    if (a === 0) return "Prologue";
    if (s === 0) return `Act ${a}, Prologue`;
    return `Act ${a}, Scene ${s}`;
  }

  function scenePlace(workId, act, scene) {
    return sceneByKey.get(`${workId}.${+act}.${+scene}`) ?? "";
  }

  function formatLocation(workId, act, scene) {
    const place = scenePlace(workId, act, scene);
    const label = sceneLabel(act, scene);
    return place ? `${label} · ${place}` : label;
  }

  return { decodeEntities, isStageDirection, cleanSpeaker, cleanLines, sceneLabel, scenePlace, formatLocation };
}
