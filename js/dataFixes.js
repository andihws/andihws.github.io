// Corrections to the source tables, applied once after loading so the data
// files stay as published.
//
// Usage:
//   applyDataFixes({ paragraphs, characters });   // edits the arrays in place
//
// Speaker fixes move speeches to the right character; character fixes correct
// names and descriptions (shown in tooltips) or add a missing character.
//
// The speaker fixes come from lining up every scene's order of speakers with
// the Folger Shakespeare editions (folger.edu, plain-text downloads) and
// reading each disagreement in context. Only plain errors are fixed here,
// where the speech cannot belong to the character it is given to. Places
// where editions genuinely differ are left as they are, for example
// Salarino/Solanio in The Merchant of Venice, "Abhorred slave" (Prospero or
// Miranda) in The Tempest, or the ladies' lines in Love's Labour's Lost 2.1.

function applyDataFixes({ paragraphs, characters }) {
  const normId = id => String(id ?? "").trim().toLowerCase();

  // Speeches attributed to the wrong character: either every speech by
  // `from` in one scene, or listed ParagraphIDs.
  const SPEAKER_FIXES = [
    // Timon 3.2: the lord who refuses Timon a loan ("What a wicked beast was I
    // to disfurnish myself...") is Lucius, not Lucilius, Timon's servant.
    { workId: "timonathens", section: 3, chapter: 2, from: "lucilius", to: "lucius-tim" },
    // Hamlet 3.2: the play within the play is spoken by the Player King and
    // Player Queen, not by Claudius and Gertrude, who are watching it.
    { workId: "hamlet", ids: [638617, 638619, 638622, 638625], to: "playerking-ham" },
    { workId: "hamlet", ids: [638618, 638620, 638623], to: "playerqueen-ham" },
    // Julius Caesar 3.1: "I could be well moved, if I were as you ... But I am
    // constant as the northern star" is Caesar's, not Cassius's.
    { workId: "juliuscaesar", ids: [645750], to: "juliuscaesar" },
    // Julius Caesar 4.3: Caesar is dead; the speaker is his Ghost.
    { workId: "juliuscaesar", section: 4, chapter: 3, from: "juliuscaesar", to: "caesarghost" },
    // Much Ado 3.2: "Even she; Leonato's Hero, your Hero, every man's Hero"
    // is Don John's accusation, not Don Pedro's.
    { workId: "muchado", ids: [653967], to: "donjohn" },
    // Merry Wives 4.2: "Which way should he go? how should I bestow him?" is
    // Mistress Ford hiding Falstaff; Ford has not yet come in.
    { workId: "merrywives", ids: [652569], to: "mistressford" },
    // Coriolanus 4.1 (4.3 here): Virgilia's "O the gods!" at his farewell.
    { workId: "coriolanus", ids: [636576], to: "virgilia" },
    // Coriolanus 5.2: Menenius is stopped by Volscian watchmen, not senators.
    { workId: "coriolanus", section: 5, chapter: 2, from: "1senator-cor", to: "1watch-cor" },
    { workId: "coriolanus", section: 5, chapter: 2, from: "2senator-cor", to: "2watch-cor" }
  ];

  // Characters to add, or names and descriptions to correct, by CharID.
  const CHARACTER_FIXES = {
    "lucius-tim": { CharName: "Lucius", Description: "flattering lord", Works: "timonathens", add: true },
    "playerking-ham": { CharName: "Player King", Description: "plays the King in 'The Mousetrap'", Works: "hamlet", add: true },
    "playerqueen-ham": { CharName: "Player Queen", Description: "plays the Queen in 'The Mousetrap'", Works: "hamlet", add: true },
    caesarghost: { CharName: "Ghost of Caesar", Description: "appears to Brutus at Sardis", Works: "juliuscaesar", add: true },
    "1watch-cor": { CharName: "First Watchman", Description: "a Volscian guard", Works: "coriolanus", add: true },
    "2watch-cor": { CharName: "Second Watchman", Description: "a Volscian guard", Works: "coriolanus", add: true },
    // As You Like It
    silvius: { Description: "a shepherd, in love with Phebe" },
    jaques1: { Description: "a melancholy lord attending on the banished Duke" },
    jaques2: { Description: "second son of Sir Rowland de Boys" },
    "duke-ayli": { CharName: "Duke Senior", Description: "living in banishment" },
    // Antony and Cleopatra: Menas is Pompey's pirate captain.
    menas: { Description: "friend to Pompey" },
    domitiusenobarus: { CharName: "Domitius Enobarbus" },
    // Julius Caesar
    tintinius: { CharName: "Titinius" },
    // Macbeth: Seyton serves Macbeth to the end ("Seyton!—I am sick at heart").
    seyton: { Description: "an officer attending on Macbeth" },
    // Romeo and Juliet
    gregory: { Description: "Servant to Capulet" },
    "peter-rj": { Description: "Servant to Juliet's nurse" },
    // Typos
    "antonio-12": { Description: "a sea captain, friend to Sebastian" },
    tullus: { Description: "general of the Volscians" },
    othello: { Description: "A noble Moor in the service of the Venetian state" },
    iago: { Description: "Othello's ancient (ensign)" },
    conrade: { Description: "Follower of Don John" },
    borachio: { Description: "Follower of Don John" },
    edmund: { Description: "bastard son to Gloucester" },
    edgar: { Description: "son of Gloucester" },
    "oldman-kl": { Description: "tenant to Gloucester" }
  };

  SPEAKER_FIXES.forEach(fix => {
    const ids = fix.ids ? new Set(fix.ids.map(String)) : null;
    paragraphs.forEach(p => {
      if (p.WorkID !== fix.workId) return;
      const match = ids
        ? ids.has(String(p.ParagraphID))
        : +p.Section === fix.section && +p.Chapter === fix.chapter && normId(p.CharID) === fix.from;
      if (match) p.CharID = fix.to;
    });
  });

  const byId = new Map(characters.map(c => [normId(c.CharID), c]));
  Object.entries(CHARACTER_FIXES).forEach(([id, fix]) => {
    const { add, ...fields } = fix;
    const existing = byId.get(id);
    if (existing) Object.assign(existing, fields);
    else if (add) characters.push({ CharID: id, ...fields });
  });

  // "Bassiano" for Bassanio runs through The Merchant of Venice descriptions.
  characters.forEach(c => {
    if (c.Description) c.Description = c.Description.replace(/Bassiano/g, "Bassanio");
  });
}
