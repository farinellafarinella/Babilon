"use strict";
const { italianFor } = require("./fixtures");
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { io } = require("socket.io-client"),
  { createServer } = require("../server");
const dictionary = require("../public/dictionary");
const until = async (predicate) => {
  const deadline = Date.now() + 4000;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error("Stato non ricevuto");
    await new Promise((r) => setTimeout(r, 10));
  }
};
test("Socket.IO: partita completa via rete, privacy, concorrenza, ripresa, esportazioni", async (t) => {
  const instance = createServer();
  await new Promise((r) => instance.server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${instance.server.address().port}`,
    clients = [];
  t.after(async () => {
    for (const c of clients) c.socket.disconnect();
    await instance.close();
  });
  async function client() {
    const c = {
      socket: io(url, { forceNew: true, reconnection: false }),
      view: null,
      received: [],
    };
    clients.push(c);
    c.socket.on("room-closed", (data) => {
      c.closed = data;
    });
    c.socket.on("state", (s) => {
      c.view = s;
      c.received.push(s);
    });
    await new Promise((resolve, reject) => {
      c.socket.once("connect", resolve);
      c.socket.once("connect_error", reject);
    });
    c.send = (event, data) =>
      new Promise((resolve, reject) =>
        c.socket
          .timeout(4000)
          .emit(event, data, (err, result) =>
            err ? reject(err) : resolve(result),
          ),
      );
    c.act = (event, payload = {}) => c.send("action", { event, payload });
    return c;
  }
  const players = [];
  for (let i = 0; i < 4; i++) {
    const c = await client();
    const result = await c.send("enter", {
      mode: i === 0 ? "create" : "join",
      nickname: `Giocatore ${i}`,
      languageName: "Zarak",
      capacity: 10,
      code: players[0]?.session.code.toLowerCase() || "SERATA01",
    });
    assert.equal(result.ok, true);
    c.session = result.session;
    players.push(c);
  }
  const code = players[0].session.code;
  const isolated = await client();
  await isolated.send("enter", {
    mode: "create",
    nickname: "Altra lobby",
    languageName: "Kobrano",
    capacity: 4,
    code: "ALTRASTANZA",
  });
  await until(() => players[0].view?.players.length === 4);
  await until(() => players.every((c) => c.view?.languageName === "Zarak"));
  assert.equal(
    (await players[1].act("rename", { languageName: "Abuso" })).ok,
    false,
  );
  assert.equal(
    (await players[0].act("rename", { languageName: "Mirtillese" })).ok,
    true,
  );
  await until(() =>
    players.every((c) => c.view?.languageName === "Mirtillese"),
  );
  assert.equal(isolated.view.languageName, "Kobrano");
  assert.equal((await players[1].act("create-language")).ok, false);
  assert.equal((await players[0].act("start")).ok, false);
  assert.equal((await players[0].act("create-language")).ok, true);
  await until(() => players.every((c) => c.view.phase === "creation"));
  assert.equal(
    (await players[0].act("rename", { languageName: "Tardi" })).ok,
    false,
  );
  for (const [index, c] of players.entries())
    for (const [j, card] of c.view.cards.entries()) {
      const result = await c.act("translate", {
        cardId: card.id,
        italian: italianFor(card),
        translation: `Vocabolo ${index} ${j}`,
      });
      assert.equal(result.ok, true);
    }
  await until(() => players.every((c) => c.view.phase === "ready"));
  for (const c of players) {
    assert.equal(c.view.priestId, null);
    assert.equal(c.view.secret, null);
    assert.equal(c.view.canStart, c === players[0]);
  }
  assert.equal((await players[1].act("start")).ok, false);
  const starts = await Promise.all([
    players[0].act("start"),
    players[0].act("start"),
    players[0].act("start"),
  ]);
  assert.equal(starts.filter((result) => result.ok).length, 1);
  await until(() => players.every((c) => c.view.phase === "priest"));
  assert.equal(isolated.view.phase, "lobby");
  // Refresh while the game is active. The old token is the only way back in.
  const old = players[0],
    saved = old.session;
  old.socket.disconnect();
  await until(() =>
    players[1].view.players.some((p) => p.id === saved.id && !p.online),
  );
  const replacement = await client();
  assert.equal(
    (
      await replacement.send("enter", {
        mode: "resume",
        ...saved,
        token: "incorrect",
      })
    ).ok,
    false,
  );
  const resumed = await replacement.send("enter", { mode: "resume", ...saved });
  assert.equal(resumed.ok, true);
  replacement.session = saved;
  players[0] = replacement;
  await until(() => replacement.view?.dictionary.length === 24);
  assert.equal(replacement.view.languageName, "Mirtillese");
  for (let turn = 0; turn < 6; turn++) {
    await until(() =>
      players.every((c) => c.view.phase === "priest" && c.view.turn === turn),
    );
    const priest = players.find((c) => c.session.id === c.view.priestId),
      others = players.filter((c) => c !== priest);
    assert.equal(
      (
        await others[0].act("generate", {
          difficulty: ["easy", "normal", "hard"][turn % 3],
        })
      ).ok,
      false,
    );
    assert.equal(
      (
        await priest.act("generate", {
          difficulty: ["easy", "normal", "hard"][turn % 3],
        })
      ).ok,
      true,
    );
    await until(() => players.every((c) => c.view.phase === "guessing"));
    const secret = priest.view.secret;
    assert.ok(secret);
    for (const other of others) {
      assert.equal(other.view.secret, null);
      assert.ok(!JSON.stringify(other.view).includes(`"${secret}"`));
    }
    for (const c of others.slice(0, 2))
      assert.equal((await c.act("claim")).ok, true);
    await until(() => priest.view.requests.length === 2);
    const confirmations = await Promise.all(
      others
        .slice(0, 2)
        .map((c) =>
          priest.act("judge", { playerId: c.session.id, accept: true }),
        ),
    );
    assert.equal(confirmations.filter((r) => r.ok).length, 1);
    await until(() => players.every((c) => c.view.phase === "baptism"));
    const winner = players.find((c) => c.session.id === c.view.winner);
    assert.equal(winner.view.secret, secret);
    for (const c of players.filter((c) => c !== winner))
      assert.equal(c.view.secret, null);
    assert.equal(
      (await winner.act("baptize", { translation: `Sacra ${turn}` })).ok,
      true,
    );
    await until(() => players.every((c) => c.view.phase === "expansion"));
    assert.equal(
      (
        await players[0].act("expand", {
          skip: false,
          italian: `Aggiunta ${turn}`,
          translation: `Dono ${turn}`,
        })
      ).ok,
      true,
    );
    for (const c of players.slice(1))
      assert.equal((await c.act("expand", { skip: true })).ok, true);
  }
  await until(() =>
    players.every((c) => c.view.phase === "priest" && c.view.turn === 6),
  );
  const finishingHost = players.find((c) => c.session.id === c.view.host);
  assert.equal(
    (await players.find((c) => c !== finishingHost).act("finish")).ok,
    false,
  );
  assert.equal((await finishingHost.act("finish")).ok, true);
  await until(() => players.every((c) => c.view.phase === "finished"));
  assert.equal(players[0].view.dictionary.length, 36);
  assert.equal(players[0].view.history.length, 6);
  assert.equal(
    (
      await fetch(`${url}/export/${code}/csv?order=bad`, {
        headers: { Authorization: `Bearer ${saved.token}` },
      })
    ).status,
    400,
  );
  for (const order of ["italian", "language"]) {
    for (const format of ["csv", "pdf"]) {
      assert.equal(
        (await fetch(`${url}/export/${code}/${format}?order=${order}`)).status,
        401,
      );
      const response = await fetch(
        `${url}/export/${code}/${format}?order=${order}`,
        { headers: { Authorization: `Bearer ${saved.token}` } },
      );
      assert.equal(response.status, 200);
      assert.ok(
        response.headers
          .get("content-disposition")
          .includes(`Mirtillese-${code}-${order}`),
      );
      const buffer = Buffer.from(await response.arrayBuffer());
      if (format === "pdf") {
        assert.equal(buffer.subarray(0, 4).toString(), "%PDF");
        assert.ok(
          buffer.toString().includes("IL GRANDE DIZIONARIO DI MIRTILLESE"),
        );
      } else {
        const lines = buffer
          .toString()
          .replace(/^\uFEFF/, "")
          .split("\r\n");
        assert.equal(lines[0], '"IL GRANDE DIZIONARIO DI MIRTILLESE";"";""');
        assert.equal(lines[1], '"Creato dal gruppo di Sei un Idioma!";"";""');
        const quote = (word) => '"' + word.replaceAll('"', '""') + '"';
        assert.equal(
          lines[2],
          [...dictionary.columns("Mirtillese", order), "Autore"]
            .map(quote)
            .join(";"),
        );
        assert.deepEqual(
          lines.slice(3),
          dictionary
            .select(players[0].view.dictionary, order)
            .map((d) =>
              [...dictionary.cells(d, order), d.author].map(quote).join(";"),
            ),
        );
      }
    }
  }
  const currentHost = players.find((c) => c.session.id === c.view.host);
  assert.equal((await currentHost.act("restart")).ok, true);
  await until(() => players.every((c) => c.view.phase === "lobby"));
  assert.equal(players[0].view.players.length, 4);
  assert.equal(players[0].view.code, "SERATA01");
  const outsider = players.find((c) => !c.view.canClose);
  assert.equal((await outsider.act("close")).ok, false);
  // The original creator retains the right to close after host migration.
  assert.equal((await players[0].act("close")).ok, true);
  await until(() => players.every((c) => c.closed?.code === code));
  assert.equal(instance.game.rooms.has(code), false);
  for (const c of players) assert.equal((await c.act("start")).ok, false);
  assert.equal(isolated.view.phase, "lobby");
  const stranger = await client();
  assert.equal(
    (await stranger.send("enter", { mode: "resume", ...saved })).ok,
    false,
  );
  const newRoom = await players[0].send("enter", {
    mode: "create",
    nickname: "Nuova storia",
    languageName: "Eldariano",
    capacity: 8,
    code: "SERATA01",
  });
  assert.equal(newRoom.ok, true);
  await until(() => players[0].view.languageName === "Eldariano");
  const health = await fetch(`${url}/health`);
  assert.equal(health.status, 200);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes("Sei un Idioma!"));
  assert.ok(
    page.headers.get("content-security-policy").includes("script-src 'self'"),
  );
});
