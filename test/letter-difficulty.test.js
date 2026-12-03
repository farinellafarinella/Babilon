"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { Game, INITIAL_LETTERS } = require("../game"),
  { italianFor } = require("./fixtures");
const pools = require("../data/difficulties.json");
function setup() {
  const g = new Game(),
    { room: r } = g.create("Primo", "Mirtillese", 3, "TRE");
  g.join(r, "Secondo");
  g.join(r, "Terzo");
  return { g, r, p: r.players };
}
function complete(g, r) {
  for (const [i, c] of r.assignments.entries())
    if (!c.confirmed)
      g.act(
        r,
        r.players.find((p) => p.id === c.owner),
        "translate",
        {
          cardId: c.id,
          italian: italianFor(c),
          translation: `Traduzione ${i}`,
        },
      );
}
test("tre partecipanti: 21 lettere distinte, tre sacri e otto carte a testa già all’ingresso", () => {
  const { g, r, p } = setup();
  assert.equal(r.assignments.filter((c) => !c.sacred).length, 21);
  assert.deepEqual(
    r.assignments
      .filter((c) => !c.sacred)
      .map((c) => c.letter)
      .sort(),
    [...INITIAL_LETTERS].sort(),
  );
  assert.ok(
    r.assignments
      .filter((c) => !c.sacred)
      .every((c) => c.italian === null && !c.confirmed),
  );
  assert.deepEqual(
    r.assignments
      .filter((c) => c.sacred)
      .map((c) => c.italian)
      .sort(),
    ["NO", "QUASI", "SÌ"],
  );
  for (const player of p) assert.equal(g.view(r, player).cards.length, 8);
  complete(g, r);
  assert.equal(r.phase, "ready");
  assert.equal(r.dictionary.length, 24);
  assert.equal(r.priests.length, 0);
  g.act(r, p[0], "start");
  assert.equal(r.phase, "priest");
  assert.equal(r.priests.length, 3);
});
test("iniziale, proprietà della carta e conferme sono validate sul server, compresi accenti e sacri", () => {
  const { g, r, p } = setup(),
    c = r.assignments.find((c) => c.letter === "O"),
    owner = p.find((p) => p.id === c.owner),
    other = p.find((p) => p !== owner);
  const payload = { cardId: c.id, italian: "oggetto", translation: "Naku" };
  assert.throws(() => g.act(r, other, "translate", payload));
  for (const italian of [
    "",
    null,
    "casa",
    "1oggetto",
    "<script>",
    "x".repeat(41),
  ])
    assert.throws(() => g.act(r, owner, "translate", { ...payload, italian }));
  assert.throws(() =>
    g.act(r, owner, "translate", { ...payload, translation: "" }),
  );
  assert.throws(() =>
    g.act(r, owner, "translate", { ...payload, cardId: "non-esiste" }),
  );
  assert.equal(c.italian, null);
  assert.equal(c.confirmed, false);
  assert.equal(r.dictionary.length, 0);
  g.act(r, owner, "translate", { ...payload, italian: "  Òggetto  " });
  assert.equal(c.italian, "Òggetto");
  assert.equal(c.confirmed, true);
  assert.equal(r.dictionary[0].cardId, c.id);
  assert.throws(() =>
    g.act(r, owner, "translate", { ...payload, italian: "orso" }),
  );
  const d = r.assignments.find((c) => c.letter === "A"),
    author = p.find((p) => p.id === d.owner);
  assert.throws(() =>
    g.act(r, author, "translate", {
      cardId: d.id,
      italian: "acqua",
      translation: " nAKu ",
    }),
  );
  const sacred = r.assignments.find((c) => c.sacred && c.italian === "NO"),
    priest = p.find((p) => p.id === sacred.owner);
  assert.throws(() =>
    g.act(r, priest, "translate", {
      cardId: sacred.id,
      italian: "Nuvola",
      translation: "Bo",
    }),
  );
  const s = r.assignments.find((c) => c.letter === "S");
  assert.throws(() =>
    g.act(
      r,
      p.find((p) => p.id === s.owner),
      "translate",
      { cardId: s.id, italian: "SÌ", translation: "Bo" },
    ),
  );
  g.act(r, priest, "translate", { cardId: sacred.id, translation: "Bo" });
  assert.equal(sacred.italian, "NO");
});
test("archivi di difficoltà separati, sufficienti, senza duplicati e coerenti con l’inventario completo", () => {
  const target = require("../data/targets.json"),
    all = [];
  for (const key of ["easy", "normal", "hard"]) {
    assert.ok(pools[key].words.length >= 200);
    assert.equal(new Set(pools[key].words).size, pools[key].words.length);
    all.push(...pools[key].words);
  }
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([...all].sort(), [...target].sort());
});
test("difficoltà scelta solo dal sacerdote: nove turni a tre giocatori, segreti privati e mai ripetuti", () => {
  const { g, r, p } = setup();
  complete(g, r);
  g.act(r, p[0], "start");
  for (let turn = 0; turn < 9; turn++) {
    const priest = p.find((p) => p.id === r.priests[turn]),
      other = p.find((p) => p !== priest),
      difficulty = ["easy", "normal", "hard"][turn % 3];
    assert.equal(r.difficulty, null);
    assert.throws(() => g.act(r, other, "generate", { difficulty }));
    for (const invalid of [undefined, null, 4, {}, "__proto__", "facile"])
      assert.throws(() =>
        g.act(r, priest, "generate", { difficulty: invalid }),
      );
    assert.equal(r.secret, null);
    g.act(r, priest, "generate", { difficulty, word: "NON USARE QUESTA" });
    assert.ok(pools[difficulty].words.includes(r.secret));
    assert.ok(!r.dictionary.some((d) => d.italian === r.secret));
    for (const player of p) {
      const view = g.view(r, player);
      assert.equal(view.difficulty, difficulty);
      assert.equal(view.secret, player === priest ? r.secret : null);
    }
    const selected = r.secret;
    assert.throws(() => g.act(r, priest, "generate", { difficulty: "easy" }));
    assert.equal(r.secret, selected);
    g.act(r, other, "claim");
    g.act(r, priest, "judge", { playerId: other.id, accept: true });
    g.act(r, other, "baptize", { translation: `Battesimo ${turn}` });
    for (const player of p) g.act(r, player, "expand", { skip: true });
  }
  assert.equal(r.phase, "priest");
  assert.equal(new Set(r.used).size, 9);
  assert.equal(r.history.length, 9);
  assert.deepEqual(
    r.history.map((h) => h.difficulty),
    Array.from({ length: 9 }, (_, i) => ["easy", "normal", "hard"][i % 3]),
  );
  g.act(r, p[0], "finish");
  assert.equal(r.phase, "finished");
});
test("un livello esaurito non passa di nascosto a un altro: il sacerdote può cambiare scelta", () => {
  const { g, r, p } = setup();
  complete(g, r);
  g.act(r, p[0], "start");
  const priest = p.find((p) => p.id === r.priests[0]);
  r.used.push(...pools.easy.words);
  assert.throws(
    () => g.act(r, priest, "generate", { difficulty: "easy" }),
    /altro livello/,
  );
  assert.equal(r.phase, "priest");
  assert.equal(r.secret, null);
  assert.equal(r.difficulty, null);
  g.act(r, priest, "generate", { difficulty: "hard" });
  assert.ok(pools.hard.words.includes(r.secret));
});

test("Socket.IO: partita completa a tre dispositivi, otto carte a testa e tutti e tre i livelli", async (t) => {
  const { createServer } = require("../server"),
    { io } = require("socket.io-client");
  const instance = createServer();
  await new Promise((r) => instance.server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${instance.server.address().port}`,
    clients = [];
  t.after(async () => {
    for (const c of clients) c.socket.disconnect();
    await instance.close();
  });
  const until = async (predicate) => {
    const deadline = Date.now() + 4000;
    while (!predicate()) {
      if (Date.now() > deadline) throw Error("Stato non ricevuto");
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  for (let i = 0; i < 3; i++) {
    const c = {
      socket: io(url, { forceNew: true, reconnection: false }),
      view: null,
    };
    clients.push(c);
    c.socket.on("state", (state) => {
      c.view = state;
    });
    await new Promise((resolve, reject) => {
      c.socket.once("connect", resolve);
      c.socket.once("connect_error", reject);
    });
    c.send = (event, data) =>
      new Promise((resolve, reject) =>
        c.socket
          .timeout(4000)
          .emit(event, data, (e, r) => (e ? reject(e) : resolve(r))),
      );
    c.act = (event, payload = {}) => c.send("action", { event, payload });
    const result = await c.send("enter", {
      mode: i === 0 ? "create" : "join",
      nickname: `Giocatore ${i}`,
      languageName: "Nakur",
      capacity: 3,
      code: "TREONLINE",
    });
    assert.equal(result.ok, true);
    c.session = result.session;
    await until(() => c.view?.cards.length === 8);
    for (const [j, card] of c.view.cards.entries())
      assert.equal(
        (
          await c.act("translate", {
            cardId: card.id,
            italian: italianFor(card),
            translation: `Vocabolo ${i} ${j}`,
          })
        ).ok,
        true,
      );
  }
  await until(() =>
    clients.every(
      (c) => c.view.phase === "ready" && c.view.dictionary.length === 24,
    ),
  );
  assert.equal((await clients[0].act("start")).ok, true);
  for (let turn = 0; turn < 3; turn++) {
    await until(() =>
      clients.every((c) => c.view.phase === "priest" && c.view.turn === turn),
    );
    const priest = clients.find((c) => c.session.id === c.view.priestId),
      winner = clients.find((c) => c !== priest),
      difficulty = ["easy", "normal", "hard"][turn];
    assert.equal((await winner.act("generate", { difficulty })).ok, false);
    assert.equal((await priest.act("generate", { difficulty })).ok, true);
    await until(() => clients.every((c) => c.view.phase === "guessing"));
    const secret = priest.view.secret;
    assert.ok(pools[difficulty].words.includes(secret));
    for (const other of clients.filter((c) => c !== priest)) {
      assert.equal(other.view.secret, null);
      assert.ok(!JSON.stringify(other.view).includes(`"${secret}"`));
    }
    assert.equal((await winner.act("claim")).ok, true);
    assert.equal(
      (await priest.act("judge", { playerId: winner.session.id, accept: true }))
        .ok,
      true,
    );
    assert.equal(
      (await winner.act("baptize", { translation: `Battesimo ${turn}` })).ok,
      true,
    );
    for (const c of clients)
      assert.equal((await c.act("expand", { skip: true })).ok, true);
  }
  await until(() =>
    clients.every((c) => c.view.phase === "priest" && c.view.turn === 3),
  );
  assert.equal((await clients[0].act("finish")).ok, true);
  await until(() => clients.every((c) => c.view.phase === "finished"));
  assert.equal(clients[0].view.dictionary.length, 27);
  assert.deepEqual(
    clients[0].view.history.map((h) => h.difficulty),
    ["easy", "normal", "hard"],
  );
  assert.equal((await fetch(`${url}/data/difficulties.json`)).status, 404);
  const csv = await fetch(`${url}/export/TREONLINE/csv?order=language`, {
    headers: { Authorization: `Bearer ${clients[0].session.token}` },
  });
  assert.equal(csv.status, 200);
  assert.ok((await csv.text()).includes("NAKUR"));
});
