"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const lobbyCode = require("../public/lobby-code");
test("contratto condiviso del codice: estremi, maiuscole, numeri e caratteri proibiti", () => {
  assert.equal(lobbyCode.normalize("aBc"), "ABC");
  assert.equal(lobbyCode.normalize("1234"), "1234");
  assert.equal(
    lobbyCode.normalize("abcdefghij1234567890"),
    "ABCDEFGHIJ1234567890",
  );
  for (const code of [
    "AB",
    "A".repeat(21),
    "AB C",
    "ABC\n",
    "A-B",
    "A_B",
    "ABC!",
    "àbc",
    "ＡＢＣ",
    null,
    1234,
  ])
    assert.throws(() => lobbyCode.normalize(code));
  assert.equal(lobbyCode.uppercase("aß c!"), "Aß C!");
});

test("Socket.IO: due creazioni simultanee dello stesso codice, accesso minuscolo e riuso senza recuperare vecchie sessioni", async (t) => {
  const { createServer } = require("../server"),
    { io } = require("socket.io-client");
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
  const until = async (predicate) => {
    const deadline = Date.now() + 4000;
    while (!predicate()) {
      if (Date.now() > deadline) throw Error("Stato non ricevuto");
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  async function connect() {
    const c = {
      socket: io(url, { forceNew: true, reconnection: false }),
      view: null,
      closed: null,
    };
    clients.push(c);
    c.socket.on("state", (s) => {
      c.view = s;
    });
    c.socket.on("room-closed", (s) => {
      c.closed = s;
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
  const pair = await Promise.all([connect(), connect()]);
  const results = await Promise.all(
    pair.map((c, i) =>
      c.send("enter", {
        mode: "create",
        nickname: `Creatore ${i}`,
        languageName: "Zarak",
        capacity: 8,
        code: i ? "SERATA01" : "serata01",
      }),
    ),
  );
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(
    results.find((r) => !r.ok).error,
    "Questo codice lobby è già utilizzato. Scegline un altro.",
  );
  assert.equal(instance.game.rooms.size, 1);
  const index = results.findIndex((r) => r.ok),
    owner = pair[index],
    other = pair[1 - index],
    original = results[index].session;
  assert.equal(original.code, "SERATA01");
  assert.equal(
    (
      await other.send("enter", {
        mode: "create",
        nickname: "Altro",
        languageName: "Kobrano",
        capacity: 4,
        code: "KOBRA",
      })
    ).ok,
    true,
  );
  const guest = await connect();
  const joined = await guest.send("enter", {
    mode: "join",
    nickname: "Ospite",
    code: "sErAtA01",
  });
  assert.equal(joined.ok, true);
  await until(() => guest.view?.players.length === 2);
  assert.equal(guest.view.code, "SERATA01");
  assert.equal((await owner.act("code", { code: "CAMBIATO" })).ok, false);
  guest.socket.disconnect();
  const resumed = await connect();
  assert.equal(
    (
      await resumed.send("enter", {
        mode: "resume",
        ...joined.session,
        code: "serata01",
      })
    ).ok,
    true,
  );
  assert.equal((await owner.act("close")).ok, true);
  await until(() => resumed.closed?.code === "SERATA01");
  const recreated = await owner.send("enter", {
    mode: "create",
    nickname: "Nuovo",
    languageName: "Nakur",
    capacity: 4,
    code: "SeRaTa01",
  });
  assert.equal(recreated.ok, true);
  assert.equal(recreated.session.code, "SERATA01");
  assert.notEqual(recreated.session.token, original.token);
  const stale = await connect();
  assert.equal(
    (await stale.send("enter", { mode: "resume", ...joined.session })).ok,
    false,
  );
  assert.equal(
    (await stale.send("enter", { mode: "resume", ...original })).ok,
    false,
  );
  await until(() => other.view?.code === "KOBRA");
  assert.equal(other.view.players.length, 1);
  assert.equal(instance.game.rooms.size, 2);
});
