"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { io } = require("socket.io-client"),
  { createServer } = require("../server");
const until = async (predicate) => {
  const deadline = Date.now() + 4000;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error("Stato non ricevuto");
    await new Promise((r) => setTimeout(r, 10));
  }
};
test("multiplayer: accessi simultanei all’ultimo posto, rientro a lobby piena, espulsione e avvio a capienza parziale", async (t) => {
  const instance = createServer();
  await new Promise((resolve) =>
    instance.server.listen(0, "127.0.0.1", resolve),
  );
  const url = `http://127.0.0.1:${instance.server.address().port}`,
    clients = [];
  t.after(async () => {
    for (const c of clients) c.socket.disconnect();
    await instance.close();
  });
  async function connect() {
    const c = {
      socket: io(url, { forceNew: true, reconnection: false }),
      view: null,
      removed: null,
    };
    clients.push(c);
    c.socket.on("state", (s) => {
      c.view = s;
    });
    c.socket.on("player-removed", (data) => {
      c.removed = data;
    });
    await new Promise((resolve, reject) => {
      c.socket.once("connect", resolve);
      c.socket.once("connect_error", reject);
    });
    c.send = (event, data) =>
      new Promise((resolve, reject) =>
        c.socket
          .timeout(4000)
          .emit(event, data, (error, result) =>
            error ? reject(error) : resolve(result),
          ),
      );
    c.act = (event, payload = {}) => c.send("action", { event, payload });
    return c;
  }
  const host = await connect();
  for (const capacity of [undefined, 2, 25, 4.5, "4"])
    assert.equal(
      (
        await host.send("enter", {
          mode: "create",
          nickname: "Host",
          languageName: "Zarak",
          code: "CAPIENZA",
          capacity,
        })
      ).ok,
      false,
    );
  host.session = (
    await host.send("enter", {
      mode: "create",
      nickname: "Host",
      languageName: "Zarak",
      capacity: 4,
      code: "CAPIENZA",
    })
  ).session;
  const code = host.session.code;
  const initial = [];
  for (let i = 0; i < 2; i++) {
    const c = await connect();
    c.session = (
      await c.send("enter", { mode: "join", code, nickname: `Primo ${i}` })
    ).session;
    initial.push(c);
  }
  const contenders = await Promise.all([connect(), connect()]);
  const results = await Promise.all(
    contenders.map((c, i) =>
      c.send("enter", { mode: "join", code, nickname: `Ultimo ${i}` }),
    ),
  );
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.find((r) => !r.ok).error, "La lobby è al completo.");
  const winnerIndex = results.findIndex((r) => r.ok),
    winner = contenders[winnerIndex],
    loser = contenders[1 - winnerIndex];
  winner.session = results[winnerIndex].session;
  await until(() => host.view?.occupiedSeats === 4);
  assert.equal(host.view.capacity, 4);
  assert.equal(host.view.availableSeats, 0);
  const saved = initial[0].session;
  initial[0].socket.disconnect();
  await until(() =>
    host.view.players.some((p) => p.id === saved.id && !p.online),
  );
  assert.equal(host.view.availableSeats, 0);
  assert.equal(
    (await loser.send("enter", { mode: "join", code, nickname: "Nuovo" }))
      .error,
    "La lobby è al completo.",
  );
  const returned = await connect();
  assert.equal(
    (await returned.send("enter", { mode: "resume", ...saved })).ok,
    true,
  );
  await until(() => returned.view?.availableSeats === 0);
  assert.equal((await returned.act("capacity", { capacity: 8 })).ok, false);
  assert.equal(
    (await returned.act("remove", { playerId: winner.session.id })).ok,
    false,
  );
  const extraTab = await connect();
  assert.equal(
    (await extraTab.send("enter", { mode: "resume", ...winner.session })).ok,
    true,
  );
  assert.equal(
    (await host.act("remove", { playerId: winner.session.id })).ok,
    true,
  );
  await until(
    () =>
      winner.removed?.code === code &&
      extraTab.removed?.code === code &&
      host.view.occupiedSeats === 3,
  );
  assert.equal(host.view.availableSeats, 1);
  assert.equal((await winner.act("claim")).ok, false);
  assert.equal(
    (await winner.send("enter", { mode: "resume", ...winner.session })).ok,
    false,
  );
  const joined = await loser.send("enter", {
    mode: "join",
    code,
    nickname: "Sostituto",
  });
  assert.equal(joined.ok, true);
  assert.equal((await host.act("capacity", { capacity: 6 })).ok, true);
  await until(() => returned.view.capacity === 6);
  assert.equal((await host.act("create-language")).ok, true);
  await until(() => host.view.phase === "creation");
  assert.equal(host.view.initialTotal, 24);
  assert.equal(host.view.cards.length, 6);
  assert.equal(host.view.availableSeats, 2);
  assert.equal(
    (await winner.send("enter", { mode: "join", code, nickname: "Dopo avvio" }))
      .ok,
    false,
  );
  assert.equal((await host.act("capacity", { capacity: 8 })).ok, false);
  assert.equal((await host.act("remove", { playerId: saved.id })).ok, false);
  returned.socket.disconnect();
  const activeResume = await connect();
  assert.equal(
    (await activeResume.send("enter", { mode: "resume", ...saved })).ok,
    true,
  );
  await until(() => activeResume.view?.phase === "creation");
  assert.equal(activeResume.view.cards.length, 6);
  assert.equal(activeResume.view.capacity, 6);
});
