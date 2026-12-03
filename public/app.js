"use strict";
const $ = (s) => document.querySelector(s),
  app = $("#app");
const socket = io({
  reconnection: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
});
let state = null,
  session = null,
  toastTimer,
  revealTimer,
  pending = false;
try {
  session = JSON.parse(localStorage.getItem("babilon-session"));
} catch {}
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const dict = BabilonDictionary;
const lobbyCode = BabilonLobbyCode;
let dictionaryOrder = "italian";
try {
  const savedOrder = localStorage.getItem("babilon-dictionary-order");
  if (dict.validOrder(savedOrder)) dictionaryOrder = savedOrder;
} catch {}
const byId = (id) => state?.players.find((p) => p.id === id);
const notify = (msg) => {
  $("#toast").textContent = msg;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 5500);
};
function remember(value) {
  session = value;
  try {
    if (value) localStorage.setItem("babilon-session", JSON.stringify(value));
    else localStorage.removeItem("babilon-session");
  } catch {
    notify(
      "La memoria del browser non è disponibile. Mantieni aperta questa scheda per conservare la sessione.",
    );
  }
}
function emit(event, data) {
  return new Promise((resolve, reject) => {
    if (!socket.connected)
      return reject(Error("Connessione assente. Attendi il rientro online."));
    socket.timeout(8000).emit(event, data, (err, result) => {
      if (err)
        return reject(
          Error("Il server non risponde. La riconnessione è automatica."),
        );
      if (!result?.ok)
        return reject(Error(result?.error || "Operazione non riuscita."));
      resolve(result);
    });
  });
}
async function action(event, payload = {}) {
  if (pending) return;
  pending = true;
  try {
    await emit("action", { event, payload });
  } catch (e) {
    notify(e.message);
  } finally {
    pending = false;
  }
}
function showReveal(eyebrow, title, description) {
  const el = $("#reveal");
  el.innerHTML = `<span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2><p>${esc(description)}</p>`;
  el.hidden = false;
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => {
    el.hidden = true;
  }, 2800);
}
const INITIAL_WORD_COUNT = 24;
let removalTarget = null;
function distributionPreview(capacity) {
  const base = Math.floor(INITIAL_WORD_COUNT / capacity),
    extra = INITIAL_WORD_COUNT % capacity;
  if (!extra)
    return `A lobby piena: ${base} ${base === 1 ? "vocabolo" : "vocaboli"} a testa (${capacity} partecipanti).`;
  const group = (n, count) =>
    `${n} ${n === 1 ? "giocatore riceverà" : "giocatori riceveranno"} ${count} ${count === 1 ? "vocabolo" : "vocaboli"}`;
  return `A lobby piena: ${group(extra, base + 1)}; ${group(capacity - extra, base)}.`;
}
function capacityControl(id, value, minimum = 4) {
  return `<label for="${id}">Numero massimo di giocatori · organizzatore compreso</label><div class="capacity-stepper"><button type="button" class="secondary" data-capacity="${id}" data-step="-1" aria-label="Riduci capienza">−</button><input id="${id}" name="capacity" type="number" min="${minimum}" max="24" step="1" value="${value}" required inputmode="numeric" aria-describedby="${id}-preview"><button type="button" class="secondary" data-capacity="${id}" data-step="1" aria-label="Aumenta capienza">+</button></div><p class="muted capacity-preview" id="${id}-preview" role="status">${distributionPreview(value)}</p>`;
}
function bindCapacity(id) {
  const input = document.getElementById(id);
  if (!input) return;
  const minimum = Number(input.min);
  const refresh = () => {
    const value = input.valueAsNumber;
    document.getElementById(`${id}-preview`).textContent =
      Number.isInteger(value) && value >= minimum && value <= 24
        ? distributionPreview(value)
        : `Scegli un numero intero da ${minimum} a 24.`;
    document.querySelectorAll(`[data-capacity="${id}"]`).forEach((button) => {
      button.disabled =
        Number.isFinite(value) &&
        (Number(button.dataset.step) < 0 ? value <= minimum : value >= 24);
    });
  };
  input.oninput = refresh;
  document.querySelectorAll(`[data-capacity="${id}"]`).forEach(
    (button) =>
      (button.onclick = () => {
        const value = input.valueAsNumber;
        input.value = Math.max(
          minimum,
          Math.min(
            24,
            (Number.isFinite(value) ? Math.trunc(value) : minimum) +
              Number(button.dataset.step),
          ),
        );
        refresh();
      }),
  );
  refresh();
}
const temple = `<div class="temple-art" aria-hidden="true"><svg viewBox="0 0 470 280" fill="none"><defs><linearGradient id="stone" x2="0" y2="1"><stop stop-color="#6c5133"/><stop offset="1" stop-color="#231b12"/></linearGradient><linearGradient id="face"><stop stop-color="#39291b"/><stop offset=".5" stop-color="#88613a"/><stop offset="1" stop-color="#402e1e"/></linearGradient></defs><circle cx="235" cy="113" r="100" stroke="#9f763c" opacity=".18"/><circle cx="235" cy="113" r="113" stroke="#9f763c" opacity=".1"/><path d="M38 252H432M75 261H395" stroke="#8e6636" opacity=".5"/><g stroke="#a07745" stroke-width=".8"><path d="M80 247V214H390V247Z" fill="url(#stone)"/><path d="M110 214V179H360V214Z" fill="url(#stone)"/><path d="M139 179V146H331V179Z" fill="url(#stone)"/><path d="M167 146V112H303V146Z" fill="url(#stone)"/><path d="M195 112V80H275V112Z" fill="url(#stone)"/><path d="M214 80V52H256V80Z" fill="url(#face)"/><path d="M209 52H261M211 48H259"/><path d="M213 247L225 80H245L257 247Z" fill="url(#face)"/><path d="M214 232H256M216 218H254M217 205H253M218 192H252M219 179H251M220 166H250M221 153H249M222 140H248M223 127H247M224 114H246M225 101H245"/><g opacity=".45"><path d="M95 223H207M264 223H377M95 236H206M265 236H377M121 190H210M260 190H348M121 202H209M261 202H348M151 157H213M257 157H319M151 168H212M258 168H319M178 123H216M254 123H292M178 135H215M255 135H292M204 91H220M250 91H266"/><path d="M108 215V223M127 223V236M150 215V223M172 223V236M192 215V223M278 215V223M300 223V236M320 215V223M342 223V236M363 215V223M137 179V190M160 190V202M183 179V190M285 179V190M306 190V202M330 179V190M168 146V157M191 157V168M279 157V168M302 146V157"/></g><path d="M227 78V62H243V78" fill="#16100b"/></g><path d="M40 248L65 244L80 247M390 247L407 242L429 247" stroke="#775533"/><g fill="#a57b43" opacity=".5"><circle cx="104" cy="92" r="1"/><circle cx="345" cy="64" r="1"/><circle cx="379" cy="145" r="1.5"/><circle cx="161" cy="47" r="1"/><circle cx="310" cy="100" r="1"/></g></svg></div>`;
function home() {
  document.querySelectorAll("[data-rule-language]").forEach((el) => {
    el.textContent = "scelta dal popolo";
  });
  app.innerHTML = `<section class="home"><div class="hero"><div class="eyebrow">IL PARTY GAME COOPERATIVO</div><h1>BABILON</h1><p class="subtitle">Una lingua da inventare.<br>Un popolo da comprendere.</p>${temple}<div class="hero-meta"><span>4–24 giocatori</span><span>Nessun limite di tempo</span></div><div class="bottom-rune" aria-hidden="true">𒀭 𒂗 𒆠 𒈗</div></div><section class="entry-panel"><span class="eyebrow">LA VOSTRA STORIA INIZIA QUI</span><h2>Raduna il tuo popolo.</h2><p class="muted">Date un nome alle cose.<br>Costruite insieme una lingua che prima non c’era.</p><form id="entry"><label for="nickname">Come ti chiamerai a Babilon?</label><input id="nickname" name="nickname" required maxlength="24" autocomplete="nickname" placeholder="Il tuo nickname"><label for="language-name">Come si chiamerà la vostra lingua?</label><input id="language-name" name="languageName" required maxlength="40" placeholder="Ad esempio: Zarak" autocomplete="off"><label for="create-code">Codice personalizzato della lobby</label><input id="create-code" name="lobbyCode" required minlength="3" maxlength="20" pattern="[A-Za-z0-9]{3,20}" placeholder="Ad esempio: SERATA01" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-describedby="create-code-help"><p class="small-note code-help" id="create-code-help">Da 3 a 20 lettere o numeri, senza spazi. Il codice resta fisso fino alla chiusura della lobby.</p>${capacityControl("capacity", 12)}<button class="primary" type="submit">Crea una nuova lobby</button><div class="or">HAI GIÀ UN CODICE?</div><label for="code" class="sr-label">Codice della lobby</label><div class="join-row"><input id="code" name="code" minlength="3" maxlength="20" pattern="[A-Za-z0-9]{3,20}" placeholder="CODICE" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(new URLSearchParams(location.search).get("room") || "")}"><button class="secondary" id="join" type="button">Entra nella lobby</button></div></form><p class="small-note">Nessun account. Solo voi, la voce e l’immaginazione.<br>Giocate vicini o con una chiamata vocale.</p></section></section>`;
  for (const id of ["create-code", "code"]) {
    const input = document.getElementById(id);
    input.value = lobbyCode.uppercase(input.value);
    input.oninput = () => {
      const cursor = input.selectionStart;
      input.value = lobbyCode.uppercase(input.value);
      if (cursor !== null) input.setSelectionRange(cursor, cursor);
    };
  }
  bindCapacity("capacity");
  $("#entry").onsubmit = (e) => {
    e.preventDefault();
    enter("create");
  };
  $("#join").onclick = () => enter("join");
}
async function enter(mode) {
  if (pending) return;
  const nickname = $("#nickname").value.trim(),
    inputCode = mode === "create" ? $("#create-code") : $("#code");
  if (!nickname) {
    $("#nickname").reportValidity();
    return;
  }
  let code;
  try {
    code = lobbyCode.normalize(inputCode.value);
  } catch (error) {
    notify(error.message);
    inputCode.focus();
    return;
  }
  const languageName = $("#language-name").value.trim();
  if (mode === "create" && !languageName) {
    $("#language-name").reportValidity();
    return;
  }
  const capacity = $("#capacity").valueAsNumber;
  if (mode === "create" && !$("#capacity").reportValidity()) return;
  pending = true;
  try {
    const result = await emit("enter", {
      mode,
      nickname,
      code,
      languageName,
      capacity,
    });
    remember(result.session);
    history.replaceState(
      null,
      "",
      `?room=${encodeURIComponent(result.session.code)}`,
    );
  } catch (e) {
    notify(e.message);
  } finally {
    pending = false;
  }
}
function modeButtons() {
  const name = esc(state.languageName);
  return `<div class="dictionary-modes" role="group" aria-label="Ordine del dizionario"><button type="button" class="secondary dictionary-mode" data-order="italian">Italiano → ${name}</button><button type="button" class="secondary dictionary-mode" data-order="language">${name} → Italiano</button></div>`;
}
function dictRows(words) {
  return (
    words
      .map((d) => {
        const [left, right] = dict.cells(d, dictionaryOrder);
        return `<div class="dict-row"><span>${esc(left)}</span><strong>${esc(right)}</strong><small>Inciso da ${esc(d.author)}</small></div>`;
      })
      .join("") ||
    '<p class="empty">Nessun vocabolo trovato. La lingua aspetta la vostra voce.</p>'
  );
}
function updateDictionary(resetScroll = false) {
  if (!state) return;
  const name = state.languageName,
    words = dict.select(state.dictionary, dictionaryOrder, $("#search").value);
  $("#dictionary-title").textContent = `Il dizionario di ${name}`;
  $("#dictionary-total").textContent =
    `${state.dictionary.length} vocaboli nella vostra lingua`;
  $("#search-label").textContent = `Cerca in italiano o in ${name}`;
  $("#dictionary-count").textContent =
    `${words.length} vocaboli trovati su ${state.dictionary.length}`;
  const headings = dict.columns(name, dictionaryOrder);
  $("#dict-left").textContent = headings[0];
  $("#dict-right").textContent = headings[1];
  const list = $("#dictionary-list"),
    scrollTop = list.scrollTop;
  list.innerHTML = dictRows(words);
  list.scrollTop = resetScroll ? 0 : scrollTop;
  $("#dictionary-export").hidden = state.phase !== "finished";
  document.querySelectorAll(".dictionary-mode").forEach((button) => {
    const order = button.dataset.order;
    button.textContent =
      order === "italian" ? `Italiano → ${name}` : `${name} → Italiano`;
    button.setAttribute("aria-pressed", String(order === dictionaryOrder));
    button.onclick = () => {
      dictionaryOrder = order;
      try {
        localStorage.setItem("babilon-dictionary-order", order);
      } catch {
        notify("La preferenza resterà attiva fino alla chiusura della pagina.");
      }
      updateDictionary(true);
    };
  });
  if ($("#final-dictionary"))
    $("#final-dictionary").innerHTML =
      `<div class="dict-head"><span>${esc(headings[0])}</span><span>${esc(headings[1])}</span></div>${dictRows(dict.select(state.dictionary, dictionaryOrder))}`;
  document.querySelectorAll("[data-rule-language]").forEach((el) => {
    el.textContent = name;
  });
}
function progress(done, total, label) {
  return `<p class="muted">${esc(label)} · <strong>${done} / ${total}</strong></p><div class="progress" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${total}"><div style="width:${(100 * done) / total}%"></div></div>`;
}
function render() {
  if (!state) return home();
  const s = state,
    language = esc(s.languageName),
    isHost = s.host === s.me,
    priest = byId(s.priestId),
    mePriest = s.priestId === s.me;
  const drafts = {};
  app.querySelectorAll("input").forEach((el) => {
    if (el.id) drafts[el.id] = el.value;
  });
  const focus = document.activeElement?.id,
    selection = document.activeElement?.selectionStart;
  let content = "",
    title = "",
    tag = "";
  if (s.phase === "lobby") {
    title = "Il popolo si raduna.";
    tag = "PRIMA DELLA NASCITA";
    content = `<div class="two-col"><section class="panel"><span class="eyebrow">IL VOSTRO CODICE SACRO</span><div class="room-code">${s.code}</div><p class="muted">Invita il tuo popolo. Ognuno gioca dal proprio dispositivo, anche da una rete diversa.</p><div class="inline-actions"><button class="secondary" id="copy">Copia codice</button><button class="secondary" id="share">Invita amici</button></div><hr><h3>La vostra lingua: <span class="language-name">${language}</span></h3>${isHost ? `<form id="rename-language"><label for="language-rename">Nome della lingua · modificabile in lobby</label><input id="language-rename" name="languageName" value="${language}" required maxlength="40" autocomplete="off"><button class="secondary">Salva nome</button></form>` : '<p class="muted">L’organizzatore può cambiare il nome prima di creare la lingua.</p>'}${isHost ? `<form id="change-capacity">${capacityControl("lobby-capacity", s.capacity, Math.max(4, s.players.length))}<button class="secondary">Salva capienza</button></form>` : ""}<h3>Una lingua. Infiniti riti.</h3><p class="muted">Inventate ${s.initialTotal} vocaboli. Poi i sacerdoti si alterneranno, un turno a persona per ciclo, per scoprire nuove parole.</p>${isHost ? `<button class="primary" data-action="create-language" ${s.players.filter((p) => p.online).length < 4 ? "disabled" : ""}>Crea lingua</button>` : '<p class="muted">L’organizzatore darà inizio alla creazione della lingua.</p>'}<p class="small-note">Servono almeno 4 giocatori connessi.<br>Tenete aperta una chiamata se giocate a distanza.</p></section><section class="panel"><span class="eyebrow">INTORNO ALLA TORRE</span><h2>I partecipanti</h2><div class="capacity-summary" role="status"><p>GIOCATORI: <strong>${s.occupiedSeats}/${s.capacity}</strong></p><p>POSTI DISPONIBILI: <strong>${s.availableSeats}</strong></p></div><ul class="players">${s.players.map((p) => `<li class="${p.online ? "" : "off"}"><span class="avatar">${esc(p.name.slice(0, 1).toUpperCase())}</span><span>${esc(p.name)}${p.id === s.me ? " · tu" : ""}</span><small>${!p.online ? "Disconnesso" : p.id === s.host ? "Organizzatore" : "Presente"}</small>${isHost && p.id !== s.me ? `<button class="text-button remove" data-player="${p.id}">Rimuovi</button>` : ""}</li>`).join("")}</ul></section></div>`;
  }
  if (s.phase === "creation") {
    title = "Date voce al mondo.";
    tag = "LA NASCITA DELLA LINGUA";
    content = `<p class="muted">Inventa una pronuncia per ogni carta che ti è stata affidata. Ogni parola confermata sarà eterna.</p>${progress(s.initialDone, s.initialTotal, "Vocaboli incisi dal popolo")}${isHost ? '<button class="primary start-game" data-action="start" disabled>Avvia partita</button><p class="muted">Disponibile soltanto quando tutti e 24 i vocaboli sono confermati.</p>' : ""}<div class="cards">${s.cards
      .map((c, i) => {
        const done = s.dictionary.find((d) => d.italian === c.italian);
        return `<section class="word-card ${done ? "done" : ""}">${["SÌ", "NO", "QUASI"].includes(c.italian) ? '<div class="sacred">VOCABOLO SACRO</div>' : ""}<h3>${esc(c.italian)}</h3>${done ? `<p class="translation">${esc(done.translation)}</p><p class="muted">Inciso per l’eternità.</p>` : `<form class="translate-form" data-word="${esc(c.italian)}"><label for="translation-${i}">Come si dirà in ${language}?</label><input id="translation-${i}" name="translation" maxlength="32" required placeholder="La tua nuova parola" autocomplete="off"><button class="primary">Conferma vocabolo</button></form>`}</section>`;
      })
      .join(
        "",
      )}</div>${!s.cards.length || s.cards.every((c) => s.dictionary.some((d) => d.italian === c.italian)) ? '<div class="banner">Il tuo contributo è completo. Puoi consultare il dizionario mentre il popolo termina le incisioni.</div>' : ""}`;
  }
  if (s.phase === "ready") {
    title = "La lingua è completa.";
    tag = "IL POPOLO È PRONTO";
    content = `${progress(s.initialDone, s.initialTotal, "Vocaboli incisi dal popolo")}<section class="panel stage"><div class="symbol" aria-hidden="true">𒀭</div><span class="eyebrow">UNA NUOVA VOCE DEL MONDO</span><h2>${language}</h2><p class="muted ready-message" role="status">${isHost ? "La vostra lingua è completa. Il popolo è pronto per iniziare." : "La lingua è stata creata. In attesa che l'organizzatore dia inizio alla partita."}</p><button class="secondary" id="ready-dictionary">Consulta il dizionario completo</button>${isHost ? `<button class="primary start-game" data-action="start" ${s.canStart ? "" : "disabled"}>Avvia partita</button>` : ""}</section>`;
  }
  if (["priest", "guessing", "baptism", "expansion"].includes(s.phase)) {
    tag = `IL RITO ${s.turn + 1}`;
    title =
      s.phase === "expansion"
        ? "La lingua cresce."
        : s.phase === "baptism"
          ? "Il rito del battesimo."
          : "La voce del sacerdote.";
    if (s.phase === "priest")
      content = `<section class="panel stage"><div class="symbol" aria-hidden="true">𒀭</div><span class="eyebrow">IL SACERDOTE È STATO SCELTO</span><h2>${esc(priest?.name)}</h2><p class="muted">Il popolo ascolta. Una nuova parola sta per nascere.</p>${mePriest ? '<button class="primary" data-action="generate">Genera parola</button>' : '<p class="muted">In attesa che il sacerdote generi la parola segreta.</p>'}${isHost && s.history.length ? '<button class="secondary" id="finish-game">Termina partita</button><p class="muted">Il popolo può continuare oppure conservare la propria eredità.</p>' : ""}</section>`;
    if (s.phase === "guessing")
      content = `<section class="panel stage"><span class="eyebrow">${mePriest ? "LA TUA PAROLA SEGRETA" : `IL SACERDOTE · ${esc(priest?.name)}`}</span>${mePriest ? `<div class="secret">${esc(s.secret)}</div><p class="secret-tag">VISIBILE SOLTANTO A TE</p><p class="muted">Falla indovinare a voce usando soltanto il dizionario di ${language}.<br>Non c’è fretta: il tempo vi appartiene.</p><div class="requests">${s.requests.length ? s.requests.map((p) => `<div class="request"><p>${esc(p.name)} dice di aver indovinato.</p><div class="request-actions"><button class="secondary judge" data-player="${p.id}" data-accept="false">Rifiuta</button><button class="primary judge" data-player="${p.id}" data-accept="true">Conferma</button></div></div>`).join("") : '<p class="muted">Le richieste di conferma appariranno qui.</p>'}</div>` : `<div class="symbol" aria-hidden="true">𒂗</div><h2>Ascolta. Immagina. Comprendi.</h2><p class="muted">Parlate in ${language}. Soltanto i tentativi di indovinare<br>possono essere pronunciati in italiano.</p><button class="primary" data-action="claim" ${s.claimed ? "disabled" : ""}>${s.claimed ? "In attesa della conferma" : "Ho indovinato io"}</button>`}</section>`;
    if (s.phase === "baptism")
      content = `<section class="panel stage"><span class="eyebrow">UN NUOVO SIGNIFICATO</span><h2>${s.winner === s.me ? "Il nome spetta a te." : `${esc(byId(s.winner)?.name)} darà un nome alla parola.`}</h2>${s.winner === s.me ? `<p class="muted">Hai ottenuto il diritto di battezzare un nuovo vocabolo.</p><div class="secret">${esc(s.secret)}</div><form id="baptize" class="narrow"><label for="baptism-word">Il suo nome in ${language}</label><input id="baptism-word" name="translation" required maxlength="32" autocomplete="off" placeholder="Un nome che resterà"><button class="primary">Celebra il battesimo</button></form>` : '<p class="muted">Il popolo attende l’incisione del nuovo vocabolo.</p>'}</section>`;
    if (s.phase === "expansion")
      content = `${progress(s.expansionDone, s.players.length, "Contributi completati")}<section class="panel stage"><span class="eyebrow">OGNI VOCE LASCIA UN SEGNO</span><h2>Un dono alla lingua ${language}.</h2><p class="muted">Aggiungi un vocabolo personale oppure lascia spazio agli altri.<br>Italiano e traduzione devono essere nuovi.</p>${s.expanded ? '<div class="banner">Il tuo contributo è completo. In attesa del resto del popolo.</div>' : `<form id="expand" class="narrow"><label for="expand-italian">Nuova parola italiana</label><input id="expand-italian" name="italian" required maxlength="40" placeholder="Ad esempio: orizzonte" autocomplete="off"><label for="expand-translation">Traduzione in ${language}</label><input id="expand-translation" name="translation" required maxlength="32" placeholder="Il suo nuovo nome" autocomplete="off"><button class="primary">Incidi il vocabolo</button></form><button class="text-button" data-action="skip">Salta questo contributo</button>`}</section>`;
  }
  if (s.phase === "finished") {
    title = "La vostra eredità.";
    tag = "LA LEGGE DELL’ETERNITÀ";
    content = `<h2 class="finished-title">AVETE CREATO<br>UNA NUOVA LINGUA</h2><p class="language-finale">${language}</p><p class="muted" style="text-align:center">Nessun vincitore. Un intero popolo che si comprende.</p><div class="stats"><div class="stat"><strong>${s.initialTotal}</strong><span>Vocaboli iniziali</span></div><div class="stat"><strong>${s.dictionary.length - s.initialTotal}</strong><span>Nuovi vocaboli</span></div><div class="stat"><strong>${s.dictionary.length}</strong><span>Parole totali</span></div></div><section class="panel"><span class="eyebrow">I SACERDOTI E LE PAROLE DEL POPOLO</span><div class="history">${s.history.map((h) => `<div><small>${esc(h.priest)}</small><span>${esc(h.italian)} · <strong>${esc(h.translation)}</strong></span></div>`).join("")}</div><p class="muted">Autori della lingua: ${s.players.map((p) => esc(p.name)).join(", ")}.</p><div class="inline-actions"><button class="secondary export" data-format="pdf">Esporta PDF</button><button class="secondary export" data-format="csv">Esporta CSV</button></div><h2>Il grande dizionario di ${language}</h2><p class="muted">Creato dal popolo di Babilon. Le esportazioni seguono l’ordine selezionato.</p>${modeButtons()}<div id="final-dictionary"></div>${isHost ? '<button class="primary" data-action="restart">Una nuova storia · torna alla lobby</button>' : '<p class="muted">L’organizzatore può radunare il popolo per una nuova partita.</p>'}</section>`;
  }
  app.innerHTML = `<div class="game-shell"><div class="game-top"><div><span class="eyebrow">${tag} · STANZA ${s.code}</span><h1>${title}</h1><p class="language-caption">La lingua del popolo · <strong>${language}</strong></p>${s.phase !== "lobby" ? `<p class="muted">Giocatori: ${s.occupiedSeats}/${s.capacity} · Posti disponibili: ${s.availableSeats}. Nuovi ingressi chiusi.</p>` : ""}</div><div class="game-tools"><button class="secondary" id="dict-open">Dizionario · ${s.dictionary.length}</button>${s.canClose ? '<button class="text-button close-room" id="close-room">Chiudi lobby</button>' : ""}${s.phase === "lobby" ? '<button class="text-button" id="leave">Esci</button>' : ""}</div></div>${
    s.players.some((p) => !p.online)
      ? `<div class="banner">In attesa di riconnessione: ${s.players
          .filter((p) => !p.online)
          .map((p) => esc(p.name))
          .join(
            ", ",
          )}. Le carte e i ruoli sono conservati: rientrate dallo stesso browser.</div>`
      : ""
  }${content}</div>`;
  for (const [id, value] of Object.entries(drafts)) {
    const el = document.getElementById(id);
    if (el && (id !== "language-rename" || focus === id)) el.value = value;
  }
  if (focus) {
    const el = document.getElementById(focus);
    if (el) {
      el.focus({ preventScroll: true });
      try {
        el.setSelectionRange(selection, selection);
      } catch {}
    }
  }
  if ($("#finish-game"))
    $("#finish-game").onclick = () => {
      $("#finish-game-dialog").showModal();
      $("#finish-game-cancel").focus();
    };
  bindCapacity("lobby-capacity");
  if ($("#change-capacity"))
    $("#change-capacity").onsubmit = (e) => {
      e.preventDefault();
      action("capacity", {
        capacity: e.target.elements.capacity.valueAsNumber,
      });
    };
  if ($("#rename-language"))
    $("#rename-language").onsubmit = (e) => {
      e.preventDefault();
      action("rename", { languageName: e.target.elements.languageName.value });
    };
  if ($("#close-room"))
    $("#close-room").onclick = () => {
      $("#close-room-description").textContent =
        `Stai per chiudere la stanza ${s.code}, in cui si parla ${s.languageName}.`;
      $("#close-room-dialog").showModal();
      $("#close-room-cancel").focus();
    };
  function openDictionary() {
    updateDictionary();
    $("#dictionary").showModal();
  }
  $("#dict-open").onclick = openDictionary;
  if ($("#ready-dictionary")) $("#ready-dictionary").onclick = openDictionary;
  if ($("#leave"))
    $("#leave").onclick = async () => {
      try {
        await emit("leave", {});
        remember(null);
        state = null;
        history.replaceState(null, "", "/");
        home();
      } catch (e) {
        notify(e.message);
      }
    };
  app
    .querySelectorAll("[data-action]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          b.dataset.action === "skip"
            ? action("expand", { skip: true })
            : action(b.dataset.action)),
    );
  app.querySelectorAll(".translate-form").forEach(
    (f) =>
      (f.onsubmit = (e) => {
        e.preventDefault();
        action("translate", {
          italian: f.dataset.word,
          translation: f.elements.translation.value,
        });
      }),
  );
  app.querySelectorAll(".judge").forEach(
    (b) =>
      (b.onclick = () =>
        action("judge", {
          playerId: b.dataset.player,
          accept: b.dataset.accept === "true",
        })),
  );
  app.querySelectorAll(".remove").forEach(
    (b) =>
      (b.onclick = () => {
        removalTarget = b.dataset.player;
        $("#remove-player-description").textContent =
          `Vuoi rimuovere ${byId(removalTarget)?.name} dalla lobby? Il suo posto verrà liberato e la sua sessione annullata.`;
        $("#remove-player-dialog").showModal();
        $("#remove-player-cancel").focus();
      }),
  );
  if ($("#baptize"))
    $("#baptize").onsubmit = (e) => {
      e.preventDefault();
      action("baptize", { translation: e.target.elements.translation.value });
    };
  if ($("#expand"))
    $("#expand").onsubmit = (e) => {
      e.preventDefault();
      action("expand", {
        skip: false,
        italian: e.target.elements.italian.value,
        translation: e.target.elements.translation.value,
      });
    };
  if ($("#copy"))
    $("#copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(s.code);
        notify("Codice copiato.");
      } catch {
        notify(`Il codice da condividere è ${s.code}.`);
      }
    };
  if ($("#share"))
    $("#share").onclick = async () => {
      const url = new URL(`?room=${s.code}`, location.origin).href;
      try {
        if (navigator.share)
          await navigator.share({
            title: "Unisciti al popolo di BABILON",
            text: `Stanza ${s.code}`,
            url,
          });
        else {
          await navigator.clipboard.writeText(url);
          notify("Link di invito copiato.");
        }
      } catch (e) {
        if (e.name !== "AbortError") notify(url);
      }
    };
  app
    .querySelectorAll(".export")
    .forEach((b) => (b.onclick = () => download(b.dataset.format)));
  updateDictionary();
}
async function download(format) {
  try {
    const res = await fetch(
      `/export/${state.code}/${format}?order=${dictionaryOrder}`,
      {
        headers: { Authorization: `Bearer ${session.token}` },
      },
    );
    if (!res.ok) throw Error("Esportazione non disponibile.");
    const blob = await res.blob(),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `BABILON-${state.languageName}-${dictionaryOrder}.${format}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (e) {
    notify(e.message);
  }
}
socket.on("connect", async () => {
  $("#connection").textContent = "Online";
  $("#connection").className = "online";
  if (session) {
    try {
      await emit("enter", { mode: "resume", ...session });
    } catch (e) {
      remember(null);
      state = null;
      home();
      notify(e.message);
    }
  }
});
socket.on("disconnect", () => {
  $("#connection").textContent = "Riconnessione…";
  $("#connection").className = "";
});
socket.on("connect_error", () => {
  $("#connection").textContent = "Server non raggiungibile";
});
socket.on("state", (next) => {
  const previous = state;
  state = next;
  render();
  if (
    previous?.phase === "ready" &&
    next.phase === "priest" &&
    next.turn === 0
  ) {
    for (const dialog of document.querySelectorAll("dialog[open]"))
      dialog.close();
    showReveal(
      "LA PARTITA HA INIZIO",
      next.languageName,
      `Il primo sacerdote è ${byId(next.priestId)?.name}. Il popolo ha una nuova voce.`,
    );
  } else if (
    ["priest", "guessing"].includes(next.phase) &&
    next.priestId &&
    (!previous || previous.priestId !== next.priestId)
  )
    showReveal(
      `IL ${next.turn + 1}º SACERDOTE`,
      byId(next.priestId)?.name,
      "Il popolo affida a te la sua voce.",
    );
  else if (
    next.celebration &&
    next.celebration.id !== previous?.celebration?.id &&
    previous
  )
    showReveal(
      `UN NUOVO VOCABOLO DI ${next.languageName}`,
      `${next.celebration.italian} · ${next.celebration.translation}`,
      `Inciso per l’eternità da ${next.celebration.author}`,
    );
});
$("#rules-open").onclick = () => $("#rules").showModal();
$("#rules-close").onclick = () => $("#rules").close();
$("#dict-close").onclick = () => $("#dictionary").close();
$("#search").oninput = () => updateDictionary(true);
$("#close-room-cancel").onclick = () => $("#close-room-dialog").close();
$("#close-room-confirm").onclick = () => action("close");
$("#dictionary-export")
  .querySelectorAll(".export")
  .forEach((b) => (b.onclick = () => download(b.dataset.format)));
function returnHome(data, message) {
  if (session?.code !== data.code && state?.code !== data.code) return;
  for (const dialog of document.querySelectorAll("dialog[open]"))
    dialog.close();
  clearTimeout(revealTimer);
  $("#reveal").hidden = true;
  remember(null);
  state = null;
  removalTarget = null;
  $("#search").value = "";
  history.replaceState(null, "", "/");
  home();
  notify(message);
}
socket.on("room-closed", (data) =>
  returnHome(
    data,
    `La lobby di ${data.languageName} è stata chiusa. Puoi creare una nuova storia.`,
  ),
);
socket.on("player-removed", (data) =>
  returnHome(
    data,
    "L’organizzatore ti ha rimosso dalla lobby. Il tuo posto è stato liberato.",
  ),
);
$("#finish-game-cancel").onclick = () => $("#finish-game-dialog").close();
$("#finish-game-confirm").onclick = async () => {
  $("#finish-game-dialog").close();
  await action("finish");
};
$("#remove-player-cancel").onclick = () => {
  $("#remove-player-dialog").close();
  removalTarget = null;
};
$("#remove-player-confirm").onclick = () => {
  const playerId = removalTarget;
  $("#remove-player-dialog").close();
  removalTarget = null;
  if (playerId) action("remove", { playerId });
};

for (const dialog of document.querySelectorAll("dialog"))
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        dialog.close();
    }
  });
home();
