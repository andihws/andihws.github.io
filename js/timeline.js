// Stacked play timelines: one row per play, one colored bar per paragraph.
// Rows are aligned by act: every act gets one shared column, as wide as the
// longest version of that act among the stacked plays, and each play stretches
// its bars to fill the column. Acts only some plays have still get a column
// (empty in the other rows). All columns together fit the container's width,
// so the timeline never scrolls sideways. In Magnify view a click turns on a
// fisheye that follows the mouse across all rows (shift-click to lock it,
// click again to turn it off).
//
// The bars are painted on a <canvas> under the svg: with many plays stacked
// there are thousands of them, and repainting a canvas each fisheye frame is
// far cheaper than moving thousands of svg rects. The svg on top holds the
// light parts (titles, ticks, labels, act lines, brushes, the card outline);
// hover tooltips are found by hit-testing the pointer against the bar data.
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
// `onRangeChange` - function({ workId, trackIndex, rows, final } | null), called
//              in parchment view when the highlighted section changes or is
//              cleared; `final` is false while a drag is still going
// `hints`    - optional element (or selector) to fill with boxed instructions
//              for the current view ("Click — Turn on the magnifier", ...)
// `detail`   - optional element (or selector) shown directly under the active
//              row, e.g. the character menu. The rows below it move down to
//              make room; when the last row is active it sits under the act labels.
// `titleControl` - optional element (or selector), e.g. a play dropdown, shown
//              in place of the active row's title. Hidden when no row is active.
//
// The module knows nothing about plays or characters beyond the rows it is given.

function createTimeline({
  container, tooltip, colorFor,
  onSelect = () => {}, onRemove = () => {}, onRangeChange = () => {},
  detail = null, hints = null, titleControl = null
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
  const FOOTER_HEIGHT = 20;                           // act labels
  const MIN_COL = 24;                                 // narrowest act column
  const ACT_LABEL_Y = 12;                             // act label baseline below the stack
  const ACT_LABEL_PAD = 4;                            // gap between act line and its label

  let totalWidth = innerWidth;   // can grow when some acts are not in every row

  // ---- Fisheye -------------------------------------------------------------
  // Sarkar-Brown 1D fisheye over the whole timeline. `fisheyeFocus` is the
  // x position (in chart coordinates) being magnified; null = no distortion.
  const FISHEYE_DISTORTION = 6;
  const FISHEYE_DURATION = 250;   // ms for turning on/off, locking and relaxing
  let magnifierOn = false;        // Magnify view: clicked on?
  let fisheyeFocus = null;        // target focus; null = flat
  let fisheyeLocked = false;

  // Where x lands with the fisheye centred on `a` (null = no distortion).
  function fisheyeAt(a, x) {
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
  const svg = scroller.append("svg")
    .style("position", "relative")   // above the canvas
    .style("display", "block");
  const canvas = scroller.insert("canvas", "svg")
    .attr("class", "timeline-bars")
    .style("position", "absolute")
    .style("left", 0)
    .style("top", 0)
    .style("pointer-events", "none");
  const ctx = canvas.node().getContext("2d");

  const detailNode = detail ? d3.select(detail).node() : null;
  const DETAIL_SPACING = 8;   // space below the detail element
  if (detailNode) {
    root.node().appendChild(detailNode);
    d3.select(detailNode)
      .style("position", "absolute")
      .style("left", 0)
      .style("right", 0);
  }
  // The control that replaces the active row's title. It lives in the
  // scrolling wrapper so it moves with the svg.
  const titleNode = titleControl ? d3.select(titleControl).node() : null;
  const TITLE_CONTROL_LIFT = 0;   // px above the title line
  const TITLE_CONTROL_INSET = 0;  // the control's left border and padding, so its text lines up with other titles
  if (titleNode) {
    scroller.style("position", "relative");
    scroller.node().appendChild(titleNode);
    d3.select(titleNode)
      .style("position", "absolute")
      .style("display", "none");
  }
  let titleControlX = 0;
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
  // outside `layer` so it survives redraws and can slide between rows. Its
  // fill is painted on the canvas, under the bars; the svg draws the outline.
  const HIGHLIGHT_PAD = 6;
  const CARD_FILL = "#f2f6fd";
  const highlight = chartGroup.append("rect")
    .attr("class", "active-highlight")
    .attr("rx", 8)
    .attr("fill", "none")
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

  // Instructions for the current view, as separate boxes in `hints`.
  const hintBox = hints ? d3.select(hints).attr("class", "hint-bar").attr("aria-live", "polite") : null;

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

  // One act of one row, stretched to fill the act's shared column. Its bars
  // are added to `bars` (painted on the canvas); ticks and labels go in the svg.
  function drawTrackAct(trackGroup, bars, rows, act, x0, x1) {
    const actRows = rows.filter(row => +row.Section === act);
    if (!actRows.length) return;

    // Undistorted x positions in chart coordinates, so the fisheye can be
    // applied across all acts and rows at once.
    const xScale = d3.scaleLinear()
      .domain([0, actRows.length])
      .range([x0, x1]);

    const actGroup = trackGroup.append("g")
      .attr("class", `act-${act}`);

    // 1. The timeline blocks (data only; painted on the canvas)
    actRows.forEach((d, i) => {
      const bar = { ...d, x0: xScale(i), x1: xScale(i + 1) };
      bar.color = colorFor(bar.CharID, bar.WorkID, bar);
      bars.push(bar);
    });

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
    // The whole strip above the bars selects the row, not just the title's
    // letters. It sits under the title and ×, so × still removes.
    const select = event => {
      if (event.shiftKey) return;
      onSelect(index);
    };
    trackGroup.append("rect")
      .attr("class", "track-title-hit")
      .attr("x", -HIGHLIGHT_PAD)
      .attr("y", -4)
      .attr("width", totalWidth + 2 * HIGHLIGHT_PAD)
      .attr("height", TITLE_HEIGHT + 4)
      .attr("fill", "transparent")
      .style("cursor", "pointer")
      .on("mouseenter", () => trackGroup.select(".track-title").style("text-decoration", "underline"))
      .on("mouseleave", () => trackGroup.select(".track-title").style("text-decoration", null))
      .on("click", select)
      .append("title").text(isActive ? "Click to deselect this timeline" : "Click to select this timeline");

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

    // The active row's title is replaced by the title control, if any.
    if (isActive && titleNode) {
      titleControlX = x;
      return;
    }

    trackGroup.append("text")
      .attr("class", "track-title")
      .attr("x", x)
      .attr("y", 11)
      .style("font-size", "12px")
      .style("font-weight", isActive ? "bold" : "normal")
      .style("fill", isActive ? "#1f4fb4" : "#666")
      .style("pointer-events", "none")   // clicks and hover go to the strip
      .text(track.title);
  }

  // ---- Rendering through the fisheye ------------------------------------------
  //
  // `currentMap` is the x mapping on screen: plain fisheye, or a blend of two
  // while animating. Everything that moves horizontally is positioned from it.

  let currentMap = x => x;
  let trackBars = [];          // per row: bar data sorted by x0
  let tickNodes = [];          // [{ node, x }] scene ticks
  let lineNodes = [];          // [{ node, x }] act separators
  let actLabels = [];          // [{ node, d }] sorted by x0
  let sceneLabelRows = [];     // per row: [{ node, x, shown }] sorted by x

  const focusMap = focus => x => fisheyeAt(focus, x);

  // Canvas sized to the svg, in device pixels for sharp edges.
  let canvasSize = "";
  function sizeCanvas(width, height) {
    const dpr = window.devicePixelRatio || 1;
    const key = `${width}x${height}@${dpr}`;
    if (key === canvasSize) return;
    canvasSize = key;
    canvas.attr("width", Math.ceil(width * dpr)).attr("height", Math.ceil(height * dpr))
      .style("width", `${width}px`).style("height", `${height}px`);
  }

  // Paint the active card's fill and every bar.
  function paint() {
    const L = currentLayout;
    if (!L) return;
    const dpr = window.devicePixelRatio || 1;
    const map = currentMap;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.node().width, canvas.node().height);

    if (L.cardOpacity > 0 && L.cardHeight > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, margin.left * dpr, margin.top * dpr);
      ctx.globalAlpha = L.cardOpacity;
      ctx.fillStyle = CARD_FILL;
      ctx.beginPath();
      const x = -HIGHLIGHT_PAD - 2, w = totalWidth + 2 * HIGHLIGHT_PAD + 4;
      if (ctx.roundRect) ctx.roundRect(x, L.cardY, w, L.cardHeight, 8);
      else ctx.rect(x, L.cardY, w, L.cardHeight);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Bars in device pixels, with edges rounded to whole pixels so
    // neighbouring bars meet without hairline seams.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const ox = margin.left * dpr;
    const minWidth = Math.max(1, Math.round(dpr));
    const height = Math.round(BAR_HEIGHT * dpr);
    let fill = null;
    trackBars.forEach((bars, i) => {
      const y = Math.round((margin.top + L.rowY[i] + TITLE_HEIGHT) * dpr);
      for (const b of bars) {
        const x0 = Math.round(map(b.x0) * dpr);
        const x1 = Math.round(map(b.x1) * dpr);
        if (b.color !== fill) { fill = b.color; ctx.fillStyle = fill; }
        ctx.fillRect(ox + x0, y, Math.max(minWidth, x1 - x0), height);
      }
    });
  }

  // Position everything horizontal through `map` and repaint.
  function renderX(map) {
    currentMap = map;
    paint();

    for (const t of tickNodes) {
      const x = map(t.x);
      t.node.setAttribute("x1", x);
      t.node.setAttribute("x2", x);
    }
    for (const l of lineNodes) {
      const x = map(l.x);
      l.node.setAttribute("x1", x);
      l.node.setAttribute("x2", x);
    }
    layoutActLabels(map);

    // Hide scene labels that would collide with the previous shown one. The
    // fisheye never reorders points, so the rows were sorted once in draw().
    for (const labels of sceneLabelRows) {
      let lastShown = -Infinity;
      for (const l of labels) {
        const x = map(l.x);
        const show = x - lastShown >= 18;
        if (show) {
          lastShown = x;
          l.node.setAttribute("x", x + 2);
        }
        if (show !== l.shown) {
          l.shown = show;
          l.node.style.display = show ? "" : "none";
        }
      }
    }

    lockMarker
      .style("display", fisheyeLocked ? null : "none")
      .attr("transform", `translate(${fisheyeFocus ?? 0},${TITLE_HEIGHT})`);
  }

  // What each gesture does right now, one box per instruction.
  function currentHints() {
    if (mode === "parchment") {
      return [
        ["Hover", "Preview a speech"],
        ["Click a bar", "Read that passage"],
        ["Drag the edges", "Read more or less"],
        ["Drag the middle", "Move along the play"]
      ];
    }
    if (!magnifierOn) return [["Click", "Turn on the magnifier"]];
    if (fisheyeLocked) return [["Shift-click", "Unlock"], ["Click", "Turn off the magnifier"]];
    return [
      ["Move", "Magnify where you point"],
      ["Shift-click", "Lock in place"],
      ["Click", "Turn off the magnifier"]
    ];
  }

  function updateCues() {
    if (hintBox) {
      hintBox.selectAll(".hint")
        .data(currentHints().concat([["Click a title", "Select a timeline"]]))
        .join(enter => {
          const box = enter.append("span").attr("class", "hint");
          box.append("kbd");
          box.append("span").attr("class", "hint-text");
          return box;
        })
        .call(box => box.select("kbd").text(d => d[0]))
        .call(box => box.select(".hint-text").text(d => d[1]));
    }
    capture.style("cursor", mode === "magnify" ? (magnifierOn ? "zoom-out" : "zoom-in") : null);
    svg.style("cursor", mode === "magnify" ? (magnifierOn ? "zoom-out" : "zoom-in") : null);
  }

  // Act labels sit just right of their act's separator line. When the fisheye
  // squeezes an act, its label falls back to shorter forms ("A1", then "1";
  // "Pro.", then "P"), and is hidden if even that would reach the next label.
  function layoutActLabels(map) {
    const end = map(totalWidth);   // the closing line of the last act
    actLabels.forEach(({ node, d }, i) => {
      const x = map(d.x0) + ACT_LABEL_PAD;
      const next = i + 1 < actLabels.length ? map(actLabels[i + 1].d.x0) : end;
      const room = next - x - 4;

      // Longest form that fits: "Act 1", then "A1", then "1"; else hidden.
      const fit = d.forms.find(f => f.width <= room);
      const text = fit ? fit.text : null;
      if (text !== d.shownText) {
        d.shownText = text;
        node.style.display = text ? "" : "none";
        if (text) node.textContent = text;
      }
      node.setAttribute("x", x);
    });
  }

  // Ease from what is on screen to the fisheye at `focus`. While it runs,
  // mouse moves retarget it instead of cutting it short.
  let tween = null;
  function animateFocus(focus) {
    if (tween) tween.timer.stop();
    const from = currentMap;
    tween = { to: focus, timer: null };
    const self = tween;
    self.timer = d3.timer(elapsed => {
      const t = d3.easeCubicOut(Math.min(1, elapsed / FISHEYE_DURATION));
      const to = focusMap(self.to);
      renderX(t >= 1 ? to : x => from(x) + (to(x) - from(x)) * t);
      if (t >= 1) {
        self.timer.stop();
        if (tween === self) tween = null;
      }
    });
  }

  function showFocusNow() {
    if (tween) { tween.to = fisheyeFocus; return; }
    renderX(focusMap(fisheyeFocus));
  }

  // ---- Interaction -----------------------------------------------------------

  const clampX = x => Math.max(0, Math.min(totalWidth, x));

  // The bar under a point in chart coordinates, or null. Binary search works
  // because the mapping keeps bars in order.
  function barAt(px, py) {
    const L = currentLayout;
    if (!L) return null;
    for (let i = 0; i < trackBars.length; i++) {
      const top = L.rowY[i] + TITLE_HEIGHT;
      if (py < top || py >= top + BAR_HEIGHT) continue;
      const bars = trackBars[i];
      let lo = 0, hi = bars.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const b = bars[mid];
        if (px < currentMap(b.x0)) hi = mid - 1;
        else if (px >= currentMap(b.x1)) lo = mid + 1;
        else return b;
      }
      return null;
    }
    return null;
  }

  // Mouse moves are handled once per frame: move the fisheye, then find the
  // bar under the pointer for the tooltip.
  let pendingMove = null;
  let hovered = null;
  function handleMove() {
    const event = pendingMove;
    pendingMove = null;
    if (!event) return;
    const [px, py] = d3.pointer(event, chartGroup.node());

    if (mode === "magnify" && magnifierOn && !fisheyeLocked) {
      fisheyeFocus = clampX(px);
      showFocusNow();
    }

    // The tooltip works in both views, but not while a button is held
    // (dragging a Parchment highlight).
    const bar = event.buttons ? null : barAt(px, py);
    if (bar !== hovered) {
      hovered = bar;
      if (bar) tooltip.show(event, bar);
      else tooltip.hide();
    } else if (bar) {
      tooltip.move(event);
    }
  }

  const onControl = event => event.target.closest?.(".track-title, .track-title-hit, .track-remove, .range-brush");

  // Pressing a button hides the tooltip until the pointer moves with no
  // button held. The capture phase sees the press even when the Parchment
  // brush stops it from bubbling.
  chartGroup.node().addEventListener("mousedown", () => {
    hovered = null;
    tooltip.hide();
  }, true);

  chartGroup
    .on("mousemove", event => {
      if (!pendingMove) requestAnimationFrame(handleMove);
      pendingMove = event;
    })
    .on("mouseleave", () => {
      pendingMove = null;
      hovered = null;
      tooltip.hide();
      // Relax the view; the magnifier stays on for when the pointer returns.
      if (mode === "magnify" && magnifierOn && !fisheyeLocked) {
        fisheyeFocus = null;
        animateFocus(null);
      }
    })
    .on("click", event => {
      if (mode !== "magnify" || onControl(event)) return;
      const x = clampX(d3.pointer(event, chartGroup.node())[0]);

      if (event.shiftKey) {
        // Shift-click locks or unlocks, but only while the magnifier is on.
        if (!magnifierOn) return;
        fisheyeLocked = !fisheyeLocked;
        fisheyeFocus = x;
        animateFocus(x);
      } else if (!magnifierOn) {
        magnifierOn = true;
        fisheyeFocus = x;
        animateFocus(x);
      } else {
        magnifierOn = false;
        fisheyeLocked = false;
        fisheyeFocus = null;
        animateFocus(null);
      }
      updateCues();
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

  // `final` is true when a click or drag has finished (not while dragging).
  function emitRange(i, covered, final = false) {
    if (!covered.length) {
      range = null;
      onRangeChange(null);
      return;
    }
    const workId = brushes[i].workId;
    range = { workId, trackIndex: i, firstNum: +covered[0].ParagraphNum, lastNum: +covered[covered.length - 1].ParagraphNum };
    onRangeChange({ workId, trackIndex: i, rows: covered, final });
  }

  // Move a brush without reporting it (programmatic moves have no sourceEvent).
  const moveSilently = (b, sel) => b.group.call(b.brush.move, sel);

  function setupBrushes(tracks) {
    brushes = [];
    if (mode !== "parchment") return;

    layer.selectAll("g.track").each(function (d) {
      const i = d.index;
      const g = d3.select(this);
      const bars = trackBars[i];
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
          emitRange(i, covered, true);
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
    magnifierOn = false;
    fisheyeFocus = null;
    fisheyeLocked = false;
    if (tween) { tween.timer.stop(); tween = null; }
    layer.selectAll(".range-brush").remove();
    brushes = [];
    if (mode === "parchment") {
      if (lastTracks) setupBrushes(lastTracks);
    } else if (range) {
      range = null;
      onRangeChange(null);
    }
    renderX(focusMap(null));
    updateCues();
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
        activeIndex: -1,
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
      activeIndex,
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
      activeIndex: b.activeIndex,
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
    return a.activeIndex === b.activeIndex && a.rowY.length === b.rowY.length &&
      a.rowY.every((y, i) => y === b.rowY[i]) &&
      a.svgHeight === b.svgHeight && a.detailTop === b.detailTop &&
      a.cardY === b.cardY && a.cardOpacity === b.cardOpacity;
  }

  function applyLayout(L) {
    svg.attr("height", L.svgHeight);
    capture.attr("height", L.stackHeight + 20);
    highlight.attr("y", L.cardY)
      .attr("height", Math.max(0, L.cardHeight))
      .attr("opacity", L.cardOpacity);
    layer.selectAll("g.track").attr("transform", d => `translate(0,${L.rowY[d.index]})`);
    layer.selectAll(".act-line")
      .attr("y1", d => L.rowY[d.index] + TITLE_HEIGHT)
      .attr("y2", d => (d.last ? L.stackHeight + ACT_LABEL_Y + 2 : L.rowY[d.index] + ROW_HEIGHT));
    layer.selectAll(".act-label").attr("y", L.stackHeight + ACT_LABEL_Y);
    if (detailNode) d3.select(detailNode).style("top", `${L.detailTop}px`);
    if (titleNode && L.activeIndex >= 0) {
      d3.select(titleNode)
        .style("left", `${margin.left + titleControlX - TITLE_CONTROL_INSET}px`)
        .style("top", `${margin.top + L.rowY[L.activeIndex] - TITLE_CONTROL_LIFT}px`);
    }
    currentLayout = L;
    sizeCanvas(totalWidth + margin.left + margin.right, L.svgHeight);
    paint();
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
      if (titleNode) d3.select(titleNode).style("display", hasActive ? null : "none");
      lastDetailHeight = detailHeight();
      const gap = hasActive ? lastDetailHeight : 0;
      const target = computeLayout(tracks.length, activeIndex, gap);

      svg.attr("width", totalWidth + margin.left + margin.right);
      capture.attr("width", totalWidth);
      highlight
        .attr("x", -HIGHLIGHT_PAD - 2)
        .attr("width", totalWidth + 2 * HIGHLIGHT_PAD + 4)
        .style("display", null);

      trackBars = tracks.map((track, i) => {
        const trackGroup = layer.append("g")
          .datum({ index: i })
          .attr("class", "track");
        drawTrackHeader(trackGroup, track, i, i === activeIndex, tracks.length > 1);
        const bars = [];
        columns.forEach(c => drawTrackAct(trackGroup, bars, track.rows, c.act, c.x0, c.x1));
        return bars;
      });
      hovered = null;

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

      // Node caches for the per-frame fisheye updates.
      tickNodes = layer.selectAll(".scene-tick").nodes().map(node => ({ node, x: node.__data__.xPos }));
      lineNodes = layer.selectAll(".act-line").nodes().map(node => ({ node, x: node.__data__.x }));
      actLabels = layer.selectAll(".act-label").nodes()
        .map(node => ({ node, d: node.__data__ }))
        .sort((a, b) => a.d.x0 - b.d.x0);
      sceneLabelRows = layer.selectAll("g.track").nodes().map(g =>
        d3.select(g).selectAll(".scene-label").nodes()
          .map(node => ({ node, x: node.__data__.xPos, shown: true }))
          .sort((a, b) => a.x - b.x));

      // The magnifier keeps its state across redraws; the focus is kept
      // inside the (possibly new) width.
      if (tween) { tween.timer.stop(); tween = null; }
      if (fisheyeFocus !== null) fisheyeFocus = clampX(fisheyeFocus);
      currentMap = focusMap(fisheyeFocus);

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

      if (titleNode && activeChanged) {
        d3.select(titleNode).interrupt()
          .style("opacity", 0)
          .transition().delay(LAYOUT_DURATION / 2).duration(LAYOUT_DURATION / 2)
          .style("opacity", 1);
      }
      if (detailNode && activeChanged) {
        d3.select(detailNode).interrupt()
          .style("opacity", 0)
          .transition().delay(LAYOUT_DURATION / 3).duration(LAYOUT_DURATION)
          .style("opacity", 1);
      }

      renderX(currentMap);
      updateCues();
      setupBrushes(tracks);
    },

    setMode,

    clearRange() {
      range = null;
      brushes.forEach(b => b && d3.brushSelection(b.group.node()) && moveSilently(b, null));
    },

    // Re-apply colorFor to every bar, e.g. after the color menu changes.
    recolor() {
      trackBars.forEach(bars => bars.forEach(b => { b.color = colorFor(b.CharID, b.WorkID, b); }));
      paint();
    }
  };

  return api;
}
