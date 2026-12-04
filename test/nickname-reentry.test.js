"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { io } = require("socket.io-client");
const { createServer } = require("../server");
const { Game } = require("../game");
const { italianFor } = require("./fixtures");

test("rientro nominale conserva identità, incarichi e organizzatore a lobby piena e ingressi chiusi", () => {
  const game = new Game();
  const { room, player } = game.create("Alice", "Zarak", 3, "RIENTRO");
  game.join(room, "Bob");
  game.join(room, "Carla");
  const card = room.assignments.find((c) => c.owner === player.id);
  game.act(room, player, "translate", {
    cardId: card.id,
    italian: italianFor(card),
    translation: "naku",
  });
  const dictionary = JSON.stringify(room.dictionary);
  const cards = JSON.stringify(room.assignments);
  assert.throws(() => game.join(room, "alice"), /già connesso/);
  assert.throws(() => game.join(room, "Nuovo"), /completo/);
  game.act(room, player, "create-language");
  player.online = false;
  room.host = room.players[1].id;
  const recovered = game.join(room, " ALICE ");
  assert.equal(recovered.player, player);
  assert.equal(room.host, player.id);
  assert.equal(room.players.length, 3);
  assert.equal(JSON.stringify(room.dictionary), dictionary);
  // Closing entries can redistribute cards, so compare only after that step.
  assert.equal(room.assignments.length, JSON.parse(cards).length);
  const assignments = JSON.stringify(room.assignments);
  for (const phase of [
    "ready",
    "priest",
    "guessing",
    "baptism",
    "expansion",
    "finished",
  ]) {
    room.phase = phase;
    player.online = false;
    assert.equal(game.join(room, "alice").player.id, player.id);
    assert.equal(JSON.stringify(room.assignments), assignments);
    assert.throws(() => game.join(room, "Sconosciuto"), /ingressi sono chiusi/);
  }
});

test("Socket.IO: nome e codice recuperano il posto offline senza credenziali, una sola richiesta concorrente riesce", async (t) => {
  const instance = createServer();
  await new Promise((resolve) =>
    instance.server.listen(0, "127.0.0.1", resolve),
  );
  const clients = [];
  t.after(async () => {
    clients.forEach((s) => s.disconnect());
    await instance.close();
  });
  async function connect() {
    const socket = io(`http://127.0.0.1:${instance.server.address().port}`, {
      forceNew: true,
      reconnection: false,
    });
    clients.push(socket);
    await new Promise((resolve) => socket.once("connect", resolve));
    return socket;
  }
  const enter = (socket, data) =>
    new Promise((resolve) => socket.emit("enter", data, resolve));
  const original = await connect();
  const created = await enter(original, {
    mode: "create",
    nickname: "Alice",
    code: "RIENTRO",
    languageName: "Zarak",
    capacity: 3,
  });
  assert.equal(created.ok, true);
  original.disconnect();
  const a = await connect(),
    b = await connect();
  const results = await Promise.all(
    [a, b].map((s) =>
      enter(s, { mode: "join", nickname: "alice", code: "rientro" }),
    ),
  );
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.deepEqual(results.find((r) => r.ok).session, created.session);
  assert.match(results.find((r) => !r.ok).error, /già connesso/);
});
