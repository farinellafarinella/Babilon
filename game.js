"use strict";
const { randomInt, randomBytes } = require("node:crypto");
const INITIAL_WORD_COUNT = 24;
const INITIAL_LETTERS = [..."ABCDEFGHILMNOPQRSTUVZ"];
const difficultyPools = require("./data/difficulties.json");
const firstLetter = (value) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").charAt(0).toUpperCase();
const lobbyCode = require("./public/lobby-code");
function capacityValue(value) {
  if (!Number.isInteger(value) || value < 3 || value > 24)
    throw Error(
      "La capienza deve essere un numero intero da 3 a 24, organizzatore compreso.",
    );
  return value;
}
const normalize = (s) => s.normalize("NFKC").trim().toLocaleLowerCase("it");
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
function text(value, label, max = 32) {
  if (typeof value !== "string") throw Error(`${label} non valido.`);
  const s = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (!s || s.length > max || !/^[\p{L}\p{M}\p{N} '\-]+$/u.test(s))
    throw Error(
      `${label}: usa lettere, numeri, spazi, apostrofi o trattini (massimo ${max} caratteri).`,
    );
  return s;
}
class Game {
  constructor() {
    this.rooms = new Map();
  }
  initialCards(capacity) {
    return [
      ...shuffle(INITIAL_LETTERS).map((letter) => ({
        letter,
        sacred: false,
        italian: null,
      })),
      ...["SÌ", "NO", "QUASI"].map((italian) => ({
        letter: null,
        sacred: true,
        italian,
      })),
    ].map((card, i) => ({
      ...card,
      id: randomBytes(8).toString("hex"),
      confirmed: false,
      slot: i % capacity,
      owner: null,
    }));
  }
  redistribute(r, capacity) {
    const completed = new Set(
      r.dictionary.map((d) => d.cardId).filter(Boolean),
    );
    r.players.forEach((p, index) => {
      p.slot = index;
    });
    const counts = Array(capacity).fill(0);
    for (const card of r.assignments.filter((c) => completed.has(c.id))) {
      const author = r.players.find((p) => p.id === card.owner);
      card.slot = author?.slot ?? null;
      if (author) counts[author.slot]++;
    }
    for (const card of r.assignments.filter((c) => !completed.has(c.id))) {
      const minimum = Math.min(...counts),
        slot = counts.indexOf(minimum);
      card.slot = slot;
      card.owner = r.players.find((p) => p.slot === slot)?.id ?? null;
      counts[slot]++;
    }
  }
  create(nickname, languageName, capacity, requestedCode) {
    nickname = text(nickname, "Nickname", 24);
    languageName = text(languageName, "Nome della lingua", 40);
    capacity = capacityValue(capacity);
    const code = lobbyCode.normalize(requestedCode);
    if (this.rooms.has(code))
      throw Error("Questo codice lobby è già utilizzato. Scegline un altro.");
    const room = {
      code,
      languageName,
      capacity,
      creatorId: null,
      phase: "lobby",
      players: [],
      host: null,
      dictionary: [],
      assignments: this.initialCards(capacity),
      priests: [],
      turn: 0,
      secret: null,
      difficulty: null,
      used: [],
      requests: [],
      winner: null,
      expansion: [],
      history: [],
      celebration: null,
      updated: Date.now(),
      revision: 0,
    };
    this.rooms.set(code, room);
    return this.join(room, nickname);
  }
  join(room, nickname) {
    const name = text(nickname, "Nickname", 24);
    const existing = room.players.find(
      (p) => normalize(p.name) === normalize(name),
    );
    // Recover the reserved seat before checking capacity or the game phase.
    if (existing) {
      if (existing.online || existing.sockets.size > 0)
        throw Error(
          "Questo nickname è già connesso. Chiudi l’altra scheda o attendi la disconnessione prima di rientrare.",
        );
      existing.online = true;
      if (existing.id === room.creatorId) room.host = existing.id;
      this.touch(room);
      return { room, player: existing };
    }
    this.require(this.rooms.get(room.code) === room && !["closed", "finished"].includes(room.phase), "La partita è conclusa o la lobby è stata chiusa.");
    if (room.players.length >= room.capacity)
      throw Error("La lobby è al completo.");
    const p = {
      id: randomBytes(16).toString("hex"),
      token: randomBytes(32).toString("hex"),
      name,
      online: true,
      eligibleFromTurn: ["priest", "guessing", "baptism", "expansion"].includes(room.phase) ? room.turn + 1 : 0,
      sockets: new Set(),
      slot: Array.from({ length: room.capacity }, (_, i) => i).find(
        (i) => !room.players.some((p) => p.slot === i),
      ),
    };
    room.players.push(p);
    for (const card of room.phase === "lobby" ? room.assignments : [])
      if (card.slot === p.slot && card.owner === null) card.owner = p.id;
    if (["lobby", "creation"].includes(room.phase) && this.languageComplete(room) && room.players.length >= 3)
      room.phase = "ready";
    room.host ||= p.id;
    room.creatorId ||= p.id;
    this.touch(room);
    return { room, player: p };
  }
  touch(r) {
    r.updated = Date.now();
    r.revision++;
  }
  room(code) {
    const r = this.rooms.get(lobbyCode.normalize(code));
    if (!r) throw Error("Stanza non trovata o scaduta.");
    return r;
  }
  resume(code, id, token) {
    const r = this.room(code);
    const p = r.players.find((p) => p.id === id && p.token === token);
    if (!p) throw Error("Sessione non valida o partecipante rimosso.");
    return { room: r, player: p };
  }
  online(r, p) {
    p.online = p.sockets.size > 0;
    if (!r.players.some((x) => x.id === r.host && x.online))
      r.host = r.players.find((x) => x.online)?.id || r.host;
    this.touch(r);
  }
  require(condition, message = "Azione non consentita in questa fase.") {
    if (!condition) throw Error(message);
  }
  add(r, italian, translation, p) {
    const word = text(italian, "Parola italiana", 40),
      invented = text(translation, "Traduzione", 32);
    this.require(
      !r.dictionary.some((d) => normalize(d.italian) === normalize(word)),
      "Questa parola italiana è già nel dizionario.",
    );
    this.require(
      !r.dictionary.some(
        (d) => normalize(d.translation) === normalize(invented),
      ),
      "Questa traduzione è già stata usata.",
    );
    r.dictionary.push({
      italian: word,
      translation: invented,
      author: p.name,
      authorId: p.id,
    });
    return r.dictionary.at(-1);
  }
  languageComplete(r) {
    if (
      r.assignments.length !== INITIAL_WORD_COUNT ||
      r.dictionary.length !== INITIAL_WORD_COUNT
    )
      return false;
    try {
      const italian = new Set(),
        translations = new Set();
      for (const word of r.dictionary) {
        const source = normalize(text(word.italian, "Parola italiana", 40));
        const translation = normalize(text(word.translation, "Traduzione", 32));
        const card = r.assignments.find((c) => c.id === word.cardId);
        if (
          !card ||
          !card.confirmed ||
          normalize(card.italian) !== source ||
          (card.sacred
            ? !["SÌ", "NO", "QUASI"].includes(card.italian)
            : firstLetter(word.italian) !== card.letter) ||
          card.owner !== word.authorId ||
          italian.has(source) ||
          translations.has(translation)
        )
          return false;
        italian.add(source);
        translations.add(translation);
      }
      return italian.size === INITIAL_WORD_COUNT;
    } catch {
      return false;
    }
  }
  next(r) {
    r.turn++;
    r.secret = null;
    r.difficulty = null;
    r.requests = [];
    r.winner = null;
    r.expansion = [];
    if (r.turn >= r.priests.length) {
      const cycle = shuffle(r.players).map((p) => p.id);
      if (cycle[0] === r.priests.at(-1)) cycle.push(cycle.shift());
      r.priests.push(...cycle);
    }
    r.phase = "priest";
  }
  act(r, p, event, data = {}) {
    this.require(
      this.rooms.get(r.code) === r && r.phase !== "closed",
      "La lobby è stata chiusa.",
    );
    this.require(r.players.includes(p), "Partecipante non autorizzato.");
    this.require(p.online, "Riconnettiti per continuare.");
    switch (event) {
      case "capacity": {
        this.require(
          p.id === r.host && !["finished", "closed"].includes(r.phase),
          "Soltanto l’organizzatore può cambiare la capienza.",
        );
        const capacity = capacityValue(data.capacity);
        this.require(
          capacity >= r.players.length,
          "La capienza non può essere inferiore al numero dei partecipanti già presenti.",
        );
        if (r.phase === "lobby") this.redistribute(r, capacity);
        r.capacity = capacity;
        break;
      }
      case "finish": {
        this.require(
          p.id === r.host && r.phase === "priest" && r.history.length > 0,
          "Soltanto l’organizzatore può concludere dopo un rito e la sua espansione completa.",
        );
        r.phase = "finished";
        break;
      }
      case "rename": {
        this.require(
          p.id === r.host && r.phase === "lobby",
          "Soltanto l’organizzatore può rinominare la lingua finché gli ingressi sono aperti.",
        );
        r.languageName = text(data.languageName, "Nome della lingua", 40);
        break;
      }
      case "close": {
        this.require(
          p.id === r.creatorId || p.id === r.host,
          "Soltanto il creatore o l’organizzatore può chiudere la lobby.",
        );
        r.phase = "closed";
        this.rooms.delete(r.code);
        break;
      }
      case "create-language": {
        this.require(p.id === r.host && r.phase === "lobby");
        this.require(
          r.players.filter((p) => p.online).length >= 3,
          "Servono almeno tre giocatori connessi per creare la lingua.",
        );
        this.redistribute(r, r.players.length);
        r.phase = this.languageComplete(r) ? "ready" : "creation";
        break;
      }
      case "start": {
        this.require(
          p.id === r.host,
          "Soltanto l’organizzatore può avviare la partita.",
        );
        this.require(
          r.phase === "ready",
          "La partita non è pronta oppure è già stata avviata.",
        );
        this.require(
          r.players.length >= 3,
          "Servono almeno tre partecipanti per avviare.",
        );
        this.require(
          this.languageComplete(r),
          "Conferma correttamente tutti i 24 vocaboli, senza duplicati, prima di avviare.",
        );
        r.priests = shuffle(r.players).map((p) => p.id);
        r.turn = 0;
        r.phase = "priest";
        break;
      }
      case "translate": {
        this.require(r.phase === "lobby" || r.phase === "creation");
        const card = r.assignments.find(
          (c) => c.id === data.cardId && c.owner === p.id,
        );
        this.require(
          card && !card.confirmed,
          "Carta già confermata o non assegnata a te.",
        );
        let italian;
        if (card.sacred) {
          this.require(
            data.italian === undefined ||
              normalize(text(data.italian, "Parola sacra", 40)) ===
                normalize(card.italian),
            "I vocaboli sacri non possono essere sostituiti.",
          );
          italian = card.italian;
        } else {
          italian = text(data.italian, "Parola italiana", 40);
          this.require(
            firstLetter(italian) === card.letter,
            `La parola italiana deve iniziare con ${card.letter}.`,
          );
          this.require(
            !["sì", "no", "quasi"].includes(normalize(italian)),
            "SÌ, NO e QUASI hanno già le loro carte sacre.",
          );
        }
        const word = this.add(r, italian, data.translation, p);
        word.cardId = card.id;
        card.italian = word.italian;
        card.confirmed = true;
        if (this.languageComplete(r) && r.players.length >= 3)
          r.phase = "ready";
        break;
      }
      case "generate": {
        this.require(r.phase === "priest" && r.priests[r.turn] === p.id);
        this.require(
          typeof data.difficulty === "string" &&
            Object.hasOwn(difficultyPools, data.difficulty),
          "Scegli una difficoltà valida: Facile, Normale o Difficile.",
        );
        const excluded = new Set([
          ...r.dictionary.map((d) => normalize(d.italian)),
          ...r.used.map(normalize),
        ]);
        const pool = difficultyPools[data.difficulty].words.filter(
          (w) => !excluded.has(normalize(w)),
        );
        this.require(
          pool.length > 0,
          "Nessuna parola di questo livello disponibile. Scegli un altro livello.",
        );
        r.secret = pool[randomInt(pool.length)];
        r.difficulty = data.difficulty;
        r.used.push(r.secret);
        r.phase = "guessing";
        break;
      }
      case "claim": {
        this.require((p.eligibleFromTurn || 0) <= r.turn, "Parteciperai dal prossimo turno.");
        this.require(r.phase === "guessing" && p.id !== r.priests[r.turn]);
        this.require(
          !r.requests.includes(p.id),
          "La tua richiesta è già in attesa.",
        );
        r.requests.push(p.id);
        break;
      }
      case "judge": {
        this.require(r.phase === "guessing" && p.id === r.priests[r.turn]);
        this.require(
          typeof data.accept === "boolean" &&
            r.requests.includes(data.playerId),
          "Richiesta non più disponibile.",
        );
        r.requests = r.requests.filter((id) => id !== data.playerId);
        if (data.accept) {
          r.winner = data.playerId;
          r.requests = [];
          r.phase = "baptism";
        }
        break;
      }
      case "baptize": {
        this.require(r.phase === "baptism" && p.id === r.winner);
        const word = this.add(r, r.secret, data.translation, p);
        r.celebration = { ...word, id: randomBytes(8).toString("hex") };
        r.history.push({
          priest: r.players.find((p) => p.id === r.priests[r.turn]).name,
          difficulty: r.difficulty,
          ...word,
        });
        r.phase = "expansion";
        r.expansion = [];
        break;
      }
      case "expand": {
        this.require((p.eligibleFromTurn || 0) <= r.turn, "Parteciperai dal prossimo turno.");
        this.require(r.phase === "expansion" && !r.expansion.includes(p.id));
        this.require(typeof data.skip === "boolean", "Scelta non valida.");
        if (!data.skip) this.add(r, data.italian, data.translation, p);
        r.expansion.push(p.id);
        if (r.expansion.length === r.players.filter(p => (p.eligibleFromTurn || 0) <= r.turn).length) this.next(r);
        break;
      }
      case "restart": {
        this.require(r.phase === "finished" && p.id === r.host);
        r.phase = "lobby";
        r.dictionary = [];
        r.assignments = this.initialCards(r.capacity);
        r.players.forEach((player, index) => {
          player.slot = index;
          player.eligibleFromTurn = 0;
        });
        for (const card of r.assignments)
          card.owner =
            r.players.find((player) => player.slot === card.slot)?.id ?? null;
        r.priests = [];
        r.history = [];
        r.secret = null;
        r.difficulty = null;
        r.used = [];
        r.requests = [];
        r.winner = null;
        r.expansion = [];
        r.celebration = null;
        r.turn = 0;
        break;
      }
      case "remove": {
        this.require(
          r.phase === "lobby" && p.id === r.host && data.playerId !== p.id,
        );
        const other = r.players.find((x) => x.id === data.playerId);
        this.require(other, "Partecipante non trovato nella lobby.");
        r.players = r.players.filter((x) => x.id !== other.id);
        this.redistribute(r, r.capacity);
        break;
      }
      default:
        throw Error("Evento sconosciuto.");
    }
    this.touch(r);
  }
  view(r, p) {
    const priestId = ["priest", "guessing", "baptism", "expansion"].includes(
      r.phase,
    )
      ? r.priests[r.turn]
      : null;
    return {
      code: r.code,
      languageName: r.languageName,
      capacity: r.capacity,
      occupiedSeats: r.players.length,
      availableSeats: r.capacity - r.players.length,
      initialTotal: INITIAL_WORD_COUNT,
      difficulty: r.difficulty,
      canClose: p.id === r.creatorId || p.id === r.host,
      revision: r.revision,
      phase: r.phase,
      canStart:
        r.phase === "ready" && p.id === r.host && this.languageComplete(r),
      host: r.host,
      me: p.id,
      players: r.players.map(({ id, name, online }) => ({ id, name, online })),
      dictionary: r.dictionary,
      cards:
        r.phase === "lobby" || r.phase === "creation"
          ? r.assignments.filter((c) => c.owner === p.id)
          : [],
      initialDone: Math.min(r.dictionary.length, INITIAL_WORD_COUNT),
      turn: r.turn,
      priestId,
      secret:
        (r.phase === "guessing" && priestId === p.id) ||
        (r.phase === "baptism" && r.winner === p.id)
          ? r.secret
          : null,
      requests:
        r.phase === "guessing" && priestId === p.id
          ? r.requests.map((id) => ({
              id,
              name: r.players.find((p) => p.id === id).name,
            }))
          : [],
      claimed: r.requests.includes(p.id),
      winner: r.winner,
      canParticipate: (p.eligibleFromTurn || 0) <= r.turn,
      expansionTotal: r.players.filter(p => (p.eligibleFromTurn || 0) <= r.turn).length,
      expansionDone: r.expansion.length,
      expanded: r.expansion.includes(p.id) || (p.eligibleFromTurn || 0) > r.turn,
      history: r.history,
      celebration: r.celebration,
    };
  }
}
module.exports = { Game, normalize, INITIAL_WORD_COUNT, INITIAL_LETTERS };
