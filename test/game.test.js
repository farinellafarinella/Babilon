"use strict";
const { italianFor } = require("./fixtures");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Game, normalize } = require("../game");
function setup(n = 4) {
  const g = new Game(),
    first = g.create("Autore 1", "Zarak", 24, "TEST01"),
    r = first.room;
  for (let i = 1; i < n; i++) g.join(r, `Autore ${i + 1}`);
  return { g, r, p: r.players };
}
function start(g, r) {
  g.act(r, r.players[0], "create-language");
  for (const [i, c] of r.assignments.entries())
    g.act(
      r,
      r.players.find((p) => p.id === c.owner),
      "translate",
      { cardId: c.id, italian: italianFor(c), translation: `Nome ${i}` },
    );
  g.act(r, r.players[0], "start");
}
test("archivi validi, unici e sufficienti", () => {
  for (const [f, min] of [
    ["initial", 200],
    ["targets", 500],
  ]) {
    const words = require(`../data/${f}.json`);
    assert.ok(words.length >= min);
    assert.equal(new Set(words.map(normalize)).size, words.length);
  }
});
test("24 carte distribuite equamente tra 3–24 giocatori, sacerdoti distinti per ciclo e nascosti", () => {
  for (let n = 3; n <= 24; n++) {
    const { g, r, p } = setup(n);
    g.act(r, p[0], "create-language");
    assert.equal(r.assignments.length, 24);
    for (const w of ["SÌ", "NO", "QUASI"])
      assert.equal(r.assignments.filter((c) => c.italian === w).length, 1);
    const counts = p.map(
      (p) => r.assignments.filter((c) => c.owner === p.id).length,
    );
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
    assert.equal(r.priests.length, 0);
    for (const player of p) {
      const view = g.view(r, player);
      assert.equal(view.priestId, null);
      assert.ok(!("priests" in view));
      assert.ok(view.cards.every((c) => c.owner === player.id));
    }
  }
});
test("vincoli accesso, autorizzazioni, XSS, traduzioni duplicate e immutabilità", () => {
  const { g, r, p } = setup();
  assert.throws(() => g.join(r, "Autore 1"));
  assert.throws(() => g.join(r, "<script>"));
  assert.throws(() => g.resume(r.code, p[0].id, "bad"));
  assert.throws(() => g.act(r, p[1], "create-language"));
  g.act(r, p[0], "create-language");
  assert.ok(g.join(r, "Ritardo").player);
  const c = r.assignments[0],
    owner = p.find((x) => x.id === c.owner),
    other = p.find((x) => x.id !== c.owner);
  assert.throws(() =>
    g.act(r, other, "translate", {
      cardId: c.id,
      italian: italianFor(c),
      translation: "Falso",
    }),
  );
  g.act(r, owner, "translate", {
    cardId: c.id,
    italian: italianFor(c),
    translation: "Naku",
  });
  assert.throws(() =>
    g.act(r, owner, "translate", {
      cardId: c.id,
      italian: italianFor(c),
      translation: "Rifatto",
    }),
  );
  const c2 = r.assignments[1];
  assert.throws(() =>
    g.act(
      r,
      p.find((x) => x.id === c2.owner),
      "translate",
      { cardId: c2.id, italian: italianFor(c2), translation: " nAKu " },
    ),
  );
});
test("partita con 24 giocatori, 26 turni e nuova partita senza limite di quattro riti", () => {
  const { g, r, p } = setup(24);
  start(g, r);
  assert.throws(() => g.act(r, p[0], "finish"));
  for (let turn = 0; turn < 26; turn++) {
    assert.equal(r.phase, "priest");
    const priest = p.find((x) => x.id === r.priests[turn]);
    g.act(r, priest, "generate", { difficulty: "normal" });
    assert.throws(() => g.act(r, p[0], "finish"));
    assert.ok(
      !r.dictionary.some((d) => normalize(d.italian) === normalize(r.secret)),
    );
    const guessers = p.filter((x) => x !== priest);
    for (const v of p) {
      const view = g.view(r, v);
      assert.equal(view.secret, v === priest ? r.secret : null);
      assert.ok(!("used" in view));
      assert.ok(!("priests" in view));
    }
    g.act(r, guessers[0], "claim");
    g.act(r, guessers[1], "claim");
    assert.throws(() => g.act(r, guessers[0], "claim"));
    g.act(r, priest, "judge", { playerId: guessers[0].id, accept: false });
    g.act(r, priest, "judge", { playerId: guessers[1].id, accept: true });
    assert.throws(() =>
      g.act(r, priest, "judge", { playerId: guessers[0].id, accept: true }),
    );
    assert.throws(() =>
      g.act(r, guessers[0], "baptize", { translation: "Abuso" }),
    );
    g.act(r, guessers[1], "baptize", { translation: `Battesimo ${turn}` });
    assert.throws(() =>
      g.act(r, p[0], "expand", {
        skip: false,
        italian: r.dictionary[0].italian,
        translation: "Diversa",
      }),
    );
    assert.throws(() =>
      g.act(r, p[0], "expand", {
        skip: false,
        italian: "Diversa",
        translation: r.dictionary[0].translation,
      }),
    );
    g.act(r, p[0], "expand", {
      skip: false,
      italian: `Nuova ${turn}`,
      translation: `Lingua ${turn}`,
    });
    assert.throws(() => g.act(r, p[0], "expand", { skip: true }));
    assert.throws(() => g.act(r, p[0], "finish"));
    for (const player of p.slice(1)) g.act(r, player, "expand", { skip: true });
  }
  assert.equal(r.phase, "priest");
  assert.equal(r.turn, 26);
  assert.equal(new Set(r.priests.slice(0, 24)).size, 24);
  assert.notEqual(r.priests[23], r.priests[24]);
  assert.throws(() => g.act(r, p[1], "finish"));
  g.act(r, p[0], "finish");
  assert.equal(r.phase, "finished");
  assert.equal(r.dictionary.length, 76);
  assert.equal(r.history.length, 26);
  assert.equal(new Set(r.used).size, 26);
  g.act(r, p[0], "restart");
  assert.equal(r.phase, "lobby");
  assert.equal(r.players.length, 24);
  assert.equal(r.dictionary.length, 0);
  assert.equal(r.used.length, 0);
});
test("stanza isolata, trasferimento host e recupero sessione senza perdita di stato", () => {
  const { g, r, p } = setup();
  const second = g.create("Altro", "Kobrano", 24, "ALTRO");
  start(g, r);
  p[0].sockets.clear();
  g.online(r, p[0]);
  assert.equal(r.host, p[1].id);
  const m = g.resume(r.code, p[0].id, p[0].token);
  assert.equal(m.player, p[0]);
  assert.equal(m.room.dictionary.length, 24);
  assert.equal(second.room.phase, "lobby");
  assert.equal(second.room.dictionary.length, 0);
  assert.throws(() => g.resume(second.room.code, p[0].id, p[0].token));
});
test("limiti stanza e avvio minimo", () => {
  const g = new Game(),
    { room: r, player: p } = g.create("Uno", "Nakur", 24, "TEST01");
  assert.equal(r.code, "TEST01");
  assert.throws(() => g.act(r, p, "create-language"));
  for (let i = 1; i < 24; i++) g.join(r, `Persona ${i}`);
  assert.throws(() => g.join(r, "Venticinque"));
});

test("nome della lingua obbligatorio, validato, privato per lobby e immutabile dopo avvio", () => {
  const g = new Game();
  for (const name of [undefined, null, "", "   ", "<script>", "x".repeat(41)])
    assert.throws(() => g.create("Autore", name, 24, "TEST01"));
  assert.equal(g.rooms.size, 0);
  const { room: r, player: creator } = g.create(
    "Autore",
    "  Zàrak  ",
    24,
    "TEST01",
  );
  assert.equal(r.languageName, "Zàrak");
  const guest = g.join(r, "Ospite").player;
  assert.throws(() => g.act(r, guest, "rename", { languageName: "Nakur" }));
  g.act(r, creator, "rename", { languageName: "Eldariano" });
  assert.equal(g.view(r, guest).languageName, "Eldariano");
  for (const name of ["", {}, "<img>", "x".repeat(41)])
    assert.throws(() => g.act(r, creator, "rename", { languageName: name }));
  assert.equal(r.languageName, "Eldariano");
  g.join(r, "Tre");
  g.join(r, "Quattro");
  g.act(r, creator, "create-language");
  assert.throws(() => g.act(r, creator, "rename", { languageName: "Vietato" }));
  const restored = g.resume(r.code, creator.id, creator.token);
  assert.equal(restored.room.languageName, "Eldariano");
});
test("chiusura irreversibile in ogni fase, solo creatore o host, senza toccare altre lobby", () => {
  for (const phase of [
    "lobby",
    "creation",
    "ready",
    "priest",
    "guessing",
    "baptism",
    "expansion",
    "finished",
  ]) {
    const { g, r, p } = setup();
    const other = g.create("Altro", "Kobrano", 24, "ALTRO").room;
    r.phase = phase;
    assert.throws(() => g.act(r, p[2], "close"));
    // Transfer leadership, then reconnect creator.
    p[0].online = false;
    r.host = p[1].id;
    p[0].online = true;
    assert.equal(g.view(r, p[0]).canClose, true);
    assert.equal(g.view(r, p[1]).canClose, true);
    assert.equal(g.view(r, p[2]).canClose, false);
    g.act(r, p[0], "close");
    assert.equal(r.phase, "closed");
    assert.equal(g.rooms.has(r.code), false);
    assert.equal(g.room(other.code), other);
    assert.throws(() => g.resume(r.code, p[0].id, p[0].token));
    assert.throws(() => g.act(r, p[1], "restart"));
    assert.throws(() => g.act(r, p[0], "close"));
  }
});

test("capienza obbligatoria da 3 a 24 e modifica autorizzata senza scendere sotto i posti occupati", () => {
  const g = new Game();
  for (const capacity of [
    undefined,
    null,
    "8",
    2,
    25,
    4.5,
    NaN,
    Infinity,
    {},
    [],
  ])
    assert.throws(() => g.create("Creatore", "Zarak", capacity, "TEST01"));
  assert.equal(g.rooms.size, 0);
  const { room: r, player: host } = g.create("Creatore", "Zarak", 4, "TEST01");
  for (let i = 1; i < 4; i++) g.join(r, `Persona ${i}`);
  assert.throws(() => g.join(r, "Eccesso"), /La lobby è al completo\./);
  assert.throws(() => g.act(r, r.players[1], "capacity", { capacity: 8 }));
  for (const capacity of [2, 25, 4.5, "5"])
    assert.throws(() => g.act(r, host, "capacity", { capacity }));
  g.act(r, host, "capacity", { capacity: 6 });
  g.join(r, "Quinto");
  assert.throws(
    () => g.act(r, host, "capacity", { capacity: 4 }),
    /partecipanti già presenti/,
  );
  g.act(r, host, "capacity", { capacity: 5 });
  assert.equal(g.view(r, host).availableSeats, 0);
  const removed = r.players[1];
  g.act(r, host, "remove", { playerId: removed.id });
  assert.equal(g.view(r, host).availableSeats, 1);
  assert.throws(() => g.resume(r.code, removed.id, removed.token));
  assert.throws(() => g.act(r, removed, "capacity", { capacity: 6 }));
  assert.throws(() => g.act(r, host, "remove", { playerId: host.id }));
  g.act(r, host, "capacity", { capacity: 24 });
  g.act(r, host, "create-language");
  assert.equal(r.assignments.length, 24);
  assert.ok(
    r.players.every(
      (p) => r.assignments.filter((c) => c.owner === p.id).length === 6,
    ),
  );
  assert.doesNotThrow(() => g.act(r, host, "capacity", { capacity: 8 }));
  assert.throws(() => g.act(r, host, "remove", { playerId: r.players[1].id }));
  assert.ok(g.join(r, "Tardivo").player);
});
test("avvio con quattro connessi e posto riservato al disconnesso; distribuzione sui registrati, non sulla capienza", () => {
  const g = new Game(),
    { room: r, player: host } = g.create("Host", "Nakur", 10, "TEST01");
  for (let i = 1; i < 5; i++) g.join(r, `Persona ${i}`);
  const offline = r.players.at(-1);
  offline.online = false;
  g.act(r, host, "create-language");
  const counts = r.players.map(
    (p) => r.assignments.filter((c) => c.owner === p.id).length,
  );
  assert.equal(
    counts.reduce((a, b) => a + b),
    24,
  );
  assert.equal(Math.max(...counts) - Math.min(...counts), 1);
  assert.ok(counts.every((n) => n === 4 || n === 5));
  assert.equal(g.resume(r.code, offline.id, offline.token).player, offline);
});

test("codici manuali validati senza generazione alternativa, invarianti e riutilizzabili dopo chiusura", () => {
  const g = new Game();
  const invalid = [
    undefined,
    null,
    1234,
    "",
    "AB",
    "A".repeat(21),
    " A12",
    "A12 ",
    "AB C",
    "ABC\n",
    "ABC\t",
    "AB-C",
    "AB_C",
    "àbc",
    "<img>",
    {},
    [],
  ];
  for (const code of invalid)
    assert.throws(() => g.create("Autore", "Zarak", 4, code));
  assert.equal(g.rooms.size, 0);
  for (const code of [
    "RAVENNA",
    "BABILON",
    "KOBRA",
    "SERATA01",
    "1234",
    "abc",
    "A".repeat(20),
  ]) {
    const { room: r, player: host } = g.create(
      "Autore",
      "Zarak",
      4,
      code.toLowerCase(),
    );
    assert.equal(r.code, code.toUpperCase());
    assert.equal(g.room(code.toLowerCase()), r);
    const existingId = host.id;
    assert.throws(
      () => g.create("Secondo", "Kobrano", 8, code),
      /^Error: Questo codice lobby è già utilizzato\. Scegline un altro\.$/,
    );
    assert.throws(() => g.act(r, host, "code", { code: "ALTRO" }));
    g.act(r, host, "rename", { languageName: "Nakur" });
    g.act(r, host, "capacity", { capacity: 8 });
    assert.equal(r.code, code.toUpperCase());
    g.act(r, host, "close");
    const replacement = g.create("Autore", "Nuova", 4, code);
    assert.equal(replacement.room.code, code.toUpperCase());
    assert.notEqual(replacement.player.id, existingId);
    assert.throws(() => g.resume(code, host.id, host.token));
    g.act(replacement.room, replacement.player, "close");
  }
  assert.equal(g.rooms.size, 0);
});

test("creazione, attesa e avvio sono fasi separate: nessun sacerdote prima del comando dell’host", () => {
  const { g, r, p } = setup();
  assert.throws(() => g.act(r, p[0], "start"));
  assert.throws(() => g.act(r, p[1], "create-language"));
  g.act(r, p[0], "create-language");
  const assignments = JSON.stringify(r.assignments);
  assert.throws(() => g.act(r, p[0], "create-language"));
  assert.equal(JSON.stringify(r.assignments), assignments);
  assert.equal(r.priests.length, 0);
  for (const [i, card] of r.assignments.slice(0, 23).entries()) {
    g.act(
      r,
      p.find((player) => player.id === card.owner),
      "translate",
      {
        cardId: card.id,
        italian: italianFor(card),
        translation: `Parola ${i}`,
      },
    );
    assert.equal(g.view(r, p[0]).canStart, false);
  }
  assert.throws(() => g.act(r, p[0], "start"));
  assert.equal(r.phase, "creation");
  assert.equal(r.dictionary.length, 23);
  const last = r.assignments[23],
    owner = p.find((player) => player.id === last.owner);
  assert.throws(() =>
    g.act(r, owner, "translate", {
      cardId: last.id,
      italian: italianFor(last),
      translation: r.dictionary[0].translation,
    }),
  );
  assert.equal(r.phase, "creation");
  g.act(r, owner, "translate", {
    cardId: last.id,
    italian: italianFor(last),
    translation: "Ultima",
  });
  assert.equal(r.phase, "ready");
  assert.equal(r.priests.length, 0);
  assert.equal(r.secret, null);
  assert.equal(r.used.length, 0);
  for (const player of p) {
    const view = g.view(r, player);
    assert.equal(view.priestId, null);
    assert.equal(view.dictionary.length, 24);
    assert.equal(view.canStart, player === p[0]);
  }
  assert.throws(() => g.act(r, p[1], "start"));
  assert.throws(() => g.act(r, p[0], "generate", { difficulty: "normal" }));
  assert.equal(g.resume(r.code, p[0].id, p[0].token).room.phase, "ready");
  g.act(r, p[0], "start");
  const selected = [...r.priests],
    revision = r.revision;
  assert.equal(r.phase, "priest");
  assert.equal(r.turn, 0);
  assert.equal(new Set(selected).size, p.length);
  for (let i = 0; i < 3; i++) assert.throws(() => g.act(r, p[0], "start"));
  assert.deepEqual(r.priests, selected);
  assert.equal(r.revision, revision);
  assert.equal(r.history.length, 0);
});
test("avvio rivalida indipendentemente tutti i vocaboli e rifiuta duplicati o dati incompleti", () => {
  const corruptions = [
    (r) => {
      r.dictionary[1].translation = r.dictionary[0].translation.toUpperCase();
    },
    (r) => {
      r.dictionary[1].italian = r.dictionary[0].italian;
    },
    (r) => {
      r.dictionary.pop();
    },
    (r) => {
      r.dictionary[0].translation = "";
    },
    (r) => {
      r.dictionary[0].authorId = "non-autore";
    },
    (r) => {
      r.assignments.pop();
    },
  ];
  for (const corrupt of corruptions) {
    const { g, r, p } = setup();
    g.act(r, p[0], "create-language");
    for (const [i, card] of r.assignments.entries())
      g.act(
        r,
        p.find((player) => player.id === card.owner),
        "translate",
        {
          cardId: card.id,
          italian: italianFor(card),
          translation: `Nome ${i}`,
        },
      );
    assert.equal(r.phase, "ready");
    corrupt(r);
    assert.equal(g.view(r, p[0]).canStart, false);
    assert.throws(() => g.act(r, p[0], "start"));
    assert.equal(r.phase, "ready");
    assert.equal(r.priests.length, 0);
    assert.equal(r.secret, null);
  }
});

test("la fase lingua completata sopravvive alla riconnessione e trasferisce il diritto di avvio al nuovo host", () => {
  const { g, r, p } = setup();
  g.act(r, p[0], "create-language");
  for (const [i, card] of r.assignments.entries())
    g.act(
      r,
      p.find((player) => player.id === card.owner),
      "translate",
      { cardId: card.id, italian: italianFor(card), translation: `Nome ${i}` },
    );
  assert.equal(r.phase, "ready");
  g.online(r, p[0]);
  assert.equal(r.host, p[1].id);
  assert.equal(g.view(r, p[1]).canStart, true);
  p[0].sockets.add("riconnesso");
  g.online(r, p[0]);
  assert.equal(g.resume(r.code, p[0].id, p[0].token).room.phase, "ready");
  assert.equal(g.view(r, p[0]).canStart, false);
  assert.throws(() => g.act(r, p[0], "start"));
  g.act(r, p[1], "start");
  assert.equal(r.phase, "priest");
  assert.equal(r.dictionary.length, 24);
});
