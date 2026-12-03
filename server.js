"use strict";
const express = require("express");
const http = require("node:http");
const path = require("node:path");
const helmet = require("helmet");
const { Server } = require("socket.io");
const PDFDocument = require("pdfkit");
const { Game } = require("./game");
const dictionary = require("./public/dictionary");
function createServer() {
  const app = express(),
    server = http.createServer(app),
    io = new Server(server, {
      maxHttpBufferSize: 8192,
      allowRequest: (req, done) => {
        const origin = req.headers.origin;
        try {
          done(null, !origin || new URL(origin).host === req.headers.host);
        } catch {
          done(null, false);
        }
      },
    }),
    game = new Game();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          connectSrc: ["'self'", "ws:", "wss:"],
          imgSrc: ["'self'", "data:"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.get("/export/:code/:format", (req, res) => {
    try {
      const token = req.headers.authorization?.replace(/^Bearer /, ""),
        r = game.room(req.params.code);
      if (!r.players.some((p) => p.token === token))
        return res.status(401).json({ error: "Sessione richiesta." });
      if (r.phase !== "finished")
        return res
          .status(409)
          .json({ error: "Esportazione disponibile alla fine della partita." });
      const order = req.query.order || "italian";
      if (!dictionary.validOrder(order))
        return res.status(400).json({ error: "Ordinamento non valido." });
      const words = dictionary.select(r.dictionary, order);
      const headings = dictionary.columns(r.languageName, order);
      const title = `IL GRANDE DIZIONARIO DI ${r.languageName.toLocaleUpperCase("it")}`;
      const languageSlug =
        r.languageName
          .normalize("NFD")
          .replace(/\p{M}/gu, "")
          .replace(/[^a-zA-Z0-9-]+/g, "-")
          .replace(/^-|-$/g, "") || "lingua";
      const filename = `Sei-un-Idioma-${languageSlug}-${r.code}-${order}`;
      if (req.params.format === "csv") {
        const cell = (s) =>
          '"' +
          String(s)
            .replace(/^[=+@\-\t\r]/, "'$&")
            .replaceAll('"', '""') +
          '"';
        res
          .attachment(filename + ".csv")
          .type("text/csv; charset=utf-8")
          .send(
            "\uFEFF" +
              [
                [title, "", ""],
                ["Creato dal gruppo di Sei un Idioma!", "", ""],
                [...headings, "Autore"],
                ...words.map((d) => [...dictionary.cells(d, order), d.author]),
              ]
                .map((row) => row.map(cell).join(";"))
                .join("\r\n"),
          );
      } else if (req.params.format === "pdf") {
        res.attachment(filename + ".pdf").type("application/pdf");
        const doc = new PDFDocument({
          size: "A4",
          margin: 48,
          info: {
            Title: title,
            Author: "Il gruppo di Sei un Idioma!",
            Subject: headings.join(" → "),
          },
        });
        doc.pipe(res);
        const font = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
        // Bundle a Unicode font for portable PDF exports when available.
        const fs = require("node:fs");
        const bundled = path.join(__dirname, "data", "Dictionary.ttf");
        if (fs.existsSync(bundled)) doc.font(bundled);
        else if (fs.existsSync(font)) doc.font(font);
        doc.fontSize(30).fillColor("#5379EF").text("Sei un Idioma!");
        doc
          .fontSize(12)
          .fillColor("#0B1224")
          .text(title)
          .text("Creato dal gruppo di Sei un Idioma!")
          .text(`Stanza ${r.code} · ${r.dictionary.length} vocaboli`)
          .moveDown();
        doc
          .fontSize(10)
          .text("Sacerdoti: " + r.history.map((h) => h.priest).join(", "))
          .text(
            "Parole indovinate: " + r.history.map((h) => h.italian).join(", "),
          )
          .moveDown();
        function columnHeadings() {
          const y = doc.y;
          doc.fontSize(11).fillColor("#5379EF");
          const leftHeight = doc.heightOfString(headings[0], { width: 235 });
          const rightHeight = doc.heightOfString(headings[1], { width: 235 });
          doc.text(headings[0], 48, y, { width: 235 });
          doc.text(headings[1], 306, y, { width: 235 });
          doc.y = y + Math.max(leftHeight, rightHeight) + 12;
        }
        columnHeadings();
        for (const d of words) {
          const [left, right] = dictionary.cells(d, order);
          doc.fontSize(11);
          const height = Math.max(
            doc.heightOfString(left, { width: 235 }),
            doc.heightOfString(right, { width: 235 }),
          );
          if (doc.y + height + 36 > doc.page.height - 48) {
            doc.addPage();
            columnHeadings();
          }
          const y = doc.y;
          doc
            .fontSize(11)
            .fillColor("#0B1224")
            .text(left, 48, y, { width: 235 })
            .text(right, 306, y, { width: 235 });
          doc
            .fontSize(9)
            .fillColor("#52627F")
            .text(`Autore: ${d.author}`, 48, y + height + 4, { width: 499 });
          doc.moveDown(0.7);
        }
        doc.end();
      } else res.sendStatus(404);
    } catch {
      res.status(404).json({ error: "Stanza non trovata." });
    }
  });
  app.use(express.static(path.join(__dirname, "public")));
  function broadcast(r) {
    for (const p of r.players)
      for (const sid of p.sockets) io.to(sid).emit("state", game.view(r, p));
  }
  function releasePlayer(room, player, event) {
    for (const sid of player.sockets) {
      const memberSocket = io.sockets.sockets.get(sid);
      if (memberSocket) {
        memberSocket.data.member = null;
        memberSocket.emit(event, {
          code: room.code,
          languageName: room.languageName,
        });
      }
    }
    player.sockets.clear();
    player.online = false;
  }
  function detach(socket) {
    const m = socket.data.member;
    if (!m) return;
    m.player.sockets.delete(socket.id);
    game.online(m.room, m.player);
    socket.data.member = null;
    broadcast(m.room);
  }
  io.on("connection", (socket) => {
    let count = 0,
      last = Date.now();
    function limit() {
      if (Date.now() - last > 10000) {
        count = 0;
        last = Date.now();
      }
      if (++count > 80)
        throw Error("Troppe richieste: attendi qualche secondo.");
    }
    socket.on("enter", (data, ack) => {
      try {
        limit();
        if (socket.data.member) throw Error("Sei già in una stanza.");
        if (!data || typeof data !== "object")
          throw Error("Richiesta non valida.");
        let m;
        if (data.mode === "create")
          m = game.create(
            data.nickname,
            data.languageName,
            data.capacity,
            data.code,
          );
        else if (data.mode === "join")
          m = game.join(game.room(data.code), data.nickname);
        else if (data.mode === "resume")
          m = game.resume(data.code, data.id, data.token);
        else throw Error("Accesso non valido.");
        socket.data.member = m;
        m.player.sockets.add(socket.id);
        game.online(m.room, m.player);
        if (typeof ack === "function")
          ack({
            ok: true,
            session: {
              code: m.room.code,
              id: m.player.id,
              token: m.player.token,
            },
          });
        broadcast(m.room);
      } catch (e) {
        if (typeof ack === "function") ack({ ok: false, error: e.message });
      }
    });
    socket.on("action", (data, ack) => {
      try {
        limit();
        const m = socket.data.member;
        if (!m) throw Error("Entra in una stanza.");
        if (!data || typeof data !== "object" || typeof data.event !== "string")
          throw Error("Richiesta non valida.");
        const removedPlayer =
          data.event === "remove"
            ? m.room.players.find((p) => p.id === data.payload?.playerId)
            : null;
        game.act(m.room, m.player, data.event, data.payload || {});
        if (removedPlayer)
          releasePlayer(m.room, removedPlayer, "player-removed");
        if (typeof ack === "function") ack({ ok: true });
        if (m.room.phase === "closed") {
          for (const p of m.room.players)
            releasePlayer(m.room, p, "room-closed");
        } else broadcast(m.room);
      } catch (e) {
        if (typeof ack === "function") ack({ ok: false, error: e.message });
      }
    });
    socket.on("leave", (ack) => {
      detach(socket);
      if (typeof ack === "function") ack({ ok: true });
    });
    socket.on("disconnect", () => detach(socket));
  });
  const cleanup = setInterval(() => {
    for (const [code, r] of game.rooms)
      if (
        !r.players.some((p) => p.online) &&
        Date.now() - r.updated > 24 * 60 * 60 * 1000
      )
        game.rooms.delete(code);
  }, 60000);
  cleanup.unref();
  return {
    app,
    server,
    io,
    game,
    close: () =>
      new Promise((resolve) => {
        clearInterval(cleanup);
        io.close(() => server.close(() => resolve()));
      }),
  };
}
if (require.main === module) {
  const { server } = createServer();
  server.listen(process.env.PORT || 3000, "0.0.0.0", () =>
    console.log(
      `Sei un Idioma! pronto su http://localhost:${server.address().port}`,
    ),
  );
}
module.exports = { createServer };
