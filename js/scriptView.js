// Floating "parchment" window that shows a highlighted section of the
// timeline in situ, as the actual script: every original paragraph in the
// section, stage directions included, laid out like a printed play and
// colored like the bars.
//
// Usage:
//   const scriptView = createScriptView({ playText, colorFor, loadScript, titleFor, onClose });
//   scriptView.show({ workId, rows });   // rows: the highlighted timeline rows, in order
//   scriptView.refresh();                // re-color after the colors change
//   scriptView.hide();
//
// `playText`   - text cleaning helpers from createPlayText (js/playText.js)
// `colorFor`   - function(CharID, WorkID, row) -> the bar color for that speech
// `loadScript` - function() -> Promise<Map<workId, paragraphs sorted by ParagraphNum>>
//                with every original paragraph (stage directions included). Each
//                paragraph may carry `timelineRow`, its row on the timeline, so
//                speech-level colors (prose/verse, ...) match the bars.
// `titleFor`   - function(workId) -> play title
// `onClose`    - called when the window's × is pressed

function createScriptView({ playText, colorFor, loadScript, titleFor = id => id, onClose = () => {} }) {
  const UNHIGHLIGHTED = "#cccccc";
  const INK = "#2b2118";
  const MARGIN = 12;   // keep the window this far inside the viewport

  let script = null;       // Map<workId, paragraphs> once loaded
  let loading = null;      // the pending load
  let current = null;      // { workId, firstNum, lastNum } being shown
  let placed = false;      // positioned once; after that it stays where dragged

  // ---- DOM -----------------------------------------------------------------

  const win = d3.select("body").append("div")
    .attr("class", "script-window")
    .attr("role", "dialog")
    .attr("aria-label", "Script for the highlighted section")
    .style("display", "none");

  const header = win.append("div").attr("class", "script-header");
  const headerText = header.append("div").attr("class", "script-header-text");
  const titleEl = headerText.append("div").attr("class", "script-title");
  const subtitleEl = headerText.append("div").attr("class", "script-subtitle");
  header.append("button")
    .attr("type", "button")
    .attr("class", "script-close")
    .attr("aria-label", "Close the script")
    .text("×")
    .on("click", () => onClose());

  const body = win.append("div").attr("class", "script-body");

  // Drag the window by its header (not by the close button). Positions come
  // from the pointer's offset to the window when the drag started, measured
  // in viewport coordinates, so the window can't drift or jitter. Pointer
  // capture keeps the drag going when the pointer outruns the header.
  let grab = null;
  header
    .on("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("button")) return;
      event.preventDefault();   // no text selection while dragging
      const box = win.node().getBoundingClientRect();
      grab = { dx: event.clientX - box.left, dy: event.clientY - box.top };
      header.node().setPointerCapture(event.pointerId);
      win.classed("dragging", true);
    })
    .on("pointermove", event => {
      if (grab) moveTo(event.clientX - grab.dx, event.clientY - grab.dy);
    })
    .on("pointerup pointercancel", event => {
      if (!grab) return;
      grab = null;
      header.node().releasePointerCapture(event.pointerId);
      win.classed("dragging", false);
    });

  function moveTo(left, top) {
    const node = win.node();
    const maxLeft = window.innerWidth - node.offsetWidth - MARGIN;
    const maxTop = window.innerHeight - node.offsetHeight - MARGIN;
    win.style("left", `${Math.max(MARGIN, Math.min(maxLeft, left))}px`)
       .style("top", `${Math.max(MARGIN, Math.min(maxTop, top))}px`);
  }

  // ---- Building the script ---------------------------------------------------

  // Paragraphs to show: everything from the first to the last highlighted
  // speech, plus stage directions right before or after them in the same
  // scene (entrances and exits belong with the speeches they frame).
  function paragraphsFor({ workId, firstNum, lastNum }) {
    const all = script.get(workId) ?? [];
    let i0 = all.findIndex(p => +p.ParagraphNum >= firstNum);
    if (i0 < 0) return [];
    let i1 = i0;
    while (i1 + 1 < all.length && +all[i1 + 1].ParagraphNum <= lastNum) i1++;

    const sameScene = (a, b) => +a.Section === +b.Section && +a.Chapter === +b.Chapter;
    while (i0 > 0 && playText.isStageDirection(all[i0 - 1].CharID) && sameScene(all[i0 - 1], all[i0])) i0--;
    while (i1 + 1 < all.length && playText.isStageDirection(all[i1 + 1].CharID) && sameScene(all[i1 + 1], all[i1])) i1++;
    return all.slice(i0, i1 + 1);
  }

  // Bar color for a speech, or null when the speaker is not highlighted.
  function speechColor(p) {
    const row = p.timelineRow ?? p;
    const c = colorFor(row.CharID, row.WorkID, row);
    return c && c.toLowerCase() !== UNHIGHLIGHTED ? c : null;
  }

  function appendSegments(line, segments, inDirectionParagraph) {
    segments.forEach((seg, i) => {
      if (i > 0) line.append("span").text(" ");
      if (seg.direction && !inDirectionParagraph) {
        line.append("span").attr("class", "script-inline-direction").text(seg.text);
      } else {
        line.append("span").text(seg.text);
      }
    });
  }

  function renderScript(keepScroll) {
    const scrollTop = body.node().scrollTop;
    body.selectAll("*").remove();

    const paragraphs = paragraphsFor(current);
    const speeches = paragraphs.filter(p => !playText.isStageDirection(p.CharID));

    titleEl.text(titleFor(current.workId));
    if (paragraphs.length) {
      const first = paragraphs[0], last = paragraphs[paragraphs.length - 1];
      const from = playText.sceneLabel(first.Section, first.Chapter);
      const to = playText.sceneLabel(last.Section, last.Chapter);
      subtitleEl.text(`${from === to ? from : `${from} – ${to}`} · ${speeches.length} speech${speeches.length === 1 ? "" : "es"}`);
    } else {
      subtitleEl.text("");
    }

    let scene = null;
    paragraphs.forEach(p => {
      // Act/scene heading at the start and whenever the scene changes.
      const key = `${+p.Section}.${+p.Chapter}`;
      if (key !== scene) {
        scene = key;
        const heading = body.append("div").attr("class", "script-scene");
        heading.append("div").attr("class", "script-scene-label")
          .text(playText.sceneLabel(p.Section, p.Chapter));
        const place = playText.scenePlace(p.WorkID, p.Section, p.Chapter);
        if (place) heading.append("div").attr("class", "script-scene-place").text(place);
      }

      const lines = playText.cleanLines(p.PlainText);

      if (playText.isStageDirection(p.CharID)) {
        const dir = body.append("div").attr("class", "script-direction");
        lines.forEach(segments => appendSegments(dir.append("div"), segments, true));
        return;
      }

      const color = speechColor(p);
      const speech = body.append("div")
        .attr("class", "script-speech")
        .classed("highlighted", !!color)
        .style("--speech-color", color ?? "transparent")
        .style("color", color ? d3.color(color).darker(1.2).formatHex() : INK);
      speech.append("div")
        .attr("class", "script-speaker")
        .style("color", color ?? INK)
        // The timeline row carries any speaker correction (see dataFixes.js).
        .text(playText.cleanSpeaker((p.timelineRow ?? p).CharID).name);
      lines.forEach(segments => appendSegments(speech.append("div").attr("class", "script-line"), segments, false));
    });

    if (!paragraphs.length) body.append("div").attr("class", "script-empty").text("Nothing here.");
    body.node().scrollTop = keepScroll ? scrollTop : 0;
    // Taller content can push the window past the bottom; pull it back in.
    moveTo(win.node().offsetLeft, win.node().offsetTop);
  }

  // ---- Public API ----------------------------------------------------------

  return {
    // `section` = { workId, rows } with the highlighted timeline rows in order.
    show({ workId, rows }) {
      if (!rows.length) return this.hide();
      const next = { workId, firstNum: +rows[0].ParagraphNum, lastNum: +rows[rows.length - 1].ParagraphNum };
      // Growing or shrinking from the same start keeps the reading position.
      const keepScroll = current && current.workId === next.workId && current.firstNum === next.firstNum;
      current = next;

      win.style("display", null);
      if (!placed) {
        placed = true;
        // Top right, below the page header; the body grows downwards.
        moveTo(window.innerWidth - win.node().offsetWidth - 24, 96);
      }

      if (script) return renderScript(keepScroll);

      titleEl.text(titleFor(workId));
      subtitleEl.text("");
      body.selectAll("*").remove();
      body.append("div").attr("class", "script-empty").text("Unrolling the script…");
      loading = loading ?? loadScript();
      loading.then(loaded => {
        script = loaded;
        if (current && win.style("display") !== "none") renderScript(false);
      });
    },

    hide() {
      current = null;
      win.style("display", "none");
    },

    // Re-render with the current colors, keeping the scroll position.
    refresh() {
      if (current && script) renderScript(true);
    }
  };
}
