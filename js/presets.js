// Color presets for the timeline.
//
// Usage:
//   const presets = createPresets({ paragraphsByPlay, plays });
//   presets.global          // [preset]: presets that span many plays
//   presets.forPlay(workId) // [preset]: presets for one play (may be empty)
//
// A preset is { id, label, legend, apply(stack) } where
//   legend = [{ label, color }] shown under the buttons, and
//   apply(stack) returns {
//     colors:    Map<workId, Map<charId, color>>   character colors per play,
//     rowColors: Map<workId, (row) => color|undefined>  per-speech colors that
//                take priority over character colors (prose/verse, Viola/Cesario),
//     stack:     [workId] | undefined   plays to show; undefined keeps the stack
//   }
//
// Character groups below are hand-picked from filtered_tables/characters.
// All CharIDs are lowercase. CharIDs are unique across plays except the
// triumvirs (antony, octavius, lepidus), which appear in both Roman plays.

function createPresets({ paragraphsByPlay, plays }) {
  const allPlayIds = plays.map(w => w.WorkID);
  const genreById = new Map(plays.map(w => [w.WorkID, w.GenreType]));
  const STAGE_DIRECTION_ID = "xxx";
  const normId = id => String(id ?? "").trim().toLowerCase();

  // ---- Palettes ------------------------------------------------------------

  const PINKS = ["#e7298a", "#f768a1", "#c51b7d", "#fa9fb5", "#ae017e", "#dd3497"];
  const BLUES = ["#2b8cbe", "#08519c", "#4eb3d3", "#0868ac", "#6baed6", "#2171b5"];
  const PURPLES = ["#7b3294", "#9e57c2", "#542788", "#b07cc6", "#6a51a3", "#8c6bb1"];
  const ORANGES = ["#e6550d", "#fd8d3c", "#d94801", "#fdae6b", "#a63603", "#f16913"];
  const GOLDS = ["#e6a100", "#d95f02", "#f0c419", "#b8860b", "#ff8c1a", "#c76b00"];
  const YELLOWS = ["#e6c200", "#c9a800", "#f2d64b", "#b39200", "#ffdd33", "#d4b106"];
  const REDS = ["#cb181d", "#ef3b2c", "#a50f15", "#fb6a4a", "#67000d", "#e31a1c"];
  const TEALS = ["#1b9e77", "#0f7f6a", "#41b6a6", "#00695c", "#66c2a4", "#238b45"];
  const GREENS = ["#31a354", "#006d2c", "#74c476"];

  const MAN = BLUES[0];
  const WOMAN = PINKS[0];
  const UNCLEAR = PURPLES[0];

  // ---- Characters by play --------------------------------------------------

  // Women. Everyone not listed here, in UNCLEAR_GENDER or in GROUPS is a man.
  const WOMEN = new Set([
    "olivia", "maria",                                                   // Twelfth Night
    "helena", "countess-aw", "diana", "widowflorence", "mariana",       // All's Well
    "cleopatra", "charmian", "iras", "octavia",                          // Antony and Cleopatra
    "celia", "phebe", "audrey",                                          // As You Like It
    "adriana", "luciana", "aemilia", "courtezan", "luce",               // Comedy of Errors
    "volumnia", "virgilia", "valeria", "gentlewoman-cor",               // Coriolanus
    "queen-cym", "lady-cym", "mother", "firstlady-cym",                 // Cymbeline
    "gertrude", "ophelia",                                               // Hamlet
    "portia", "calpurnia",                                               // Julius Caesar
    "regan", "goneril", "cordelia",                                      // King Lear
    "princessfrance", "rosaline-lll", "katharine-iii", "maria-lll", "jaquenetta", // Love's Labour's Lost
    "ladymacbeth", "ladymacduff", "gentlewoman-mac",
    "1witch-mac", "2witch-mac", "3witch-mac", "hecate",                 // Macbeth
    "isabella-m4m", "mariana-m4m", "mistressoverdone", "juliet-m4m", "francisca", // Measure for Measure
    "portia-mv", "nerissa", "jessica",                                   // Merchant of Venice
    "mistresspage", "mistressford", "quickly", "annepage",              // Merry Wives
    "hermia", "helena-mnd", "titania", "hippolyta",                     // Midsummer
    "beatrice", "hero", "margaret", "ursula",                           // Much Ado
    "desdemona", "emilia", "bianca-oth",                                // Othello
    "juliet", "nurse-rj", "ladycapulet", "ladymontague",               // Romeo and Juliet
    "katherina", "bianca", "widow", "hostess-ts",                       // Taming of the Shrew
    "miranda", "iris", "ceres", "juno",                                 // Tempest
    "phrynia", "timandra", "firstlady", "allladies",                    // Timon
    "tamora", "lavinia", "nurse-ta",                                    // Titus
    "cressida", "helen", "cassandra", "andromache",                     // Troilus
    "silvia", "lucetta",                                                 // Two Gentlemen
    "paulina", "hermione", "perdita", "mopsa", "dorcas",
    "firstlady-wt", "emilia-wt", "secondlady-wt"                        // Winter's Tale
  ]);

  // Women disguised as men for much of the play, and beings of no clear gender.
  const UNCLEAR_GENDER = new Set([
    "viola", "rosalind", "julia-tg", "imogen",
    "ariel", "fairy", "peaseblossom", "cobweb", "mustardseed", "moth-mnd",
    "1apparition-mac", "2apparition-mac", "3apparition-mac", "time"
  ]);

  // Speakers that are several people at once ("All", "Citizens", ...).
  const GROUPS = new Set([
    "both-aw", "all-aw", "all-ac", "attandants-ac", "citizens", "all-cor",
    "bothtribunes", "both-cor", "alllords", "allconspirators", "bothcitizens",
    "allcitizens", "allpeople", "all-cym", "all-ham", "gents-ham", "all-jc",
    "citizens-jc", "severalcitizens", "all-mac", "lords-mac", "soldiers-mac",
    "all-mv", "all-mww", "all-mnd", "all-oth", "players-ts", "all-ts",
    "servants-ts", "mariners", "allservants-tim", "both-tim", "banditti",
    "allladies", "all-tim", "alllords-tim", "somespeak", "someothers",
    "all-ta", "tribunes-ta", "allgoths", "all-tc", "myrmidons", "outlaws",
    "lords-wt"
  ]);

  function genderOf(id) {
    if (WOMEN.has(id)) return "woman";
    if (UNCLEAR_GENDER.has(id)) return "unclear";
    if (GROUPS.has(id)) return "group";
    return "man";
  }

  // Clowns and fools, read generously: licensed fools, rustic clowns, comic
  // servants, buffoons, gulls and comic constables.
  const CLOWNS = {
    "12night": ["feste", "aguecheek", "belch"],
    allswell: ["clown-aw", "parolles"],
    antonycleo: ["clown-ac"],
    asyoulikeit: ["touchstone", "william-ayli", "audrey"],
    comedyerrors: ["dromiosyracuse", "dromioephesus", "pinch"],
    cymbeline: ["cloten", "firstgaoler"],
    hamlet: ["clown1-ham", "clown2-ham", "osric"],
    juliuscaesar: ["secondcommoner", "firstcommoner"],
    kinglear: ["fool-kl"],
    loveslabours: ["costard", "dull", "moth", "donadriano", "holofernes", "sirnathaniel"],
    macbeth: ["porter-mac"],
    measure: ["pompey-m4m", "elbow", "froth", "lucio", "barnardine"],
    merchantvenice: ["launcelot", "oldgobbo"],
    merrywives: ["falstaff", "slender", "sirhugh", "doctorcaius", "shallow", "pistol", "nym", "bardolph-mww", "simple"],
    midsummer: ["bottom", "quince", "flute", "snout", "snug", "starveling", "puck"],
    muchado: ["dogberry", "verges", "watchman-ma", "1watchman-ma", "2watchman-ma"],
    othello: ["clown-oth"],
    romeojuliet: ["peter-rj", "sampson", "gregory", "nurse-rj"],
    tamingshrew: ["grumio", "biondello", "sly", "curtis"],
    tempest: ["trinculo", "stephano-tem"],
    timonathens: ["fool-tim", "apemantus"],
    titus: ["clown-ta"],
    troilus: ["thersites", "pandarus"],
    twogents: ["speed", "launce", "thurio"],
    winterstale: ["clown-wt", "autolycus"]
  };

  // Kings, queens, princes, princesses and ruling dukes.
  const ROYALS = {
    "12night": ["orsino"],
    allswell: ["kingfrance-aw", "dukeflorence"],
    antonycleo: ["cleopatra", "octavius"],
    asyoulikeit: ["duke-ayli", "frederick"],
    comedyerrors: ["solinus"],
    cymbeline: ["cymbeline", "queen-cym", "imogen", "guiderius", "arviragus", "cloten"],
    hamlet: ["claudius", "gertrude", "hamlet", "hamghost", "fortinbras"],
    kinglear: ["lear", "goneril", "regan", "cordelia", "kingfrance-kl", "dukealbany", "dukecornwall", "dukeburgundy"],
    loveslabours: ["ferdinand", "princessfrance"],
    macbeth: ["duncan", "malcolm", "donalbain", "macbeth", "ladymacbeth"],
    measure: ["vincentio-m4m"],
    merchantvenice: ["duke", "princemorocco", "princearragon"],
    midsummer: ["theseus", "hippolyta", "oberon", "titania"],
    muchado: ["donpedro", "donjohn"],
    othello: ["dukevenice"],
    romeojuliet: ["escalus"],
    tempest: ["alonso", "ferdinand-tem", "prospero", "antonio-tem", "sebastian-tem"],
    titus: ["saturninus", "tamora", "bassianus", "demetrius", "chiron"],
    troilus: ["priam", "hector", "troilus", "paris-tc", "cassandra", "helenus", "deiphobus", "margarelon", "helen", "agamemnon", "menelaus", "andromache"],
    twogents: ["dukemilan"],
    winterstale: ["leontes", "hermione", "mamillius", "perdita", "polixenes", "florizel"]
  };

  // Ghosts, witches, fairies, spirits, gods and apparitions.
  const SUPERNATURAL = {
    cymbeline: ["jupiter", "leonatus", "mother", "firstbrother", "secondbrother"],
    hamlet: ["hamghost"],
    asyoulikeit: ["hymen"],
    macbeth: ["1witch-mac", "2witch-mac", "3witch-mac", "hecate", "1apparition-mac", "2apparition-mac", "3apparition-mac"],
    midsummer: ["oberon", "titania", "puck", "peaseblossom", "cobweb", "mustardseed", "moth-mnd", "fairy"],
    tempest: ["ariel", "caliban", "iris", "ceres", "juno"],
    timonathens: ["cupid"],
    winterstale: ["time"]
  };

  // Romantic lovers, including married couples whose love drives the plot.
  const LOVERS = {
    "12night": ["orsino", "olivia", "viola", "sebastian"],
    allswell: ["helena", "bertram"],
    antonycleo: ["antony", "cleopatra"],
    asyoulikeit: ["rosalind", "orlando", "celia", "oliver", "silvius", "phebe", "touchstone", "audrey"],
    comedyerrors: ["antipholussyracuse", "luciana", "adriana", "antipholusephesus"],
    cymbeline: ["imogen", "posthumusleonatus"],
    hamlet: ["hamlet", "ophelia"],
    kinglear: ["edmund", "goneril", "regan", "cordelia", "kingfrance-kl"],
    loveslabours: ["ferdinand", "princessfrance", "biron", "rosaline-lll", "dumain", "katharine-iii", "longaville", "maria-lll", "donadriano", "jaquenetta"],
    measure: ["claudio-m4m", "juliet-m4m", "angelo-m4m", "mariana-m4m"],
    merchantvenice: ["bassanio", "portia-mv", "lorenzo", "jessica", "gratiano-mv", "nerissa"],
    merrywives: ["fenton", "annepage"],
    midsummer: ["lysander", "hermia", "demetrius-mnd", "helena-mnd", "theseus", "hippolyta", "oberon", "titania"],
    muchado: ["claudio", "hero", "benedick", "beatrice"],
    othello: ["othello", "desdemona", "cassio", "bianca-oth"],
    romeojuliet: ["romeo", "juliet"],
    tamingshrew: ["petruchio", "katherina", "lucentio", "bianca", "hortensio", "widow"],
    tempest: ["ferdinand-tem", "miranda"],
    titus: ["bassianus", "lavinia", "aaron", "tamora"],
    troilus: ["troilus", "cressida", "paris-tc", "helen", "diomedes-tc"],
    twogents: ["valentine-tg", "silvia", "proteus", "julia-tg"],
    winterstale: ["florizel", "perdita"]
  };

  // Choruses and prologue speakers.
  const CHORUSES = {
    romeojuliet: ["chorus-rj"],
    troilus: ["chorus-tc"],
    winterstale: ["time"]
  };

  const PROTAGONISTS = {
    "12night": ["viola"],
    allswell: ["helena"],
    antonycleo: ["antony", "cleopatra"],
    asyoulikeit: ["rosalind", "orlando"],
    comedyerrors: ["antipholussyracuse"],
    coriolanus: ["coriolanus"],
    cymbeline: ["imogen", "posthumusleonatus"],
    hamlet: ["hamlet"],
    juliuscaesar: ["brutus"],
    kinglear: ["lear", "cordelia", "edgar"],
    loveslabours: ["ferdinand", "biron"],
    macbeth: ["macbeth"],
    measure: ["isabella-m4m", "vincentio-m4m"],
    merchantvenice: ["antonio-mv", "bassanio", "portia-mv"],
    merrywives: ["mistresspage", "mistressford"],
    midsummer: ["hermia", "lysander"],
    muchado: ["hero", "claudio", "beatrice", "benedick"],
    othello: ["othello"],
    romeojuliet: ["romeo", "juliet"],
    tamingshrew: ["petruchio"],
    tempest: ["prospero"],
    timonathens: ["timon"],
    titus: ["titusandronicus"],
    troilus: ["troilus"],
    twogents: ["valentine-tg"],
    winterstale: ["hermione", "paulina"]
  };

  const ANTAGONISTS = {
    "12night": ["malvolio"],
    allswell: ["parolles"],
    antonycleo: ["octavius"],
    asyoulikeit: ["frederick", "oliver"],
    coriolanus: ["sicinius", "juniusbrutus"],
    cymbeline: ["iachimo", "queen-cym", "cloten"],
    hamlet: ["claudius"],
    juliuscaesar: ["antony", "octavius"],
    kinglear: ["edmund", "goneril", "regan", "dukecornwall"],
    macbeth: ["macduff"],
    measure: ["angelo-m4m"],
    merchantvenice: ["shylock"],
    merrywives: ["falstaff"],
    midsummer: ["egeus"],
    muchado: ["donjohn", "borachio", "conrade"],
    othello: ["iago"],
    romeojuliet: ["tybalt"],
    tamingshrew: ["katherina"],
    tempest: ["antonio-tem", "sebastian-tem", "caliban"],
    timonathens: ["lucullus", "sempronius-tim", "ventidius"],
    titus: ["aaron", "tamora", "saturninus"],
    troilus: ["achilles", "diomedes-tc"],
    twogents: ["proteus"],
    winterstale: ["leontes"]
  };

  // ---- Prose vs verse --------------------------------------------------------

  // The text does not mark prose or verse, so each speech is classified from
  // its line breaks (checked against published prose shares per play):
  //  - Verse lines hold about 10 syllables (12 at most) and always start with
  //    a capital letter.
  //  - Prose is wrapped at a fixed width, so its lines run longer (13+
  //    syllables) and often continue mid-sentence with a lowercase word.
  //  - Some verse lines are split by the data ("prisoner to / an emperor"),
  //    so one lowercase line alone does not make a long speech prose.
  // Speeches that cannot be told apart (most one-liners) take the mode of the
  // nearest classified speech in the same scene.

  function syllables(line) {
    let n = 0;
    (line.toLowerCase().match(/[a-z']+/g) ?? []).forEach(raw => {
      const word = raw.replace(/^'+|'+$/g, "");
      if (!word) return;
      let groups = (word.match(/[aeiouy]+/g) ?? []).length;
      if (word.endsWith("e") && !word.endsWith("le") && !word.endsWith("ee") && groups > 1) groups--;
      n += Math.max(1, groups);
    });
    return n;
  }

  function lineMode(text) {
    // Remove stage directions, including ones that span several lines.
    const lines = String(text ?? "").trim()
      .replace(/\[p\]/g, "\u0000")
      .replace(/\[[^\]]*\]/g, "")
      .split("\u0000")
      .map(l => l.replace(/^[\s'"(\-]+/, "").trim())
      .filter(l => /[A-Za-z]/.test(l));
    if (!lines.length) return null;

    if (lines.length === 1) return syllables(lines[0]) >= 15 ? "prose" : null;

    const continued = lines.slice(1);
    const wrapped = lines.slice(0, -1);           // every line but the last is full width
    const lower = continued.map(l => /^[a-z]/.test(l));
    const wrappedSyllables = wrapped.map(syllables);

    if (continued.length === 1) {
      const s = wrappedSyllables[0];
      if (lower[0] && s >= 10) return "prose";
      if (s >= 13) return "prose";
      if (!lower[0] && s <= 12 && syllables(continued[0]) >= 7) return "verse";
      return null;
    }

    const lowerShare = lower.filter(Boolean).length / continued.length;
    const median = wrappedSyllables.slice().sort((a, b) => a - b)[Math.floor(wrappedSyllables.length / 2)];
    return lowerShare >= 0.3 || median >= 13 ? "prose" : "verse";
  }

  let modeById = null;   // ParagraphID -> "prose" | "verse", computed on first use
  function speechModes() {
    if (modeById) return modeById;
    modeById = new Map();
    paragraphsByPlay.forEach(rows => {
      const scenes = d3.group(rows.filter(r => normId(r.CharID) !== STAGE_DIRECTION_ID),
                              r => `${r.Section}.${r.Chapter}`);
      scenes.forEach(sceneRows => {
        const modes = sceneRows.map(r => lineMode(r.PlainText));
        // Fill gaps from the previous speech, then from the next one.
        let last = null;
        for (let i = 0; i < modes.length; i++) {
          if (modes[i] === null) modes[i] = last;
          last = modes[i];
        }
        last = null;
        for (let i = modes.length - 1; i >= 0; i--) {
          if (modes[i] === null) modes[i] = last;
          last = modes[i];
        }
        sceneRows.forEach((r, i) => modeById.set(r.ParagraphID, modes[i] ?? "verse"));
      });
    });
    return modeById;
  }

  // ---- Builders --------------------------------------------------------------

  // One Map<charId, color> per play, from { workId: [ids] } and a color rule.
  function colorsFromGroups(groups, colorRule) {
    const colors = new Map();
    allPlayIds.forEach(workId => {
      const ids = groups[workId] ?? [];
      colors.set(workId, new Map(ids.map((id, i) => [id, colorRule(id, i, workId)])));
    });
    return colors;
  }

  const cycle = palette => (id, i) => palette[i % palette.length];

  // Shades by gender: a separate counter per gender keeps shades distinct.
  function genderShades() {
    const counters = new Map();
    return (id, i, workId) => {
      const g = genderOf(id);
      const key = `${workId}|${g}`;
      const n = counters.get(key) ?? 0;
      counters.set(key, n + 1);
      const palette = g === "woman" ? PINKS : g === "unclear" ? PURPLES : BLUES;
      return palette[n % palette.length];
    };
  }

  const playsWith = groups => allPlayIds.filter(w => (groups[w] ?? []).length);
  const noRowColors = () => new Map();

  // ---- Global presets ------------------------------------------------------

  const global = [
    {
      id: "clowns",
      label: "Clowns & fools (comedies)",
      legend: [{ label: "Clowns, fools & comic servants", color: GOLDS[0] }],
      apply: () => ({
        colors: colorsFromGroups(CLOWNS, cycle(GOLDS)),
        rowColors: noRowColors(),
        stack: playsWith(CLOWNS).filter(w => genreById.get(w) === "c")
      })
    },
    {
      id: "royals",
      label: "Royals",
      legend: [{ label: "Kings, queens, princes & ruling dukes", color: PURPLES[0] }],
      apply: () => ({
        colors: colorsFromGroups(ROYALS, cycle(PURPLES)),
        rowColors: noRowColors(),
        stack: playsWith(ROYALS)
      })
    },
    {
      id: "prose-verse",
      label: "Prose vs verse",
      legend: [{ label: "Prose", color: "#8c510a" }, { label: "Verse", color: "#7b3294" }],
      apply: () => {
        const modes = speechModes();
        const rule = row => {
          const m = modes.get(row.ParagraphID);
          return m === "prose" ? "#8c510a" : m === "verse" ? "#7b3294" : undefined;
        };
        return {
          colors: colorsFromGroups({}, () => null),
          rowColors: new Map(allPlayIds.map(w => [w, rule]))
        };
      }
    },
    {
      id: "supernatural",
      label: "Supernatural beings",
      legend: [{ label: "Ghosts, witches, fairies, spirits & gods", color: TEALS[0] }],
      apply: () => ({
        colors: colorsFromGroups(SUPERNATURAL, cycle(TEALS)),
        rowColors: noRowColors(),
        stack: playsWith(SUPERNATURAL)
      })
    },
    {
      id: "lovers",
      label: "Lovers",
      legend: [
        { label: "Women", color: WOMAN },
        { label: "Men", color: MAN },
        { label: "Unclear (e.g. Viola/Cesario)", color: UNCLEAR }
      ],
      apply: () => ({
        colors: colorsFromGroups(LOVERS, genderShades()),
        rowColors: noRowColors(),
        stack: playsWith(LOVERS)
      })
    },
    {
      id: "choruses",
      label: "Choruses",
      legend: [
        { label: "Chorus / prologue", color: YELLOWS[0] },
        { label: "Voices speaking together (All, Both, Citizens…)", color: GREENS[0] }
      ],
      apply: () => {
        const colors = colorsFromGroups(CHORUSES, () => YELLOWS[0]);
        // Group voices are choral too; color them in a second shade.
        paragraphsByPlay.forEach((rows, workId) => {
          const map = colors.get(workId) ?? new Map();
          new Set(rows.map(r => normId(r.CharID))).forEach(id => {
            if (GROUPS.has(id) && !map.has(id)) map.set(id, GREENS[0]);
          });
          colors.set(workId, map);
        });
        const stack = allPlayIds.filter(w => (CHORUSES[w] ?? []).length);
        return { colors, rowColors: noRowColors(), stack };
      }
    },
    {
      id: "protagonists",
      label: "Protagonists vs antagonists",
      legend: [{ label: "Protagonists", color: BLUES[0] }, { label: "Antagonists", color: REDS[0] }],
      apply: () => {
        const colors = colorsFromGroups(PROTAGONISTS, cycle(BLUES));
        allPlayIds.forEach(w => (ANTAGONISTS[w] ?? []).forEach((id, i) =>
          colors.get(w).set(id, REDS[i % REDS.length])));
        return { colors, rowColors: noRowColors() };
      }
    },
    {
      id: "gender",
      label: "Men vs women",
      legend: [
        { label: "Men", color: MAN },
        { label: "Women", color: WOMAN },
        { label: "Unclear / disguised", color: UNCLEAR }
      ],
      apply: () => {
        const colors = new Map();
        paragraphsByPlay.forEach((rows, workId) => {
          const map = new Map();
          new Set(rows.map(r => normId(r.CharID))).forEach(id => {
            if (id === STAGE_DIRECTION_ID) return;
            const g = genderOf(id);
            if (g !== "group") map.set(id, g === "woman" ? WOMAN : g === "unclear" ? UNCLEAR : MAN);
          });
          colors.set(workId, map);
        });
        return { colors, rowColors: noRowColors() };
      }
    }
  ];

  // ---- Per-play presets ------------------------------------------------------

  // A preset that colors named groups in one play.
  function playGroups(workId, id, label, groups) {
    const map = new Map();
    const legend = [];
    groups.forEach(g => {
      g.ids.forEach((charId, i) => map.set(charId, g.palette[i % g.palette.length]));
      legend.push({ label: g.label, color: g.palette[0] });
    });
    return {
      id, label, legend,
      apply: () => ({
        colors: new Map([[workId, new Map(map)]]),
        rowColors: new Map([[workId, null]])
      })
    };
  }

  // Viola speaks as herself when shipwrecked (1.2), in her ring soliloquy
  // (2.2), and from the recognition with Sebastian ("My father had a mole
  // upon his brow", 5.1) onward. Otherwise she is Cesario.
  function violaRowRule() {
    const rows = paragraphsByPlay.get("12night") ?? [];
    const mole = rows.find(r => /mole upon his brow/.test(r.PlainText));
    const revealAt = mole ? +mole.ParagraphNum : Infinity;
    return row => {
      if (normId(row.CharID) !== "viola") return undefined;
      const act = +row.Section, scene = +row.Chapter;
      const herself = (act === 1 && scene === 2)
        || (act === 2 && scene === 2 && /I am the man/.test(row.PlainText))
        || (act === 5 && +row.ParagraphNum >= revealAt);
      return herself ? PINKS[0] : BLUES[1];
    };
  }

  const PER_PLAY = {
    midsummer: [
      playGroups("midsummer", "mnd-groups", "Lovers / Athenians / Mechanicals / Fairies", [
        { label: "Lovers", palette: PINKS, ids: ["lysander", "hermia", "demetrius-mnd", "helena-mnd"] },
        { label: "Other Athenians", palette: PURPLES, ids: ["theseus", "hippolyta", "egeus", "philostrate"] },
        { label: "Mechanicals", palette: ORANGES, ids: ["bottom", "quince", "flute", "snout", "snug", "starveling"] },
        { label: "Fairies", palette: BLUES, ids: ["oberon", "titania", "puck", "peaseblossom", "cobweb", "mustardseed", "moth-mnd", "fairy"] }
      ])
    ],
    "12night": [
      playGroups("12night", "tn-triangle", "Olivia, Viola/Cesario, Orsino", [
        { label: "Olivia", palette: [PINKS[0]], ids: ["olivia"] },
        { label: "Viola/Cesario", palette: [UNCLEAR], ids: ["viola"] },
        { label: "Orsino", palette: [BLUES[0]], ids: ["orsino"] }
      ]),
      {
        id: "tn-viola",
        label: "Viola as herself vs as Cesario",
        legend: [{ label: "Viola (as herself)", color: PINKS[0] }, { label: "Viola (as Cesario)", color: BLUES[1] }],
        apply: () => ({
          colors: new Map([["12night", new Map()]]),
          rowColors: new Map([["12night", violaRowRule()]])
        })
      }
    ],
    macbeth: [
      playGroups("macbeth", "mac-families", "Families", [
        { label: "Macbeths", palette: REDS, ids: ["macbeth", "ladymacbeth"] },
        { label: "Duncan's family", palette: PURPLES, ids: ["duncan", "malcolm", "donalbain"] },
        { label: "Macduffs", palette: BLUES, ids: ["macduff", "ladymacduff", "son-mac"] },
        { label: "Banquo & Fleance", palette: GREENS, ids: ["banquo", "fleance"] },
        { label: "Siwards", palette: GOLDS, ids: ["siward", "youngsiward"] }
      ])
    ],
    romeojuliet: [
      playGroups("romeojuliet", "rj-houses", "Capulets / Montagues / Neutral", [
        { label: "Capulets", palette: PINKS, ids: ["capulet", "ladycapulet", "juliet", "tybalt", "nurse-rj", "capulet2", "sampson", "gregory", "peter-rj", "servant-rj", "1servant-rj", "2servant-rj"] },
        { label: "Montagues", palette: BLUES, ids: ["montague", "ladymontague", "romeo", "benvolio", "balthasar", "abraham-rj"] },
        { label: "Neutral", palette: YELLOWS, ids: ["escalus", "mercutio", "paris", "page-rj", "friarlaurence", "friarjohn", "apothecary", "chorus-rj"] }
      ])
    ]
  };

  return {
    global,
    forPlay: workId => PER_PLAY[workId] ?? []
  };
}
