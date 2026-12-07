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

function createTimelineTooltip({ playText, colorFor = () => "#333" }) {
  const MAX_LINES = 8;
  const OFFSET = 12;
  const { cleanSpeaker, cleanLines, formatLocation, isStageDirection } = playText;

  // ---- DOM -----------------------------------------------------------------

  const tip = d3.select("body").append("div")
    .attr("class", "timeline-tooltip")
    .style("position", "absolute")
    .style("pointer-events", "none")
    .style("display", "none")
    .style("max-width", "320px")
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

    tip.append("div")
      .style("font-size", "11px")
      .style("color", "#555")
      .style("margin", "2px 0 6px")
      .style("padding-bottom", "4px")
      .style("border-bottom", "1px solid #eee")
      .text(formatLocation(row.WorkID, row.Section, row.Chapter));

    const lines = cleanLines(row.PlainText);
    const body = tip.append("div");

    lines.slice(0, MAX_LINES).forEach(segments => {
      const line = body.append("div");
      segments.forEach((seg, i) => {
        if (i > 0) line.append("span").text(" ");
        if (seg.direction || isDirection) {
          line.append("em").style("color", "#666").text(seg.text);
        } else {
          line.append("span").text(seg.text);
        }
      });
    });

    if (lines.length > MAX_LINES) {
      body.append("div")
        .style("color", "#888")
        .style("margin-top", "2px")
        .text(`… +${lines.length - MAX_LINES} more lines`);
    }
  }

  // Place near the pointer, flipping left/up when the box would leave the window.
  function position(event) {
    const node = tip.node();
    const w = node.offsetWidth;
    const h = node.offsetHeight;

    let left = event.pageX + OFFSET;
    let top = event.pageY + OFFSET;
    if (event.clientX + OFFSET + w > window.innerWidth) left = event.pageX - OFFSET - w;
    if (event.clientY + OFFSET + h > window.innerHeight) top = event.pageY - OFFSET - h;

    tip.style("left", `${Math.max(0, left)}px`)
       .style("top", `${Math.max(0, top)}px`);
  }

  return {
    show(event, row) {
      render(row);
      tip.style("display", null);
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
