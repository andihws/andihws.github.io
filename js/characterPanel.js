// Menu below the timeline for choosing which characters are highlighted, and
// in what color. Each character is an outlined chip: click it to toggle the
// highlight, or use its swatch to pick a color. Chips flow in columns.
//
// Usage:
//   const panel = createCharacterPanel({ container: "#character-panel", onChange,
//                                        onBeforeChange, onUndo, onRedo });
//   panel.setPlay(cast, colors, title);
//   panel.setHistory({ canUndo, canRedo });   // enables the Undo / Redo buttons
//
// `cast`     - [{ id, name, count }] for one play, most bars first
// `colors`   - Map<id, color> holding only the highlighted characters. The panel
//              edits this map in place, then calls onChange().
// `title`    - optional play title shown in the header
// `onChange` - called after any selection or color change
// `onBeforeChange` - called just before one, so the change can be undone. A
//              drag in the color picker is one change: it is reported on the
//              first "input" event only.
// `onUndo`, `onRedo` - called by the header's Undo and Redo buttons

function createCharacterPanel({
  container, onChange = () => {}, onBeforeChange = () => {}, onUndo = () => {}, onRedo = () => {}
}) {
  const palette = d3.schemeTableau10;

  const root = d3.select(container).attr("class", "character-panel");

  const header = root.append("div").attr("class", "character-panel-header");
  const titleEl = header.append("span").attr("class", "character-panel-title").text("Characters");
  header.append("span").attr("class", "character-panel-hint")
    .text("Click to highlight · swatch to recolor");
  const undoButton = header.append("button")
    .attr("type", "button")
    .attr("class", "history-button")
    .attr("data-tip", "Undo the last color change on this timeline (⌘Z)")
    .property("disabled", true)
    .text("↩ Undo")
    .on("click", () => onUndo());
  const redoButton = header.append("button")
    .attr("type", "button")
    .attr("class", "history-button")
    .attr("data-tip", "Redo (⇧⌘Z)")
    .property("disabled", true)
    .text("↪ Redo")
    .on("click", () => onRedo());
  const clearButton = header.append("button")
    .attr("type", "button")
    .attr("class", "reset-button")
    .attr("data-tip", "Uncolor every character in this play")
    .text("↺ Clear");

  const list = root.append("div").attr("class", "character-panel-list");

  let currentColors = new Map();

  // Show a chip as highlighted (colored outline and tint) or not (grey, faded).
  function applyState(chip, on, color) {
    chip.classed("on", on)
      .attr("aria-pressed", on)
      .style("--chip-color", color);
  }

  clearButton.on("click", () => {
    onBeforeChange();
    currentColors.clear();
    list.selectAll(".character-chip").each(function () {
      const chip = d3.select(this);
      applyState(chip, false, chip.select("input").property("value"));
    });
    onChange();
  });

  return {
    setHistory({ canUndo, canRedo }) {
      undoButton.property("disabled", !canUndo);
      redoButton.property("disabled", !canRedo);
    },

    setPlay(cast, colors, title) {
      currentColors = colors;
      titleEl.text(title ? `Characters — ${title}` : "Characters");
      list.selectAll("*").remove();

      cast.forEach((c, rank) => {
        // Show the chosen color, or a suggestion if the character is not highlighted.
        const suggested = colors.get(c.id) ?? palette[rank % palette.length];

        const chip = list.append("div")
          .attr("class", "character-chip")
          .attr("role", "button")
          .attr("tabindex", 0)
          .attr("title", `${c.name}: ${c.count} speeches`);

        const picker = chip.append("input")
          .attr("type", "color")
          .attr("aria-label", `Color for ${c.name}`)
          .property("value", suggested);

        chip.append("span").attr("class", "character-name").text(c.name);
        chip.append("span").attr("class", "character-count").text(c.count);

        applyState(chip, colors.has(c.id), suggested);

        const toggle = () => {
          onBeforeChange();
          const color = picker.property("value");
          if (colors.has(c.id)) colors.delete(c.id);
          else colors.set(c.id, color);
          applyState(chip, colors.has(c.id), color);
          onChange();
        };

        // Clicks on the swatch open the color picker instead of toggling.
        chip.on("click", event => {
          if (event.target === picker.node()) return;
          toggle();
        });
        chip.on("keydown", event => {
          if (event.target === picker.node()) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          }
        });

        // Picking a color also highlights the character. "input" fires while
        // dragging; "change" when the pick is done.
        let dragging = false;
        picker.on("input", function () {
          if (!dragging) onBeforeChange();
          dragging = true;
          colors.set(c.id, this.value);
          applyState(chip, true, this.value);
          onChange();
        });
        picker.on("change", () => { dragging = false; });
      });
    }
  };
}
