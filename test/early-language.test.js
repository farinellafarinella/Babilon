"use strict";
const { italianFor } = require("./fixtures");
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { Game } = require("../game");
test("24 carte subito, posti riservati e traduzioni immediate senza cambiare le carte ai nuovi ingressi", () => {
  const g = new Game(),
    { room: r, player: host } = g.create("Host", "Zarak", 12, "SUBITO");
  assert.equal(r.assignments.length, 24);
  assert.equal(new Set(r.assignments.map((c) => c.id)).size, 24);
  assert.equal(g.view(r, host).cards.length, 2);
  for (const italian of ["SÌ", "NO", "QUASI"])
    assert.ok(r.assignments.some((c) => c.italian === italian));
  const snapshot = g.view(r, host).cards.map((c) => c.id),
    all = r.assignments.map((c) => c.id);
  const card = g.view(r, host).cards[0];
  g.act(r, host, "translate", {
    cardId: card.id,
    italian: italianFor(card),
    translation: "Naku",
  });
  assert.equal(r.phase, "lobby");
  assert.equal(r.dictionary.length, 1);
  const guest = g.join(r, "Ospite").player;
  assert.equal(g.view(r, guest).cards.length, 2);
  assert.deepEqual(
    g.view(r, host).cards.map((c) => c.id),
    snapshot,
  );
  assert.deepEqual(
    r.assignments.map((c) => c.id),
    all,
  );
  assert.throws(() =>
    g.act(r, guest, "translate", {
      cardId: card.id,
      italian: italianFor(card),
      translation: "Abuso",
    }),
  );
  const own = g.view(r, guest).cards[0];
  assert.throws(() =>
    g.act(r, guest, "translate", {
      cardId: own.id,
      italian: italianFor(own),
      translation: "naku",
    }),
  );
  g.act(r, guest, "translate", {
    cardId: own.id,
    italian: italianFor(own),
    translation: "Mira",
  });
  assert.equal(g.view(r, host).initialDone, 2);
  assert.equal(g.view(r, guest).initialDone, 2);
  assert.equal(
    g.resume(r.code, guest.id, guest.token).room.dictionary.length,
    2,
  );
});
test("chiudere un gruppo parziale conserva conferme e ripartisce soltanto le parole da completare", () => {
  const g = new Game(),
    { room: r, player: host } = g.create("Host", "Nakur", 10, "PARZIALE");
  for (let i = 1; i < 4; i++) g.join(r, `Persona ${i}`);
  const original = r.assignments.map((c) => c.id),
    card = g.view(r, host).cards[0];
  g.act(r, host, "translate", {
    cardId: card.id,
    italian: italianFor(card),
    translation: "Gia fatta",
  });
  const saved = JSON.stringify(r.dictionary);
  g.act(r, host, "create-language");
  assert.equal(r.phase, "creation");
  assert.equal(JSON.stringify(r.dictionary), saved);
  assert.deepEqual(
    r.assignments.map((c) => c.id),
    original,
  );
  for (const p of r.players) assert.equal(g.view(r, p).cards.length, 6);
  for (const [i, c] of r.assignments.entries())
    if (!r.dictionary.some((d) => d.italian === c.italian))
      g.act(
        r,
        r.players.find((p) => p.id === c.owner),
        "translate",
        { cardId: c.id, italian: italianFor(c), translation: `Nome ${i}` },
      );
  assert.equal(r.phase, "ready");
  assert.equal(r.dictionary.length, 24);
  assert.equal(r.priests.length, 0);
  g.act(r, host, "start");
  assert.equal(r.phase, "priest");
});
test("cambio capienza e rimozione mantengono le parole confermate e i relativi autori", () => {
  const g = new Game(),
    { room: r, player: host } = g.create("Host", "Nakur", 8, "CONFERME");
  const removed = g.join(r, "Autore rimosso").player;
  const card = g.view(r, removed).cards[0];
  g.act(r, removed, "translate", {
    cardId: card.id,
    italian: italianFor(card),
    translation: "Immutabile",
  });
  const saved = JSON.stringify(r.dictionary);
  g.act(r, host, "capacity", { capacity: 12 });
  assert.equal(JSON.stringify(r.dictionary), saved);
  g.act(r, host, "remove", { playerId: removed.id });
  assert.equal(JSON.stringify(r.dictionary), saved);
  assert.equal(
    r.assignments.find((c) => c.italian === card.italian).owner,
    removed.id,
  );
  for (let i = 1; i < 4; i++) g.join(r, `Persona ${i}`);
  g.act(r, host, "create-language");
  for (const [i, c] of r.assignments.entries())
    if (!r.dictionary.some((d) => d.italian === c.italian))
      g.act(
        r,
        r.players.find((p) => p.id === c.owner),
        "translate",
        { cardId: c.id, italian: italianFor(c), translation: `Nuova ${i}` },
      );
  assert.equal(r.phase, "ready");
  assert.equal(g.languageComplete(r), true);
  assert.equal(
    r.dictionary.find((d) => d.italian === card.italian).author,
    "Autore rimosso",
  );
});
test("Socket.IO: ogni ingresso può tradurre prima della chiusura del gruppo, poi avvio manuale a 24 conferme", async (t) => {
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
  for (let i = 0; i < 4; i++) {
    const c = {
      socket: io(url, { forceNew: true, reconnection: false }),
      view: null,
    };
    clients.push(c);
    c.socket.on("state", (s) => {
      c.view = s;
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
    const entered = await c.send("enter", {
      mode: i === 0 ? "create" : "join",
      nickname: `Persona ${i}`,
      languageName: "Zarak",
      capacity: 4,
      code: "SUBITORETE",
    });
    assert.equal(entered.ok, true);
    await until(() => c.view?.cards.length === 6);
    const cards = [...c.view.cards];
    for (const [j, card] of cards.entries())
      assert.equal(
        (
          await c.send("action", {
            event: "translate",
            payload: {
              cardId: card.id,
              italian: italianFor(card),
              translation: `Nome ${i} ${j}`,
            },
          })
        ).ok,
        true,
      );
    if (i < 3) {
      await until(() => c.view.initialDone === (i + 1) * 6);
      assert.equal(c.view.phase, "lobby");
    }
  }
  await until(() =>
    clients.every((c) => c.view.phase === "ready" && c.view.initialDone === 24),
  );
  for (const c of clients) assert.equal(c.view.priestId, null);
  assert.equal((await clients[1].send("action", { event: "start" })).ok, false);
  assert.equal((await clients[0].send("action", { event: "start" })).ok, true);
  await until(() => clients.every((c) => c.view.phase === "priest"));
  assert.equal(clients[0].view.turn, 0);
});
