// Stacked play timelines: one row per play, one colored bar per paragraph.
// Rows are aligned by act: every act gets one shared column, as wide as the
// longest version of that act among the stacked plays, and each play stretches
// its bars to fill the column. Acts only some plays have still get a column
// (empty in the other rows). All columns together fit the container's width,
// so the timeline never scrolls sideways. A fisheye follows the mouse across
// all rows (shift-click to lock).
//
// Usage:
//   const timeline = createTimeline({ container: "#timeline", tooltip, colorFor, onSelect, onRemove, detail });
//   timeline.draw([{ workId, title, rows }, ...], activeIndex);   // activeIndex -1: none selected
//   timeline.recolor();              // re-apply colorFor without redrawing
//   timeline.setMode("parchment");   // "magnify" (fisheye) or "parchment" (section highlight)
//   timeline.clearRange();           // remove the parchment highlight
//
// `tooltip`  - object with show(event, row) / move(event) / hide() (see tooltip.js)
// `colorFor` - function(CharID, WorkID, row) -> fill color for that speech's bar
// `onSelect` - function(index), called when a row's title is clicked
// `onRemove` - function(index), called when a row's "×" is clicked
// `onRangeChange` - function({ workId, trackIndex, rows } | null), called in
//              parchment view when the highlighted section changes or is cleared
// `detail`   - optional element (or selector) shown directly under the active
//              row, e.g. the character menu. The rows below it move down to
//              make room; when the last row is active it sits under the act labels.
//
// The module knows nothing about plays or characters beyond the rows it is given.

function createTimeline({
  container, tooltip, colorFor,
  onSelect = () => {}, onRemove = () => {}, onRangeChange = () => {},
  detail = null
}) {
  // The timeline fills its container's width and redraws when the window resizes.
  const margin = { top: 16, right: 16, bottom: 8, left: 16 };
  const MIN_INNER_WIDTH = 400;
  let innerWidth = 860;   // width all act columns fit in; set from the container in draw()

  // Row layout
  const TITLE_HEIGHT = 16;
  const BAR_HEIGHT = 30;
  const ROW_HEIGHT = TITLE_HEIGHT + BAR_HEIGHT + 20;   // + scene ticks and labels
  const ROW_SPACING = 14;                             // between rows, so the active card clears its neighbours
  const CARD_PAD = 6;                                 // active card's margin around its row
  const FOOTER_HEIGHT = 36;                           // act labels + hint
  const MIN_COL = 24;                                 // narrowest act column
  const ACT_LABEL_Y = 12;                             // act label baseline below the stack
  const ACT_LABEL_PAD = 4;                            // gap between act line and its label

  let totalWidth = innerWidth;   // can grow when some acts are not in every row

  // ---- Fisheye -------------------------------------------------------------
  // Sarkar-Brown 1D fisheye over the whole timeline. `fisheyeFocus` is the
  // x position (in chart coordinates) being magnified; null = no distortion.
  const FISHEYE_DISTORTION = 6;
  let fisheyeFocus = null;
  let fisheyeLocked = false;

  function fisheye(x) {
    const a = fisheyeFocus;
    if (a === null) return x;
    const d = FISHEYE_DISTORTION;
    const left = x < a;
    const m = left ? a : totalWidth - a;   // distance from focus to the edge
    if (m <= 0) return x;
    const t = Math.abs(x - a) / m;
    const g = ((d + 1) * t) / (d * t + 1);
    return a + (left ? -1 : 1) * g * m;
  }

  // ---- Static elements (created once) ----------------------------------------

  // The svg scrolls sideways inside its own wrapper, so the detail element
  // (positioned over the container) stays put when the timeline scrolls.
  const root = d3.select(container).style("position", "relative");
  const scroller = root.append("div")
    .attr("class", "timeline-scroll")
    .style("overflow-x", "auto");
  const svg = scroller.append("svg");

  const detailNode = detail ? d3.select(detail).node() : null;
  const DETAIL_SPACING = 8;   // space below the detail element
  if (detailNode) {
    root.node().appendChild(detailNode);
    d3.select(detailNode)
      .style("position", "absolute")
      .style("left", 0)
      .style("right", 0);
  }
  // Vertical space the detail element takes, including its own top margin.
  function detailHeight() {
    if (!detailNode) return 0;
    const marginTop = parseFloat(getComputedStyle(detailNode).marginTop) || 0;
    return Math.ceil(detailNode.offsetHeight + marginTop + DETAIL_SPACING);
  }

  const chartGroup = svg.append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  // Transparent background so mouse events fire over gaps and the label area.
  const capture = chartGroup.append("rect")
    .attr("class", "fisheye-capture")
    .attr("fill", "transparent");

  // Card behind the active row (and the detail element under it). Kept
  // outside `layer` so it survives redraws and can slide between rows.
  const HIGHLIGHT_PAD = 6;
  const highlight = chartGroup.append("rect")
    .attr("class", "active-highlight")
    .attr("rx", 8)
    .attr("fill", "#f2f6fd")
    .attr("stroke", "#3b6fd8")
    .attr("stroke-width", 1.5)
    .style("pointer-events", "none")
    .style("display", "none");

  // Everything that depends on the plays is drawn into this layer.
  const layer = chartGroup.append("g").attr("class", "timeline-layer");

  // Marker showing where the fisheye is locked (above the bars).
  const lockMarker = chartGroup.append("path")
    .attr("class", "lock-marker")
    .attr("d", "M-5,-6 L5,-6 L0,2 Z")
    .attr("fill", "#333")
    .style("display", "none")
    .style("pointer-events", "none");

  const hint = svg.append("text")
    .attr("x", margin.left)
    .style("font-size", "11px")
    .style("fill", "#666");

  // ---- Layout --------------------------------------------------------------

  // Shared act columns: { act, x0, x1 } in act order.
  function layoutColumns(tracks) {
    const countsByTrack = tracks.map(t => d3.rollup(t.rows, v => v.length, r => +r.Section));
    const acts = [...new Set(countsByTrack.flatMap(c => [...c.keys()]))].sort((a, b) => a - b);
    const maxCount = new Map(acts.map(a => [a, d3.max(countsByTrack, c => c.get(a) ?? 0)]));

    // Pixels per speech, chosen so all columns (including acts only some rows
    // have) fill innerWidth exactly and nothing overflows.
    // Acts that would be narrower than MIN_COL are pinned to MIN_COL first.
    let pinned = new Set();
    let unit = 0;
    for (let i = 0; i <= acts.length; i++) {
      const free = acts.filter(a => !pinned.has(a));
      const freeCount = d3.sum(free, a => maxCount.get(a));
      unit = freeCount ? (innerWidth - pinned.size * MIN_COL) / freeCount : 0;
      const tooSmall = free.filter(a => maxCount.get(a) * unit < MIN_COL);
      if (!tooSmall.length) break;
      tooSmall.forEach(a => pinned.add(a));
    }

    let x = 0;
    return acts.map(act => {
      const w = Math.max(MIN_COL, maxCount.get(act) * unit);
      const col = { act, x0: x, x1: x + w };
      x += w;
      return col;
    });
  }

  // ---- Drawing -------------------------------------------------------------

  // One act of one row, stretched to fill the act's shared column.
  function drawTrackAct(trackGroup, rows, act, x0, x1) {
    const actRows = rows.filter(row => +row.Section === act);
    if (!actRows.length) return;

    // Undistorted x positions in chart coordinates, so the fisheye can be
    // applied across all acts and rows at once.
    const xScale = d3.scaleLinear()
      .domain([0, actRows.length])
      .range([x0, x1]);

    const actGroup = trackGroup.append("g")
      .attr("class", `act-${act}`);

    // 1. The timeline blocks
    actGroup.selectAll("rect")
      .data(actRows.map((d, i) => ({ ...d, x0: xScale(i), x1: xScale(i + 1) })))
      .enter()
      .append("rect")
      .attr("class", "block")
      .attr("y", TITLE_HEIGHT)
      .attr("height", BAR_HEIGHT)
      .attr("fill", d => colorFor(d.CharID, d.WorkID, d))
      .on("mouseenter", (event, d) => tooltip.show(event, d))
      .on("mousemove", event => tooltip.move(event))
      .on("mouseleave", () => tooltip.hide());

    // 2. Where each Scene (Chapter) starts in this act
    const sceneStarts = [];
    let currentChapter = null;
    actRows.forEach((row, i) => {
      const chapterNum = +row.Chapter;
      if (chapterNum !== currentChapter) {
        sceneStarts.push({ act, scene: chapterNum, xPos: xScale(i) });
        currentChapter = chapterNum;
      }
    });

    const barBottom = TITLE_HEIGHT + BAR_HEIGHT;

    // 3. A small tick mark at the start of each Scene
    actGroup.selectAll(".scene-tick")
      .data(sceneStarts)
      .enter()
      .append("line")
      .attr("class", "scene-tick")
      .attr("y1", barBottom)
      .attr("y2", barBottom + 5)
      .attr("stroke", "#333");

    // 4. "Act.Scene" labels (e.g., "1.1", "1.2") at each Scene start
    actGroup.selectAll(".scene-label")
      .data(sceneStarts)
      .enter()
      .append("text")
      .attr("class", "scene-label")
      .attr("y", barBottom + 15)
      .style("font-size", "10px")
      .style("fill", "#444")
      .text(d => `${d.act}.${d.scene}`);
  }

  function drawTrackHeader(trackGroup, track, index, isActive, canRemove) {
    let x = 0;
    if (canRemove) {
      trackGroup.append("text")
        .attr("class", "track-remove")
        .attr("x", 0)
        .attr("y", 11)
        .style("font-size", "13px")
        .style("fill", "#999")
        .style("cursor", "pointer")
        .text("×")
        .on("click", event => {
          if (event.shiftKey) return;
          onRemove(index);
        })
        .append("title").text("Remove this timeline");
      x = 14;
    }

    trackGroup.append("text")
      .attr("class", "track-title")
      .attr("x", x)
      .attr("y", 11)
      .style("font-size", "12px")
      .style("font-weight", isActive ? "bold" : "normal")
      .style("fill", isActive ? "#1f4fb4" : "#666")
      .style("cursor", "pointer")
      .text(track.title)
      .on("click", event => {
        if (event.shiftKey) return;
        onSelect(index);
      });
  }

  // Reposition everything through the fisheye.
  function updateFisheye(animate) {
    const t = animate ? d3.transition().duration(250) : null;
    const sel = s => (t ? layer.selectAll(s).transition(t) : layer.selectAll(s));

    sel("rect.block")
      .attr("x", d => fisheye(d.x0))
      .attr("width", d => Math.max(1, fisheye(d.x1) - fisheye(d.x0)));
    sel(".scene-tick")
      .attr("x1", d => fisheye(d.xPos))
      .attr("x2", d => fisheye(d.xPos));
    layoutActLabels(t);
    sel(".act-line")
      .attr("x1", d => fisheye(d.x))
      .attr("x2", d => fisheye(d.x));

    // Hide scene labels that would collide with the next one, row by row.
    layer.selectAll("g.track").each(function () {
      const labels = d3.select(this).selectAll(".scene-label").nodes()
        .map(n => ({ n, x: fisheye(d3.select(n).datum().xPos) }))
        .sort((a, b) => a.x - b.x);
      let lastShown = -Infinity;
      labels.forEach(({ n, x }) => {
        const show = x - lastShown >= 18;
        if (show) lastShown = x;
        const s = d3.select(n).style("display", show ? null : "none");
        (t ? s.transition(t) : s).attr("x", x + 2);
      });
    });

    lockMarker
      .style("display", fisheyeLocked ? null : "none")
      .attr("transform", `translate(${fisheyeFocus ?? 0},${TITLE_HEIGHT})`);
    hint.text(mode === "parchment"
      ? "Click a bar to read the script there — drag the highlight's edges to show more"
      : fisheyeLocked
        ? "Magnifier locked — shift-click to unlock"
        : "Hover to magnify — shift-click to lock the magnifier on a section");
  }

  // Act labels sit just right of their act's separator line. When the fisheye
  // squeezes an act, its label falls back to shorter forms ("A1", then "1";
  // "Pro.", then "P"), and is hidden if even that would reach the next label.
  function layoutActLabels(t) {
    const labels = layer.selectAll(".act-label").nodes()
      .map(n => ({ n, d: d3.select(n).datum() }))
      .sort((a, b) => a.d.x0 - b.d.x0);
    const end = fisheye(totalWidth) + margin.right;

    labels.forEach(({ n, d }, i) => {
      const x = fisheye(d.x0) + ACT_LABEL_PAD;
      const next = i + 1 < labels.length ? fisheye(labels[i + 1].d.x0) : end;
      const room = next - x - 4;

      // Longest form that fits: "Act 1", then "A1", then "1"; else hidden.
      const fit = d.forms.find(f => f.width <= room);
      const text = fit ? fit.text : null;

      const s = d3.select(n).style("display", text ? null : "none");
      if (text) s.text(text);
      (t ? s.transition(t) : s).attr("x", x);
    });
  }

  // ---- Interaction -----------------------------------------------------------

  const clampX = x => Math.max(0, Math.min(totalWidth, x));
  let frameRequested = false;

  chartGroup
    .on("mousemove", event => {
      if (mode !== "magnify" || fisheyeLocked) return;
      fisheyeFocus = clampX(d3.pointer(event, chartGroup.node())[0]);
      // Many stacked rows means many bars: redraw at most once per frame.
      if (!frameRequested) {
        frameRequested = true;
        requestAnimationFrame(() => {
          frameRequested = false;
          if (!fisheyeLocked && fisheyeFocus !== null) updateFisheye(false);
        });
      }
    })
    .on("mouseleave", () => {
      if (mode !== "magnify" || fisheyeLocked) return;
      fisheyeFocus = null;
      updateFisheye(true);
    })
    .on("click", event => {
      if (mode !== "magnify" || !event.shiftKey) return;
      const x = clampX(d3.pointer(event, chartGroup.node())[0]);
      // Shift-click toggles: lock on this section, or unlock and follow the mouse.
      fisheyeLocked = !fisheyeLocked;
      fisheyeFocus = x;
      updateFisheye(true);
    });

  // ---- Parchment view: highlight a section of one row ----------------------
  //
  // Each row gets a horizontal brush over its bars. A plain click highlights
  // the clicked speech and one on each side; dragging draws or resizes the
  // highlight, which snaps to bar edges when released. Only one row has a
  // highlight at a time. The highlight is remembered by play and paragraph
  // numbers, so it survives redraws.

  const PRESET_SPREAD = 1;       // speeches on each side of a clicked one
  let mode = "magnify";
  let range = null;              // { workId, trackIndex, firstNum, lastNum }
  let brushes = [];              // per row: { brush, group, bars, workId }
  let brushFrame = null;

  // Speeches whose bars overlap [x0, x1].
  const barsIn = (bars, [x0, x1]) => bars.filter(b => b.x1 > x0 + 0.5 && b.x0 < x1 - 0.5);

  function nearestBar(bars, x) {
    return bars.find(b => x >= b.x0 && x < b.x1) ??
      d3.least(bars, b => Math.min(Math.abs(b.x0 - x), Math.abs(b.x1 - x)));
  }

  function emitRange(i, covered) {
    if (!covered.length) {
      range = null;
      onRangeChange(null);
      return;
    }
    const workId = brushes[i].workId;
    range = { workId, trackIndex: i, firstNum: +covered[0].ParagraphNum, lastNum: +covered[covered.length - 1].ParagraphNum };
    onRangeChange({ workId, trackIndex: i, rows: covered });
  }

  // Move a brush without reporting it (programmatic moves have no sourceEvent).
  const moveSilently = (b, sel) => b.group.call(b.brush.move, sel);

  function setupBrushes(tracks) {
    brushes = [];
    if (mode !== "parchment") return;

    layer.selectAll("g.track").each(function (d) {
      const i = d.index;
      const g = d3.select(this);
      const bars = g.selectAll("rect.block").data().sort((a, b) => a.x0 - b.x0);
      const brush = d3.brushX()
        .extent([[0, TITLE_HEIGHT], [totalWidth, TITLE_HEIGHT + BAR_HEIGHT]])
        .handleSize(8);
      const group = g.append("g").attr("class", "range-brush");
      const b = { brush, group, bars, workId: tracks[i].workId };
      brushes[i] = b;

      brush
        .on("start", event => {
          if (!event.sourceEvent) return;
          // Starting a highlight on this row clears the others.
          brushes.forEach((other, j) => {
            if (j !== i && other && d3.brushSelection(other.group.node())) moveSilently(other, null);
          });
        })
        .on("brush", event => {
          if (!event.sourceEvent || !event.selection) return;
          // Report while dragging, at most once per frame.
          const sel = event.selection;
          if (brushFrame) cancelAnimationFrame(brushFrame);
          brushFrame = requestAnimationFrame(() => {
            brushFrame = null;
            emitRange(i, barsIn(bars, sel));
          });
        })
        .on("end", event => {
          if (!event.sourceEvent) return;
          if (brushFrame) { cancelAnimationFrame(brushFrame); brushFrame = null; }
          if (!bars.length) return emitRange(i, []);

          let covered;
          if (!event.selection) {
            // Plain click: preset to the clicked speech and its neighbours.
            const x = d3.pointer(event.sourceEvent, group.node())[0];
            const k = bars.indexOf(nearestBar(bars, x));
            covered = bars.slice(Math.max(0, k - PRESET_SPREAD), k + PRESET_SPREAD + 1);
          } else {
            covered = barsIn(bars, event.selection);
            if (!covered.length) covered = [nearestBar(bars, d3.mean(event.selection))];
          }
          // Snap to the edges of the covered bars.
          moveSilently(b, [covered[0].x0, covered[covered.length - 1].x1]);
          emitRange(i, covered);
        });

      // selectAll, not select: select() would copy the row's datum onto the
      // brush's parts and break d3.brush, which keeps its own data on them.
      group.call(brush);
      group.selectAll(".overlay").style("cursor", "pointer");
      group.selectAll(".selection")
        .attr("fill", "#e8d5a8")
        .attr("fill-opacity", 0.45)
        .attr("stroke", "#7a5a2b")
        .attr("stroke-width", 1.5);
      group.selectAll(".handle")
        .attr("fill", "#7a5a2b")
        .attr("fill-opacity", 0.55);
    });

    restoreRange();
  }

  // Put the remembered highlight back after a redraw, on the same play.
  function restoreRange() {
    if (!range) return;
    let i = brushes[range.trackIndex]?.workId === range.workId
      ? range.trackIndex
      : brushes.findIndex(b => b && b.workId === range.workId);
    if (i < 0) {
      // That play is no longer stacked.
      range = null;
      onRangeChange(null);
      return;
    }
    const b = brushes[i];
    const covered = b.bars.filter(r => +r.ParagraphNum >= range.firstNum && +r.ParagraphNum <= range.lastNum);
    if (!covered.length) return;
    range.trackIndex = i;
    moveSilently(b, [covered[0].x0, covered[covered.length - 1].x1]);
  }

  function setMode(next) {
    if (next === mode) return;
    mode = next;
    fisheyeFocus = null;
    fisheyeLocked = false;
    layer.selectAll(".range-brush").remove();
    brushes = [];
    if (mode === "parchment") {
      if (lastTracks) setupBrushes(lastTracks);
    } else if (range) {
      range = null;
      onRangeChange(null);
    }
    updateFisheye(false);
  }

  // ---- Resize --------------------------------------------------------------

  let lastTracks = null;
  let lastActiveIndex = 0;
  let lastWidth = null;
  let resizeFrame = null;
  // Watch the container itself, not just the window: its width also changes
  // when the page first lays out, a scrollbar appears, or a side panel resizes.
  new ResizeObserver(entries => {
    const width = Math.round(entries[0].contentRect.width);
    if (!lastTracks || width === lastWidth || resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      api.draw(lastTracks, lastActiveIndex);
    });
  }).observe(d3.select(container).node());

  // Redraw when the detail element changes height (new play, wrapped columns).
  let lastDetailHeight = null;
  if (detailNode) {
    new ResizeObserver(() => {
      if (!lastTracks || detailHeight() === lastDetailHeight || resizeFrame) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = null;
        api.draw(lastTracks, lastActiveIndex);
      });
    }).observe(detailNode);
  }

  // ---- Vertical layout and its animation -------------------------------------

  const LAYOUT_DURATION = 450;
  let currentLayout = null;    // last layout applied (possibly mid-animation)
  let previousActive = null;   // "index:workId" of the last active row

  // Every y position that depends on which row is active, as plain numbers so
  // two layouts can be blended.
  function computeLayout(n, activeIndex, gap) {
    const hasActive = activeIndex >= 0 && activeIndex < n;
    if (!hasActive) {
      // Nothing selected: rows sit evenly, and the card fades out where it was.
      const pitch = ROW_HEIGHT + ROW_SPACING;
      const stackHeight = n * ROW_HEIGHT + Math.max(0, n - 1) * ROW_SPACING;
      return {
        rowY: d3.range(n).map(i => i * pitch),
        stackHeight,
        svgHeight: margin.top + stackHeight + FOOTER_HEIGHT + margin.bottom,
        detailTop: currentLayout?.detailTop ?? 0,
        cardY: currentLayout?.cardY ?? 0,
        cardHeight: currentLayout?.cardHeight ?? 0,
        cardOpacity: 0
      };
    }
    const activeIsLast = activeIndex >= n - 1;
    const gapInStack = activeIsLast ? 0 : gap;
    const pitch = ROW_HEIGHT + ROW_SPACING;
    const rowY = d3.range(n).map(i => i * pitch + (i > activeIndex ? gapInStack : 0));
    const stackHeight = n * ROW_HEIGHT + Math.max(0, n - 1) * ROW_SPACING + gapInStack;
    const footerBottom = margin.top + stackHeight + FOOTER_HEIGHT;
    return {
      rowY,
      stackHeight,
      svgHeight: footerBottom + margin.bottom + (activeIsLast ? gap : 0),
      detailTop: activeIsLast ? footerBottom + margin.bottom : margin.top + rowY[activeIndex] + ROW_HEIGHT,
      // The active card wraps the row and the detail element, leaving
      // ROW_SPACING - CARD_PAD clear above and below. As the last row, the
      // detail element sits under the act labels, so the card reaches down
      // past them to wrap it too.
      cardY: rowY[activeIndex] - CARD_PAD,
      cardHeight: activeIsLast
        ? (footerBottom + margin.bottom - margin.top) + gap - DETAIL_SPACING + CARD_PAD - (rowY[activeIndex] - CARD_PAD)
        : CARD_PAD + ROW_HEIGHT + gapInStack - DETAIL_SPACING + CARD_PAD,
      // A single timeline needs no card: there is nothing to tell it apart from.
      cardOpacity: n > 1 ? 1 : 0
    };
  }

  function blendLayout(a, b, t) {
    const mix = d3.interpolateNumber;
    return {
      // Rows that did not exist before start where they end up.
      rowY: b.rowY.map((y, i) => mix(a.rowY[i] ?? y, y)(t)),
      stackHeight: mix(a.stackHeight, b.stackHeight)(t),
      // Never shrink the svg mid-animation, or rows below would be clipped.
      svgHeight: t < 1 ? Math.max(a.svgHeight, b.svgHeight) : b.svgHeight,
      detailTop: mix(a.detailTop, b.detailTop)(t),
      cardY: mix(a.cardY, b.cardY)(t),
      cardHeight: mix(a.cardHeight, b.cardHeight)(t),
      cardOpacity: mix(a.cardOpacity, b.cardOpacity)(t)
    };
  }

  function layoutsEqual(a, b) {
    return a.rowY.length === b.rowY.length &&
      a.rowY.every((y, i) => y === b.rowY[i]) &&
      a.svgHeight === b.svgHeight && a.detailTop === b.detailTop &&
      a.cardY === b.cardY && a.cardOpacity === b.cardOpacity;
  }

  function applyLayout(L) {
    svg.attr("height", L.svgHeight);
    capture.attr("height", L.stackHeight + 20);
    hint.attr("y", margin.top + L.stackHeight + 32);
    highlight.attr("y", L.cardY)
      .attr("height", Math.max(0, L.cardHeight))
      .attr("opacity", L.cardOpacity);
    layer.selectAll("g.track").attr("transform", d => `translate(0,${L.rowY[d.index]})`);
    layer.selectAll(".act-line")
      .attr("y1", d => L.rowY[d.index] + TITLE_HEIGHT)
      .attr("y2", d => (d.last ? L.stackHeight + ACT_LABEL_Y + 2 : L.rowY[d.index] + ROW_HEIGHT));
    layer.selectAll(".act-label").attr("y", L.stackHeight + ACT_LABEL_Y);
    if (detailNode) d3.select(detailNode).style("top", `${L.detailTop}px`);
    currentLayout = L;
  }

  // ---- Public API ----------------------------------------------------------

  const api = {
    // Redraw the whole stack. `tracks` = [{ workId, title, rows }].
    draw(tracks, activeIndex = -1) {
      lastTracks = tracks;
      lastActiveIndex = activeIndex;
      layer.selectAll("*").interrupt().remove();
      tooltip.hide();

      const available = d3.select(container).node().clientWidth;
      lastWidth = available;
      innerWidth = Math.max(MIN_INNER_WIDTH, available - margin.left - margin.right);

      const columns = layoutColumns(tracks);
      totalWidth = columns.length ? columns[columns.length - 1].x1 : innerWidth;
      // Vertical layout. The detail element opens under the active row and
      // the rows below it move down by its height; under the last row it goes
      // below the act labels instead.
      // With no row selected the detail element is hidden and takes no room.
      const hasActive = activeIndex >= 0 && activeIndex < tracks.length;
      if (detailNode) d3.select(detailNode).style("display", hasActive ? null : "none");
      lastDetailHeight = detailHeight();
      const gap = hasActive ? lastDetailHeight : 0;
      const target = computeLayout(tracks.length, activeIndex, gap);

      svg.attr("width", totalWidth + margin.left + margin.right);
      capture.attr("width", totalWidth);
      highlight
        .attr("x", -HIGHLIGHT_PAD - 2)
        .attr("width", totalWidth + 2 * HIGHLIGHT_PAD + 4)
        .style("display", null);

      tracks.forEach((track, i) => {
        const trackGroup = layer.append("g")
          .datum({ index: i })
          .attr("class", "track");
        drawTrackHeader(trackGroup, track, i, i === activeIndex, tracks.length > 1);
        columns.forEach(c => drawTrackAct(trackGroup, track.rows, c.act, c.x0, c.x1));
      });

      // Act separators, drawn over the bars. One segment per row, starting
      // below the row title so titles stay readable; the last row's segment
      // runs down past the stack so each act label hangs off its line.
      const edges = [...new Set(columns.flatMap(c => [c.x0, c.x1]))];
      const segments = tracks.flatMap((_, i) => edges.map(x => ({
        x, index: i, last: i === tracks.length - 1
      })));
      layer.selectAll(".act-line")
        .data(segments)
        .enter()
        .append("line")
        .attr("class", "act-line")
        .attr("stroke", "#222")
        .attr("stroke-width", 1.5)
        .style("pointer-events", "none");

      // Shared act labels under the whole stack, left-aligned to their line.
      layer.selectAll(".act-label")
        .data(columns.map(c => ({
          x0: c.x0,
          forms: (c.act === 0 ? ["Prologue", "Pro.", "P"] : [`Act ${c.act}`, `A${c.act}`, `${c.act}`])
            .map(text => ({ text }))
        })))
        .enter()
        .append("text")
        .attr("class", "act-label")
        .attr("text-anchor", "start")
        .style("font-size", "12px")
        .style("font-weight", "bold")
        .each(function (d) {
          // Measure every form once so the fisheye can pick one that fits.
          d.forms.forEach(f => {
            this.textContent = f.text;
            f.width = this.getComputedTextLength();
          });
        });

      // Slide from the previous layout to the new one, so rows, the active
      // card and the detail element glide into place. A new active play
      // also fades the detail element in.
      const start = currentLayout;
      const activeChanged = previousActive !== null &&
        previousActive !== `${activeIndex}:${tracks[activeIndex]?.workId}`;
      previousActive = `${activeIndex}:${tracks[activeIndex]?.workId}`;

      // Interrupting a running slide leaves currentLayout mid-way, so the
      // next slide starts from wherever things are on screen.
      svg.interrupt("layout");
      if (start && !layoutsEqual(start, target)) {
        applyLayout(blendLayout(start, target, 0));   // new elements start at the old spots
        svg.transition("layout")
          .duration(LAYOUT_DURATION)
          .ease(d3.easeCubicInOut)
          .tween("layout", () => t => applyLayout(blendLayout(start, target, t)));
      } else {
        applyLayout(target);
      }

      if (detailNode && activeChanged) {
        d3.select(detailNode).interrupt()
          .style("opacity", 0)
          .transition().delay(LAYOUT_DURATION / 3).duration(LAYOUT_DURATION)
          .style("opacity", 1);
      }

      fisheyeFocus = null;
      fisheyeLocked = false;
      updateFisheye(false);
      setupBrushes(tracks);
    },

    setMode,

    clearRange() {
      range = null;
      brushes.forEach(b => b && d3.brushSelection(b.group.node()) && moveSilently(b, null));
    },

    // Re-apply colorFor to every bar, e.g. after the color menu changes.
    recolor() {
      layer.selectAll("rect.block").attr("fill", d => colorFor(d.CharID, d.WorkID, d));
    }
  };

  return api;
}
