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
//                take priority over character colors (Viola/Cesario),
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
  // Checked against each play's list of characters in the Folger editions;
  // the women and unclear sets agree with it, and no woman is missing.
  const WOMEN = new Set([
    "olivia", "maria",                                                   // Twelfth Night
    "helena", "countess-aw", "diana", "widowflorence", "mariana",       // All's Well
    "cleopatra", "charmian", "iras", "octavia",                          // Antony and Cleopatra
    "celia", "phebe", "audrey",                                          // As You Like It
    "adriana", "luciana", "aemilia", "courtezan", "luce",               // Comedy of Errors
    "volumnia", "virgilia", "valeria", "gentlewoman-cor",               // Coriolanus
    "queen-cym", "lady-cym", "mother", "firstlady-cym",                 // Cymbeline
    "gertrude", "ophelia", "playerqueen-ham",                            // Hamlet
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

  // Clowns and fools, read generously: licensed fools (Touchstone, Feste,
  // Lear's Fool, Lavatch), rustic clowns and comic servants (Costard, Launce,
  // the Dromios), buffoons, gulls and comic constables (Dogberry). Courtiers
  // who are merely foppish, like Osric, are left out.
  // Sources: Wikipedia, "Shakespearean fool"; nosweatshakespeare.com, "The
  // Ultimate Guide to Shakespeare's Fools"; LitCharts and SparkNotes on the
  // Nurse as the comic relief of Romeo and Juliet.
  const CLOWNS = {
    "12night": ["feste", "aguecheek", "belch", "fabian-12"],
    allswell: ["clown-aw", "parolles"],
    antonycleo: ["clown-ac"],
    asyoulikeit: ["touchstone", "william-ayli", "audrey"],
    comedyerrors: ["dromiosyracuse", "dromioephesus", "pinch"],
    cymbeline: ["cloten", "firstgaoler"],
    hamlet: ["clown1-ham", "clown2-ham"],     // the gravediggers, "Clowns" in the Folio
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

  // Kings, queens, princes, princesses and ruling dukes, with their children.
  // Checked against the Folger lists of characters: everyone they describe as
  // king, queen, prince, duke or their child is here, and no one else.
  // Left out: Octavius, who in Antony and Cleopatra is one of three
  // triumvirs, not yet emperor; and Cloten, the Queen's son by an earlier
  // husband ("Lord Cloten" in the Internet Shakespeare Editions), who is only
  // Cymbeline's stepson.
  const ROYALS = {
    "12night": ["orsino"],
    allswell: ["kingfrance-aw", "dukeflorence"],
    antonycleo: ["cleopatra"],
    asyoulikeit: ["duke-ayli", "frederick", "rosalind", "celia"],
    comedyerrors: ["solinus"],
    cymbeline: ["cymbeline", "queen-cym", "imogen", "guiderius", "arviragus"],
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
    tempest: ["alonso", "ferdinand-tem", "prospero", "miranda", "antonio-tem", "sebastian-tem"],
    titus: ["saturninus", "tamora", "bassianus", "demetrius", "chiron"],
    troilus: ["priam", "hector", "troilus", "paris-tc", "cassandra", "helenus", "deiphobus", "margarelon", "helen", "agamemnon", "menelaus", "andromache"],
    twogents: ["dukemilan", "silvia"],
    winterstale: ["leontes", "hermione", "mamillius", "perdita", "polixenes", "florizel"]
  };

  // Ghosts, witches, fairies, spirits, gods and apparitions. Caliban is
  // included as the witch Sycorax's son, half human and half monster
  // ("monster" appears over forty times in The Tempest; Wikipedia, Britannica).
  const SUPERNATURAL = {
    cymbeline: ["jupiter", "leonatus", "mother", "firstbrother", "secondbrother"],
    hamlet: ["hamghost"],
    juliuscaesar: ["caesarghost"],
    asyoulikeit: ["hymen"],
    macbeth: ["1witch-mac", "2witch-mac", "3witch-mac", "hecate", "1apparition-mac", "2apparition-mac", "3apparition-mac"],
    midsummer: ["oberon", "titania", "puck", "peaseblossom", "cobweb", "mustardseed", "moth-mnd", "fairy"],
    tempest: ["ariel", "caliban", "iris", "ceres", "juno"],
    timonathens: ["cupid"],
    winterstale: ["time"]
  };

  // Romantic lovers, including married couples whose love drives the plot.
  // Suitors who are turned down (Paris, Doctor Caius, Slender, Burgundy,
  // William) are left out.
  const LOVERS = {
    "12night": ["orsino", "olivia", "viola", "sebastian", "belch", "maria"],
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
    winterstale: ["leontes", "hermione", "florizel", "perdita"]
  };

  // Choruses and prologue speakers: the sonnet Chorus of Romeo and Juliet,
  // the armed Prologue of Troilus and Cressida, and Time, who speaks as Chorus
  // across the sixteen-year gap in The Winter's Tale (Folger, 4.1).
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
    tamingshrew: ["petruchio", "katherina"],
    tempest: ["prospero"],
    timonathens: ["timon"],
    titus: ["titusandronicus"],
    troilus: ["troilus"],
    twogents: ["valentine-tg"],
    winterstale: ["hermione", "paulina"]
  };

  // Antagonists here are the characters who work against the protagonists,
  // not necessarily villains:
  //  - Macbeth is his own antagonist too, but the characters who oppose him
  //    are Macduff and Malcolm (SparkNotes, "Antagonist in Macbeth").
  //  - Malvolio is the comic antagonist of Twelfth Night, the butt of the
  //    subplot rather than a villain (SparkNotes, LitCharts).
  //  - In All's Well, Bertram resists Helena; Parolles is his parasitic
  //    follower and comic foil (Shmoop; Internet Shakespeare Editions).
  //  - The Taming of the Shrew has no antagonist character: Katherina and
  //    Petruchio are both protagonists (Shmoop).
  //  - Timon's false friends are Lucullus, Lucius, Sempronius and Ventidius
  //    (Folger, Act 3). Lucius's lines are restored in dataFixes.js.
  const ANTAGONISTS = {
    "12night": ["malvolio"],
    allswell: ["bertram"],
    antonycleo: ["octavius"],
    asyoulikeit: ["frederick", "oliver"],
    coriolanus: ["sicinius", "juniusbrutus"],
    cymbeline: ["iachimo", "queen-cym", "cloten"],
    hamlet: ["claudius"],
    juliuscaesar: ["antony", "octavius"],
    kinglear: ["edmund", "goneril", "regan", "dukecornwall"],
    macbeth: ["macduff", "malcolm"],
    measure: ["angelo-m4m"],
    merchantvenice: ["shylock"],
    merrywives: ["falstaff"],
    midsummer: ["egeus"],
    muchado: ["donjohn", "borachio", "conrade"],
    othello: ["iago"],
    romeojuliet: ["tybalt"],
    tempest: ["antonio-tem", "sebastian-tem", "caliban"],
    timonathens: ["lucullus", "lucius-tim", "sempronius-tim", "ventidius"],
    titus: ["aaron", "tamora", "saturninus"],
    troilus: ["achilles", "diomedes-tc"],
    twogents: ["proteus"],
    winterstale: ["leontes"]
  };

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
  // upon his brow", 5.1) onward. Otherwise she is Cesario. The mole line opens
  // the recognition scene in which Sebastian learns "Cesario" is his sister
  // (Folger and Internet Shakespeare Editions texts of 5.1).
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
    // Groups follow the Folger list of characters: "Four lovers", Theseus's
    // court, the six craftsmen, and Oberon and Titania's fairies with Robin
    // Goodfellow (Puck).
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
    // Families as in the Folger list of characters.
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
      // Sources: the play's list of characters, in this data and in the Folger
      // edition ("MERCUTIO, the Prince's kinsman and Romeo's friend"; "PARIS,
      // the Prince's kinsman and Juliet's suitor").
      // Mercutio and Paris are both the Prince's kinsmen, but each takes a
      // side: Mercutio is Romeo's friend and dies fighting Tybalt for him;
      // Paris is Capulet's choice of husband for Juliet. Paris's page follows
      // him. Only the Prince, the friars, the apothecary and the Chorus stand
      // apart from the feud.
      playGroups("romeojuliet", "rj-houses", "Capulets / Montagues / Neutral", [
        { label: "Capulets & allies (incl. Paris)", palette: PINKS, ids: ["capulet", "ladycapulet", "juliet", "tybalt", "nurse-rj", "capulet2", "paris", "page-rj", "sampson", "gregory", "peter-rj", "servant-rj", "1servant-rj", "2servant-rj"] },
        { label: "Montagues & allies (incl. Mercutio)", palette: BLUES, ids: ["montague", "ladymontague", "romeo", "benvolio", "mercutio", "balthasar", "abraham-rj"] },
        { label: "Neutral (Prince, friars, apothecary, Chorus)", palette: YELLOWS, ids: ["escalus", "friarlaurence", "friarjohn", "apothecary", "chorus-rj"] }
      ])
    ]
  };

  return {
    global,
    forPlay: workId => PER_PLAY[workId] ?? []
  };
}
