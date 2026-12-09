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
const notify = (msg, kind = "error") => {
  $("#toast").dataset.kind = kind;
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
    if ($("#toast").dataset.kind === "error")
      $("#toast").classList.remove("show");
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
function capacityControl(id, value, minimum = 3) {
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
        ? id === "lobby-capacity" && state?.phase !== "lobby"
          ? "I posti disponibili cambiano; vocaboli, assegnazioni e turno in corso restano invariati."
          : id === "lobby-capacity" && state?.dictionary.length
          ? `${state.dictionary.length} vocaboli già confermati restano invariati. I ${INITIAL_WORD_COUNT - state.dictionary.length} ancora da completare saranno ridistribuiti tra i posti previsti.`
          : distributionPreview(value)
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
const icon = (name, cls = "") =>
  `<svg class="icon ${cls}" aria-hidden="true"><use href="/assets/icons.svg#${name}"></use></svg>`;
let homeMode = "create",
  uiSection = "lobby",
  renderedPhase = null;
let newWordKeys = new Set(),
  newWordTimer;
function updateNavigation() {
  const active = $("#dictionary").open
    ? "dictionary"
    : $("#rules").open
      ? "rules"
      : uiSection;
  document.querySelectorAll("[data-nav]").forEach((button) => {
    const name = button.dataset.nav;
    button.disabled = !state && ["game", "dictionary"].includes(name);
    if (name === active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}
function home() {
  document.querySelectorAll("[data-rule-language]").forEach((el) => {
    el.textContent = "scelta dal popolo";
  });
  const invitation = new URLSearchParams(location.search).get("room") || "";
  homeMode = invitation ? "join" : "create";
  uiSection = "lobby";
  app.innerHTML = `<section class="home page-enter"><div class="hero"><span class="pill hero-pill">${icon("messages-square")} Il party game cooperativo</span><h1 aria-label="Sei un Idioma!">Sei un <br><span>Idioma!</span></h1><p class="hero-title">Una lingua da inventare.<br><span>Un popolo da comprendere.</span></p><p class="hero-description">Le parole non esistono ancora.<br>Il bello è crearle insieme.</p><div class="language-preview" aria-hidden="true"><div class="preview-top"><span>${icon("sparkles")} Tutto inizia da una parola</span><span class="preview-dots"><i></i><i></i><i></i></span></div><div class="preview-cards"><div class="preview-word"><span>ITALIANO</span><strong>acqua</strong><small>Un significato che conosci.</small></div><span class="preview-link">${icon("arrow-left-right")}</span><div class="preview-word invented"><span>LA VOSTRA LINGUA</span><strong>naku<span class="cursor-mark"></span></strong><small>Un nome tutto vostro.</small></div></div><div class="preview-bottom"><span class="preview-avatars"><i>A</i><i>M</i><i>L</i><i>+</i></span><span>24 parole. Infinite possibilità.</span>${icon("check-check")}</div></div><div class="hero-meta"><span>${icon("users")} 3–24 giocatori</span><span>${icon("infinity")} Senza timer</span><span>${icon("shield-check")} Nessun account</span></div></div><section class="entry-panel"><div class="entry-heading"><span class="eyebrow">IL PROSSIMO GIOCO È VOSTRO</span><h2>Fate spazio alle idee.</h2><p class="muted">Un dispositivo a testa. Un’unica lingua da creare.</p></div><div class="entry-tabs" role="tablist" aria-label="Accesso alla lobby"><button type="button" id="tab-create" role="tab" data-home-mode="create" aria-controls="creation-fields">${icon("plus")} Crea lobby</button><button type="button" id="tab-join" role="tab" data-home-mode="join" aria-controls="join-fields">${icon("log-in")} Entra con codice</button></div><form id="entry"><label for="nickname">Il tuo nickname</label><input id="nickname" name="nickname" required maxlength="24" autocomplete="nickname" placeholder="Come ti chiami?"><div id="creation-fields" role="tabpanel" aria-labelledby="tab-create"><label for="language-name">Come si chiamerà la vostra lingua?</label><input id="language-name" name="languageName" required maxlength="40" placeholder="Ad esempio, Mirtillese" autocomplete="off"><label for="create-code">Codice della lobby</label><input id="create-code" name="lobbyCode" required minlength="3" maxlength="20" pattern="[A-Za-z0-9]{3,20}" placeholder="SERATA01" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-describedby="create-code-help"><p class="field-hint" id="create-code-help">3–20 lettere o numeri. Sceglilo e condividilo.</p>${capacityControl("capacity", 12)}<button class="primary" type="submit">${icon("plus")} Crea una nuova lobby</button></div><div id="join-fields" role="tabpanel" aria-labelledby="tab-join" hidden><label for="code">Codice della lobby</label><input id="code" name="code" minlength="3" maxlength="20" pattern="[A-Za-z0-9]{3,20}" placeholder="Inserisci il codice" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(invitation)}"><p class="field-hint">Per rientrare usa lo stesso nickname e codice: ritroverai le tue parole.</p><button class="primary" id="join" type="button">${icon("log-in")} Entra nella lobby</button></div></form><p class="small-note">Gratis, senza registrazione.<br>Giocate vicini o con una chiamata vocale.</p></section></section>`;
  const setMode = (mode) => {
    homeMode = mode;
    $("#creation-fields").hidden = mode !== "create";
    $("#join-fields").hidden = mode !== "join";
    for (const id of ["language-name", "create-code", "capacity"])
      document.getElementById(id).required = mode === "create";
    document
      .querySelectorAll("[data-home-mode]")
      .forEach((button) =>
        button.setAttribute(
          "aria-selected",
          String(button.dataset.homeMode === mode),
        ),
      );
  };
  document
    .querySelectorAll("[data-home-mode]")
    .forEach(
      (button) => (button.onclick = () => setMode(button.dataset.homeMode)),
    );
  setMode(homeMode);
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
    enter(homeMode);
  };
  $("#join").onclick = () => enter("join");
  updateNavigation();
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
  uiSection = mode === "create" ? "lobby" : "game";
  pending = true;
  try {
    const result = await emit("enter", {
      mode,
      nickname,
      code,
      languageName,
      capacity,
    });
    $("#toast").classList.remove("show");
    clearTimeout(toastTimer);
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
        return `<div class="dict-row ${newWordKeys.has(d.italian) ? "is-new" : ""}"><span>${esc(left)}</span><strong>${esc(right)}</strong><small>Creato da ${esc(d.author)}</small></div>`;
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
    button.title = button.textContent;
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
  return `<div class="progress-header"><span>${esc(label)}</span><strong>${done}<span class="progress-max"> / ${total}</span></strong></div><div class="progress" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${total}"><div style="width:${(100 * done) / total}%"></div></div>`;
}

const difficultyLabels = {
  easy: "Facile",
  normal: "Normale",
  hard: "Difficile",
};
let selectedDifficulty = "normal";
function difficultyPicker() {
  return `<fieldset class="difficulty-picker"><legend>Scegli la difficoltà</legend><div class="difficulty-options">${[
    ["easy", "Facile", "Parole comuni"],
    ["normal", "Normale", "Collegamenti e azioni"],
    ["hard", "Difficile", "Idee e concetti"],
  ]
    .map(
      ([value, label, hint]) =>
        `<label class="difficulty-option"><input type="radio" name="difficulty" value="${value}" ${selectedDifficulty === value ? "checked" : ""}><span><strong>${label}</strong><small>${hint}</small></span></label>`,
    )
    .join("")}</div></fieldset>`;
}
function wordWorkspace(s, isHost, language) {
  const completed = s.cards.filter((c) => c.confirmed).length;
  return `<section class="workspace"><div class="workspace-head"><div><span class="eyebrow">PARTI DA UNA LETTERA</span><h2>Le tue parole<span class="title-dot">.</span></h2><p class="muted">Scegli una parola per ogni iniziale e inventane la pronuncia. Le conferme sono definitive.</p></div><span class="pill">${icon("check-check")} ${completed}/${s.cards.length} confermate</span></div>${progress(s.initialDone, s.initialTotal, "Vocabolario condiviso")}<div class="cards">${s.cards
    .map((c) => {
      const done = s.dictionary.find((d) => d.cardId === c.id),
        sacred = c.sacred,
        inputId = `translation-${c.id}`;
      return `<section class="word-card ${done ? "done" : ""} ${done && newWordKeys.has(done.italian) ? "confirmed-now" : ""}"><div class="card-top"><span class="pill ${sacred ? "sacred" : "subtle"}">${icon(sacred ? "shield-check" : "pencil-line")} ${sacred ? "Sacro" : `Iniziale ${esc(c.letter)}`}</span>${done ? icon("circle-check", "success-icon") : ""}</div><h3 class="${!done && !sacred ? "letter-token" : ""}">${esc(done?.italian || c.italian || c.letter)}</h3>${done ? `<p class="translation">${esc(done.translation)}</p><p class="confirmed-label">${icon("check")} Confermato</p>` : `<form class="translate-form" data-card-id="${c.id}" data-letter="${c.letter || ""}" data-word="${esc(c.italian || "")}">${sacred ? '<p class="field-hint">Vocabolo sacro: il significato italiano resta fisso.</p>' : `<label for="italian-${c.id}">Parola italiana che inizia con ${esc(c.letter)}</label><input id="italian-${c.id}" name="italian" maxlength="40" required placeholder="Scegli la tua parola con ${esc(c.letter)}" autocomplete="off" autocapitalize="sentences">`}<label for="${inputId}">Come si dirà in ${language}?</label><input id="${inputId}" name="translation" maxlength="32" required placeholder="Inventa una pronuncia" autocomplete="off"><button class="primary">${icon("check")} Conferma vocabolo</button></form>`}</section>`;
    })
    .join(
      "",
    )}</div>${!s.cards.length || completed === s.cards.length ? `<div class="banner success-banner">${icon("circle-check")} Il tuo contributo è completo. Puoi esplorare il dizionario mentre gli altri continuano.</div>` : ""}${isHost ? `<div class="workspace-actions">${s.phase === "lobby" ? `<button class="secondary" data-action="create-language" ${s.players.filter((p) => p.online).length < 3 ? "disabled" : ""}>${icon("lock-keyhole")} Conferma gruppo</button><p class="muted">Gruppo pronto? Conferma il gruppo per dividere fra voi le lettere rimaste dei posti liberi.</p>` : ""}<button class="primary start-game" data-action="start" disabled>${icon("play")} Avvia partita</button><p class="field-hint">Si sblocca dopo tutte e 24 le conferme.</p></div>` : ""}</section>`;
}

function lobbyView(s, isHost, language) {
  return `<div class="two-col"><div class="lobby-stack"><section class="panel invitation-panel"><div class="section-icon">${icon("users")}</div><h2>Il vostro punto d’incontro.</h2><p class="muted">Condividi il codice e invita il gruppo.<br>Le iniziali sono già pronte da completare.</p><div class="invite-code">${s.code}</div><div class="inline-actions"><button class="secondary" id="copy">${icon("copy")} Copia codice</button><button class="secondary" id="share">${icon("share-2")} Invita amici</button></div><div class="lobby-language"><span class="field-hint">La vostra lingua</span><strong>${language}</strong>${icon("globe")}</div><button class="primary" id="open-words">${icon("pencil-line")} ${s.phase === "lobby" ? "Inizia dalle tue parole" : "Vai alla partita"}</button></section>${isHost && s.phase !== "finished" ? `<details class="panel lobby-settings"><summary>${icon("settings-2")} Impostazioni della lobby ${icon("chevron-right")}</summary>${s.phase === "lobby" ? `<form id="rename-language"><label for="language-rename">Nome della lingua</label><input id="language-rename" name="languageName" value="${language}" required maxlength="40" autocomplete="off"><button class="secondary">Salva nome</button></form>` : ""}<form id="change-capacity">${capacityControl("lobby-capacity", s.capacity, Math.max(3, s.players.length))}<button class="secondary">Salva capienza</button></form><p class="field-hint">Le parole già confermate vengono sempre conservate. Durante il gioco cambiano solo i posti disponibili.</p></details>` : ""}</div><section class="panel participants-panel"><div class="panel-heading"><div><span class="eyebrow">IL VOSTRO GRUPPO</span><h2>In buona compagnia.</h2></div><span class="count-badge">${s.occupiedSeats}</span></div><div class="capacity-summary" role="status"><p>GIOCATORI: <strong>${s.occupiedSeats}/${s.capacity}</strong></p><p>POSTI DISPONIBILI: <strong>${s.availableSeats}</strong></p></div><ul class="players">${s.players.map((p, index) => `<li><span class="avatar tone-${index % 4}">${esc(p.name.slice(0, 1).toUpperCase())}</span><div class="player-info"><strong>${esc(p.name)}${p.id === s.me ? ' <span class="you-label">tu</span>' : ""}</strong><span>${p.id === s.host ? "Organizzatore" : "Partecipante"}</span></div><span class="status-pill ${p.online ? "online" : "offline"}">${p.online ? "Online" : "Offline"}</span>${isHost && s.phase === "lobby" && p.id !== s.me ? `<button class="icon-button remove" data-player="${p.id}" aria-label="Rimuovi ${esc(p.name)}">${icon("x")}</button>` : ""}</li>`).join("")}</ul>${s.phase === "lobby" ? `<div class="lobby-bottom"><p class="muted">${icon("pencil-line")} Appena entrati potete già creare le vostre parole.</p>${isHost ? `<button class="secondary" data-action="create-language" ${s.players.filter((p) => p.online).length < 3 ? "disabled" : ""}>${icon("lock-keyhole")} Conferma gruppo</button><p class="field-hint">Servono almeno 3 giocatori connessi. Non è necessario riempire tutti i posti.</p>` : ""}</div>` : `<div class="banner">${icon("lock-keyhole")} Il gruppo è confermato. Altri amici possono ancora entrare nei posti disponibili.</div>`}</section></div>`;
}
function render() {
  if (!state) return home();
  const s = state,
    language = esc(s.languageName),
    isHost = s.host === s.me,
    priest = byId(s.priestId),
    mePriest = s.priestId === s.me;
  const settingsOpen = app.querySelector(".lobby-settings")?.open;
  const drafts = (window.babilonDrafts ||= {});
  app.querySelectorAll("input").forEach((el) => {
    if (el.id) drafts[el.id] = el.value;
  });
  const focus = document.activeElement?.id,
    selection = document.activeElement?.selectionStart;
  let content = "",
    title = "",
    tag = "";
  if (uiSection === "lobby") {
    title = "La vostra lobby.";
    tag = "LE IDEE MIGLIORI NASCONO INSIEME";
    content = lobbyView(s, isHost, language);
  }
  if (uiSection === "game" && ["lobby", "creation"].includes(s.phase)) {
    title = "Date voce al mondo.";
    tag =
      s.phase === "lobby" ? "LE PAROLE SONO GIÀ VOSTRE" : "CREIAMO LA LINGUA";
    content = wordWorkspace(s, isHost, language);
  }
  if (uiSection === "game" && s.phase === "ready") {
    title = "La lingua è completa.";
    tag = "IL POPOLO È PRONTO";
    content = `${progress(s.initialDone, s.initialTotal, "Vocabolario condiviso")}<section class="panel stage"><div class="stage-icon">${icon("sparkles")}</div><span class="eyebrow">24 PAROLE. UNA NUOVA LINGUA.</span><h2>${language}</h2><p class="muted ready-message" role="status">${isHost ? "La vostra lingua è completa. Il popolo è pronto per iniziare." : "La lingua è stata creata. In attesa che l'organizzatore dia inizio alla partita."}</p><button class="secondary" id="ready-dictionary">Consulta il dizionario completo</button>${isHost ? `<button class="primary start-game" data-action="start" ${s.canStart ? "" : "disabled"}>Avvia partita</button>` : ""}</section>`;
  }
  if (
    uiSection === "game" &&
    ["priest", "guessing", "baptism", "expansion"].includes(s.phase)
  ) {
    tag = `IL RITO ${s.turn + 1}`;
    title =
      s.phase === "expansion"
        ? "La lingua cresce."
        : s.phase === "baptism"
          ? "Il rito del battesimo."
          : "La voce del sacerdote.";
    if (s.phase === "priest")
      content = `<section class="panel stage"><div class="stage-icon">${icon("sparkles")}</div><span class="eyebrow">È IL TUO MOMENTO, SACERDOTE</span><h2>${esc(priest?.name)}</h2><p class="muted">Il popolo ascolta. Una nuova parola sta per nascere.</p>${mePriest ? `${difficultyPicker()}<button class="primary" data-action="generate">Genera parola</button>` : '<p class="muted">In attesa che il sacerdote generi la parola segreta.</p>'}${isHost && s.history.length ? '<button class="secondary" id="finish-game">Termina partita</button><p class="muted">Il popolo può continuare oppure conservare la propria eredità.</p>' : ""}</section>`;
    if (s.phase === "guessing")
      content = `<section class="panel stage"><span class="eyebrow">${mePriest ? "LA TUA PAROLA SEGRETA" : `IL SACERDOTE · ${esc(priest?.name)}`}</span>${mePriest ? `<div class="secret-card"><span class="secret-tag">${icon("lock-keyhole")} SOLO TU PUOI VEDERLA</span><div class="secret">${esc(s.secret)}</div></div><p class="muted">Falla indovinare a voce usando soltanto il dizionario di ${language}.<br>Non c’è fretta: il tempo vi appartiene.</p><div class="requests">${s.requests.length ? s.requests.map((p) => `<div class="request"><p>${esc(p.name)} dice di aver indovinato.</p><div class="request-actions"><button class="secondary judge" data-player="${p.id}" data-accept="false">Rifiuta</button><button class="primary judge" data-player="${p.id}" data-accept="true">Conferma</button></div></div>`).join("") : '<p class="muted">Le richieste di conferma appariranno qui.</p>'}</div>` : `<div class="stage-icon">${icon("volume-2")}</div><h2>Ascolta. Immagina. Comprendi.</h2><p class="muted">Parlate in ${language}. Soltanto i tentativi di indovinare<br>possono essere pronunciati in italiano.</p><button class="primary claim-button" data-action="claim" ${s.claimed || !s.canParticipate ? "disabled" : ""}>${icon(s.claimed ? "check" : "hand")} ${!s.canParticipate ? "Parteciperai dal prossimo turno" : s.claimed ? "In attesa della conferma" : "Ho indovinato io"}</button>`}</section>`;
    if (s.phase === "baptism")
      content = `<section class="panel stage"><span class="eyebrow">UN NUOVO SIGNIFICATO</span><h2>${s.winner === s.me ? "Il nome spetta a te." : `${esc(byId(s.winner)?.name)} darà un nome alla parola.`}</h2>${s.winner === s.me ? `<p class="muted">Hai ottenuto il diritto di battezzare un nuovo vocabolo.</p><div class="secret-card"><span class="secret-tag">LA PAROLA CHE HAI INDOVINATO</span><div class="secret">${esc(s.secret)}</div></div><form id="baptize" class="narrow"><label for="baptism-word">Il suo nome in ${language}</label><input id="baptism-word" name="translation" required maxlength="32" autocomplete="off" placeholder="Un nome che resterà"><button class="primary">Celebra il battesimo</button></form>` : '<p class="muted">Il popolo attende l’incisione del nuovo vocabolo.</p>'}</section>`;
    if (s.phase === "expansion")
      content = `${progress(s.expansionDone, s.expansionTotal, "Contributi completati")}<section class="panel stage"><span class="eyebrow">OGNI VOCE LASCIA UN SEGNO</span><h2>Un dono alla lingua ${language}.</h2><p class="muted">Aggiungi un vocabolo personale oppure lascia spazio agli altri.<br>Italiano e traduzione devono essere nuovi.</p>${s.expanded ? '<div class="banner">In attesa del prossimo turno. Puoi consultare il dizionario.</div>' : `<form id="expand" class="narrow"><label for="expand-italian">Nuova parola italiana</label><input id="expand-italian" name="italian" required maxlength="40" placeholder="Ad esempio: orizzonte" autocomplete="off"><label for="expand-translation">Traduzione in ${language}</label><input id="expand-translation" name="translation" required maxlength="32" placeholder="Il suo nuovo nome" autocomplete="off"><button class="primary">Salva vocabolo</button></form><button class="text-button" data-action="skip">Salta questo contributo</button>`}</section>`;
  }
  if (uiSection === "game" && s.phase === "finished") {
    title = "La vostra lingua, per sempre.";
    tag = "FATTA DA VOI. SOLO VOSTRA.";
    content = `<h2 class="finished-title">AVETE CREATO<br>UNA NUOVA LINGUA</h2><p class="language-finale">${language}</p><p class="muted" style="text-align:center">Nessun vincitore. Un intero popolo che si comprende.</p><div class="stats"><div class="stat"><strong>${s.initialTotal}</strong><span>Vocaboli iniziali</span></div><div class="stat"><strong>${s.dictionary.length - s.initialTotal}</strong><span>Nuovi vocaboli</span></div><div class="stat"><strong>${s.dictionary.length}</strong><span>Parole totali</span></div></div><section class="panel"><span class="eyebrow">LE PAROLE CHE AVETE SCOPERTO</span><div class="history">${s.history.map((h) => `<div><small>${esc(h.priest)} · ${difficultyLabels[h.difficulty] || "Normale"}</small><span>${esc(h.italian)} · <strong>${esc(h.translation)}</strong></span></div>`).join("")}</div><p class="muted">Autori della lingua: ${[...new Set([...s.players.map((p) => p.name), ...s.dictionary.map((d) => d.author)])].map(esc).join(", ")}.</p><div class="inline-actions"><button class="secondary export" data-format="pdf">Esporta PDF</button><button class="secondary export" data-format="csv">Esporta CSV</button></div><h2>Il grande dizionario di ${language}</h2><p class="muted">Creato dal gruppo di Sei un Idioma! Le esportazioni seguono l’ordine selezionato.</p>${modeButtons()}<div id="final-dictionary"></div>${isHost ? '<button class="primary" data-action="restart">Una nuova storia · torna alla lobby</button>' : '<p class="muted">L’organizzatore può radunare il popolo per una nuova partita.</p>'}</section>`;
  }
  const screenKey = `${uiSection}:${s.phase}`,
    entering = renderedPhase !== screenKey;
  renderedPhase = screenKey;
  app.innerHTML = `<div class="game-shell ${entering ? "page-enter" : ""}"><div class="game-top"><div><div class="game-context"><span class="pill room-chip">${icon("users")} <span class="room-code">${s.code}</span></span><span class="context-players">${s.occupiedSeats}/${s.capacity} giocatori</span></div><span class="eyebrow">${tag}</span><h1>${title}</h1><p class="language-caption">La vostra lingua <strong>${language}</strong></p></div><div class="game-tools"><button class="secondary" id="dict-open">${icon("book-open")} Dizionario <span class="button-count">${s.dictionary.length}</span></button>${s.canClose ? '<button class="text-button close-room" id="close-room">Chiudi lobby</button>' : ""}${s.phase === "lobby" ? `<button class="text-button" id="leave">${icon("log-out")} Esci</button>` : ""}</div></div>${
    s.players.some((p) => !p.online)
      ? `<div class="banner offline-banner">${icon("radio")} <span>In attesa di ${s.players
          .filter((p) => !p.online)
          .map((p) => esc(p.name))
          .join(", ")}. Carte e ruoli restano al loro posto.</span></div>`
      : ""
  }${s.canParticipate === false ? `<div class="banner">Benvenuto! Parteciperai dal prossimo turno. Intanto puoi consultare il dizionario.</div>` : ""}${content}</div>`;
  if (settingsOpen && $(".lobby-settings")) $(".lobby-settings").open = true;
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
  if ($("#open-words"))
    $("#open-words").onclick = () => {
      uiSection = "game";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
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
    updateNavigation();
  }
  $("#dict-open").onclick = openDictionary;
  if ($("#ready-dictionary")) $("#ready-dictionary").onclick = openDictionary;
  if ($("#leave"))
    $("#leave").onclick = async () => {
      try {
        await emit("leave", {});
        remember(null);
        state = null;
        window.babilonDrafts = {};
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
            : b.dataset.action === "generate"
              ? action("generate", { difficulty: selectedDifficulty })
              : action(b.dataset.action)),
    );
  app.querySelectorAll('input[name="difficulty"]').forEach(
    (input) =>
      (input.onchange = () => {
        selectedDifficulty = input.value;
      }),
  );
  app.querySelectorAll(".translate-form").forEach((f) => {
    const italianInput = f.elements.italian;
    if (italianInput) {
      const validate = () => {
        const first = dict.fold(italianInput.value).charAt(0).toUpperCase();
        italianInput.setCustomValidity(
          !first || first === f.dataset.letter
            ? ""
            : `La parola italiana deve iniziare con ${f.dataset.letter}.`,
        );
      };
      italianInput.oninput = validate;
      validate();
    }
    f.onsubmit = (e) => {
      e.preventDefault();
      action("translate", {
        cardId: f.dataset.cardId,
        italian: italianInput ? italianInput.value : f.dataset.word,
        translation: f.elements.translation.value,
      });
    };
  });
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
          `Vuoi rimuovere ${byId(removalTarget)?.name} dalla lobby? Il suo posto verrà liberato. Le parole già confermate restano nel dizionario.`;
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
        notify("Codice copiato.", "success");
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
            title: "Unisciti a Sei un Idioma!",
            text: `Stanza ${s.code}`,
            url,
          });
        else {
          await navigator.clipboard.writeText(url);
          notify("Link di invito copiato.", "success");
        }
      } catch (e) {
        if (e.name !== "AbortError") notify(url);
      }
    };
  app
    .querySelectorAll(".export")
    .forEach((b) => (b.onclick = () => download(b.dataset.format)));
  updateDictionary();
  updateNavigation();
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
    a.download = `Sei-un-Idioma-${state.languageName}-${dictionaryOrder}.${format}`;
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
  if (
    next.phase === "priest" &&
    (!previous ||
      next.turn !== previous.turn ||
      next.priestId !== previous.priestId)
  )
    selectedDifficulty = "normal";
  if (previous?.phase !== next.phase && next.phase !== "lobby")
    uiSection = "game";
  if (!previous && next.phase !== "lobby") uiSection = "game";
  const oldWords = new Set(previous?.dictionary.map((d) => d.italian) || []);
  const added = previous
    ? next.dictionary
        .filter((d) => !oldWords.has(d.italian))
        .map((d) => d.italian)
    : [];
  if (added.length) {
    newWordKeys = new Set([...newWordKeys, ...added]);
    clearTimeout(newWordTimer);
    newWordTimer = setTimeout(() => {
      newWordKeys.clear();
      document
        .querySelectorAll(".is-new,.confirmed-now")
        .forEach((el) => el.classList.remove("is-new", "confirmed-now"));
    }, 2200);
  }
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
      `Creato da ${next.celebration.author}`,
    );
});
$("#rules-open").onclick = () => {
  $("#rules").showModal();
  updateNavigation();
};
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
  window.babilonDrafts = {};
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

for (const id of ["rules", "dictionary"]) {
  const dialog = document.getElementById(id);
  dialog.classList.add("major-dialog");
  if (id === "rules") {
    const scroll = document.createElement("div");
    scroll.className = "rules-scroll";
    while (dialog.children.length > 2) scroll.append(dialog.children[2]);
    dialog.append(scroll);
  }
  const nav = document.querySelector(".bottom-nav").cloneNode(true);
  nav.classList.add("dialog-navigation");
  dialog.append(nav);
}
document.querySelectorAll("[data-nav]").forEach(
  (button) =>
    (button.onclick = () => {
      const target = button.dataset.nav;
      for (const dialog of document.querySelectorAll(".major-dialog[open]"))
        dialog.close();
      if (target === "rules") $("#rules").showModal();
      else if (target === "dictionary" && state) {
        updateDictionary();
        $("#dictionary").showModal();
      } else if (state) {
        uiSection = target;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (target === "lobby") {
        $("#nickname")?.focus();
      }
      updateNavigation();
    }),
);
for (const dialog of document.querySelectorAll("dialog"))
  dialog.addEventListener("close", updateNavigation);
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
