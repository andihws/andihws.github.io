// Tooltip for examining bars in the play timeline.
//
// Usage:
//   const tooltip = createTimelineTooltip({ playText, colorFor });
//   selection.on("mouseenter", (event, d) => tooltip.show(event, d))
//            .on("mousemove",  event => tooltip.move(event))
//            .on("mouseleave", () => tooltip.hide());
//
// `playText` - text cleaning helpers from createPlayText (js/playText.js)
// `colorFor` - function(CharID, WorkID, row) -> color for the speaker name
//
// Callers only pass the raw paragraph row; speaker IDs, speech text and scene
// locations are cleaned by playText. Works for any play: CharIDs are unique
// across plays, and scenes are looked up by the row's WorkID.
//
// Every line of the speech is shown. A long speech flows into newspaper
// columns, as many as it needs to fit the window's height (up to what fits
// the window's width), so nothing has to scroll.

function createTimelineTooltip({ playText, colorFor = () => "#333" }) {
  const OFFSET = 12;
  const MARGIN = 8;          // kept clear around the tooltip inside the window
  const COLUMN_WIDTH = 300;  // one column, including the gap
  const MIN_COLUMN_WIDTH = 230;
  const COLUMN_GAP = 20;
  const { cleanSpeaker, cleanLines, formatLocation, isStageDirection } = playText;

  // ---- DOM -----------------------------------------------------------------

  const tip = d3.select("body").append("div")
    .attr("class", "timeline-tooltip")
    .style("position", "absolute")
    .style("pointer-events", "none")
    .style("display", "none")
    .style("box-sizing", "border-box")
    .style("padding", "8px 10px")
    .style("background", "#fff")
    .style("border", "1px solid #ccc")
    .style("border-radius", "4px")
    .style("box-shadow", "0 2px 6px rgba(0, 0, 0, 0.15)")
    .style("font", "12px/1.4 sans-serif")
    .style("color", "#222")
    .style("z-index", 10);

  // Built with .text() only: the play text never goes through innerHTML.
  function render(row) {
    tip.selectAll("*").remove();

    const speaker = cleanSpeaker(row.CharID);
    const isDirection = isStageDirection(row.CharID);

    tip.append("div")
      .style("font-weight", "bold")
      .style("color", isDirection ? "#666" : colorFor(row.CharID, row.WorkID, row))
      .text(speaker.name);

    if (speaker.role) {
      tip.append("div")
        .style("font-size", "11px")
        .style("color", "#777")
        .text(speaker.role);
    }

    const lines = cleanLines(row.PlainText);
    const location = formatLocation(row.WorkID, row.Section, row.Chapter);
    tip.append("div")
      .style("font-size", "11px")
      .style("color", "#555")
      .style("margin", "2px 0 6px")
      .style("padding-bottom", "4px")
      .style("border-bottom", "1px solid #eee")
      .text(lines.length > 1 ? `${location} · ${lines.length} lines` : location);

    const body = tip.append("div")
      .attr("class", "tooltip-lines")
      .style("column-gap", `${COLUMN_GAP}px`)
      .style("column-rule", "1px solid #eee");

    lines.forEach(segments => {
      // Wrapped lines indent after their first row, so verse lines stay
      // distinct; a line never splits across columns.
      const line = body.append("div")
        .style("break-inside", "avoid")
        .style("padding-left", "1em")
        .style("text-indent", "-1em");
      segments.forEach((seg, i) => {
        if (i > 0) line.append("span").text(" ");
        if (seg.direction || isDirection) {
          line.append("em").style("color", "#666").text(seg.text);
        } else {
          line.append("span").text(seg.text);
        }
      });
    });

  }

  // Pick the number of columns: one if the speech fits the window's height,
  // otherwise the fewest that fit. In a small window the columns narrow (down
  // to MIN_COLUMN_WIDTH) and then the text shrinks a size; only if even that
  // is not enough is the end faded out, with a note.
  function layout() {
    const body = tip.select(".tooltip-lines");
    // Measure at the page's top left: near the window's right edge the box
    // would be squeezed narrower than it will be once placed.
    tip.style("left", "0px").style("top", "0px");
    tip.style("width", null).style("max-width", `${COLUMN_WIDTH + 20}px`);
    body.style("column-count", null).style("max-height", null).style("overflow", null)
      .style("font-size", null).style("-webkit-mask-image", null).style("mask-image", null);
    tip.select(".tooltip-more").remove();

    const node = tip.node();
    const fits = () => body.node().offsetHeight <= available;
    const header = node.offsetHeight - body.node().offsetHeight;
    const available = window.innerHeight - 2 * MARGIN - header - 16;
    if (fits()) return;

    const room = window.innerWidth - 2 * MARGIN;
    const maxColumns = Math.max(1, Math.floor(room / MIN_COLUMN_WIDTH));
    const setColumns = n => {
      tip.style("max-width", null).style("width", `${Math.min(n * COLUMN_WIDTH + 20, room)}px`);
      body.style("column-count", n);
    };
    let columns = 1;
    while (columns < maxColumns && !fits()) setColumns(++columns);
    if (!fits()) body.style("font-size", "11px");
    if (fits()) return;

    const fade = "linear-gradient(to bottom, #000 85%, transparent)";
    body.style("max-height", `${available - 18}px`).style("overflow", "hidden")
      .style("-webkit-mask-image", fade).style("mask-image", fade);
    tip.append("div")
      .attr("class", "tooltip-more")
      .style("font-size", "11px")
      .style("color", "#888")
      .text("Continues — enlarge the window, or click it in Parchment to read it all");
  }

  // Place near the pointer, flipping left/up when the box would leave the
  // window, and always keeping the whole box on screen.
  function position(event) {
    const node = tip.node();
    const w = node.offsetWidth;
    const h = node.offsetHeight;

    let x = event.clientX + OFFSET;
    let y = event.clientY + OFFSET;
    if (x + w > window.innerWidth - MARGIN) x = event.clientX - OFFSET - w;
    if (y + h > window.innerHeight - MARGIN) y = event.clientY - OFFSET - h;
    x = Math.max(MARGIN, Math.min(x, window.innerWidth - MARGIN - w));
    y = Math.max(MARGIN, Math.min(y, window.innerHeight - MARGIN - h));

    tip.style("left", `${x + window.scrollX}px`)
       .style("top", `${y + window.scrollY}px`);
  }

  return {
    show(event, row) {
      render(row);
      tip.style("display", null);
      layout();
      position(event);
    },
    move(event) {
      position(event);
    },
    hide() {
      tip.style("display", "none");
    }
  };
}
