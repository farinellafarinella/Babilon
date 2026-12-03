# BABILON

**Una lingua da inventare. Un popolo da comprendere.**

Party game cooperativo per **4–24 persone**, senza registrazione, punteggi o eliminazioni. Ogni giocatore usa il proprio telefono o computer. Potete giocare nella stessa stanza oppure attraverso Internet, accompagnando il gioco con una chiamata vocale esterna. L'app non trasmette audio.

## Avvio in locale

Installa [Node.js](https://nodejs.org/) 22 o successivo, quindi apri un terminale nella cartella del progetto:

```sh
npm ci
npm test
npm start
```

Apri **http://localhost:3000**. Il server ascolta su `0.0.0.0` e usa `process.env.PORT`, con 3000 come valore predefinito. Per un'altra porta, su macOS/Linux:

```sh
PORT=4000 npm start
```

Su PowerShell: `$env:PORT=4000; npm start`.

Per riavviare automaticamente il server durante lo sviluppo usa `npm run dev`. Il riavvio azzera le partite in memoria.

### Più dispositivi in casa

Collega telefoni e computer alla stessa rete Wi-Fi. Apri sui telefoni `http://IP-DEL-COMPUTER:3000`, utilizzando l'indirizzo LAN del computer che esegue Node. Il firewall deve consentire la porta. `localhost` sul telefono indica il telefono stesso: non il computer. Il link di invito utilizza l'indirizzo con cui hai aperto l'app; per condividerlo con altri telefoni apri prima anche sul computer l'indirizzo LAN.

Per simulare più giocatori sullo stesso computer usa profili browser diversi o contesti isolati: ogni browser conserva una sola identità locale. Schede dello stesso profilo riprendono la stessa identità, non creano nuovi giocatori.

## Come si gioca

1. Scegli nickname, nome della lingua, codice personalizzato e capienza da 4 a 24, organizzatore compreso. Il server genera subito **21 vocaboli primordiali e SÌ, NO, QUASI**.
2. I 24 vocaboli vengono ripartiti nei posti della lobby in base alla capienza. L’organizzatore riceve subito le carte del primo posto; ogni nuovo partecipante riceve quelle del primo posto libero e può inventarne immediatamente le pronunce, senza aspettare un comando dell’organizzatore. I nuovi ingressi non cambiano le carte degli altri.
3. Ogni conferma è definitiva e aggiorna in tempo reale il contatore comune e il dizionario. Non sono consentite traduzioni duplicate. Le bozze rimangono nel browser durante gli aggiornamenti di stato e il passaggio fra le sezioni, senza essere inviate agli altri giocatori.
4. Quando il gruppo è pronto, con almeno quattro connessi l’organizzatore può scegliere **Chiudi ingressi**. Le parole ancora da completare dei posti liberi vengono distribuite fra i partecipanti registrati: non occorre riempire la lobby. Le conferme già ricevute e i loro autori restano invariati.
5. A **24 conferme**, con almeno quattro partecipanti registrati, si entra in **Lingua completata**. Se la lobby è piena non è necessario chiudere gli ingressi manualmente: ciascuno può finire le proprie parole e raggiungere direttamente l’attesa. La partita non si avvia automaticamente; tutti possono consultare il dizionario e soltanto l’organizzatore può premere **Avvia partita**.
6. Una celebrazione presenta la lingua e il primo sacerdote. Il sacerdote genera una parola segreta dall’archivio di 1.352 parole, escludendo quelle già nel dizionario e già estratte. La comunica **a voce**, usando soltanto la lingua inventata. Gli altri usano la stessa lingua, tranne per i tentativi di indovinare. Non ci sono timer.
7. Chi pensa di aver indovinato preme **Ho indovinato io**. Il sacerdote conferma o rifiuta; una sola richiesta può essere accettata. Chi riceve la conferma battezza la parola, poi tutti possono aggiungere un vocabolo personale oppure saltare.
8. I sacerdoti si alternano in cicli casuali, un turno a persona per ciclo, senza un numero prefissato di turni. Dopo ogni espansione completa l’organizzatore può continuare oppure scegliere **Termina partita** e aprire il riepilogo con gli export PDF/CSV. Può poi tornare in lobby con gli stessi partecipanti: una nuova serie di 24 carte è già pronta.

## Navigazione e nuova interfaccia

La nuova identità **babilon.** usa la palette blu notte richiesta, con accenti blu elettrico, componenti arrotondati e icone Lucide SVG. L’identità tipografica è più giocosa: **Lilita One** per il logo, **Fredoka Bold (700)** per i titoli, **Fredoka SemiBold (600)** per i pulsanti, **Fredoka Medium (500)** per le carte e **Nunito** per dizionario, regolamento e testi lunghi. I tre Google Fonts sono inclusi localmente, senza richieste a Google o CDN durante il gioco. Le quattro sezioni della barra inferiore sono **Lobby**, **Partita**, **Dizionario** e **Regolamento**. La sezione Lobby contiene codice, inviti, partecipanti e impostazioni; Partita contiene le carte già modificabili all’ingresso e tutte le fasi successive. Gli ospiti entrano direttamente nella sezione Partita; l’organizzatore può aprirla con **Inizia dalle tue parole**. Le impostazioni della lobby sono raccolte in un pannello espandibile.

La barra tiene conto delle safe area degli iPhone ed è disponibile anche all’interno delle finestre del dizionario e del regolamento. La ricerca e l’ordine personale del dizionario vengono conservati durante gli aggiornamenti. I nuovi vocaboli ricevono un’evidenziazione temporanea. I pulsanti hanno un volume morbido con ombre blu e feedback alla pressione, le carte hanno angoli molto arrotondati e le transizioni elastiche leggere durano 150–280 ms e vengono disattivate con `prefers-reduced-motion`.

## Fasi prima della partita

| Fase                            | Cosa accade                                                                                           | Azione dell’organizzatore                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Lobby aperta                    | I 24 vocaboli esistono già. Ogni ingresso riceve le carte del proprio posto e può confermarle subito. | Invita, modifica impostazioni o sceglie **Chiudi ingressi**. |
| Creazione con gruppo confermato | I nuovi ingressi sono chiusi e si completano le carte ancora mancanti.                                | **Avvia partita** resta disabilitato.                        |
| Lingua completata               | Tutti consultano il dizionario e attendono, anche dopo un refresh.                                    | **Avvia partita** è abilitato.                               |
| Partita in corso                | Si seleziona il primo sacerdote e iniziano gli indovinelli.                                           | Può concludere tra riti completi o chiudere la lobby.        |

Il messaggio dell’organizzatore resta **La vostra lingua è completa. Il popolo è pronto per iniziare.** Gli altri leggono **La lingua è stata creata. In attesa che l'organizzatore dia inizio alla partita.** Il server ricontrolla tutte le 24 carte, i duplicati, gli autori, la fase e il ruolo all’avvio. Click ripetuti non generano più turni.

Gli eventi Socket.IO esistenti sono mantenuti: `translate` accetta ora le carte assegnate anche in lobby aperta; `create-language`, utilizzato da **Chiudi ingressi**, conferma il gruppo e ridistribuisce soltanto il lavoro incompleto, senza rigenerare parole o perdere conferme. `start` continua ad avviare soltanto dalla fase `ready`. Nessun sacerdote o segreto viene estratto in anticipo.

## Codice personalizzato della lobby

L’organizzatore deve compilare quattro impostazioni: **nickname, nome della lingua, codice personalizzato e numero massimo di partecipanti**. Il codice non viene mai generato automaticamente e non ha un valore predefinito. Deve contenere **da 3 a 20 caratteri**, esclusivamente lettere latine **A–Z** e numeri **0–9**: sono vietati spazi, accenti, simboli e ritorni a capo. Esempi validi: `RAVENNA`, `BABILON`, `KOBRA`, `SERATA01`, `1234`.

Il browser converte le lettere in maiuscolo durante la digitazione; il server applica la stessa validazione e canonicalizzazione, anche per richieste inviate manualmente. `ravenna`, `RAVENNA` e `RaVeNnA` identificano la stessa stanza. Per entrare sono sufficienti nickname e codice; i link `?room=SERATA01` continuano a precompilare il campo di accesso anche se il valore nel link è in minuscolo.

Il codice è unico tra tutte le lobby conservate sullo stesso server, comprese quelle in partita, concluse e temporaneamente senza connessi. Se è occupato si riceve esattamente **Questo codice lobby è già utilizzato. Scegline un altro.** La prima richiesta valida riserva il codice in modo sincrono: due creazioni contemporanee non possono produrre stanze con lo stesso codice e non viene proposto un codice alternativo automatico.

Il codice non si può modificare dopo la creazione: resta uguale durante cambi di nome/capienza, riconnessioni e nuove partite nella stessa lobby. **Termina partita** conserva la stanza e quindi riserva ancora il codice. **Chiudi lobby** la elimina definitivamente e rende il codice nuovamente disponibile. Anche la pulizia delle stanze scadute e il riavvio del processo eliminano le stanze in memoria. Riutilizzare un codice non rende valide le vecchie credenziali: una lobby ricreata ha nuove identità e token.

## Turni senza limite prefissato

Il quarto turno non conclude più automaticamente la partita. I sacerdoti sono scelti sul server per cicli casuali che comprendono tutti i partecipanti, una volta ciascuno; tra due cicli si evita di assegnare due turni consecutivi alla stessa persona. Non esistono timer. Ogni turno conserva indovinello, conferma del sacerdote, battesimo esclusivo ed espansione di tutti i giocatori. Le parole segrete restano private e non si ripetono. Il numero di turni non è prefissato; l’archivio di parole rimane finito e, se si esaurisce, il server segnala che non è possibile estrarre nuove parole.

Dopo il primo rito e la sua espansione completa, all’inizio di ogni nuovo turno compare all’organizzatore **Termina partita**. Una conferma apre il riepilogo e abilita gli export, mantenendo la lobby. Non si può concludere prima del primo rito, durante un indovinello, un battesimo o un’espansione incompleta. Si può annullare la conferma e continuare. Se nel frattempo il sacerdote genera la parola, il server rifiuta la conclusione fino al completamento del rito: nessun contributo viene saltato. **Chiudi lobby** mantiene invece il significato di interruzione definitiva per tutti, con cancellazione del dizionario dal server.

## Capienza della lobby

Il selettore accetta da **4 a 24**, includendo l’organizzatore, con valore iniziale 12 e pulsanti **+ / −**. L’anteprima iniziale mostra la distribuzione se la lobby viene riempita: per 4 giocatori sono 6 vocaboli a testa; per 5 sono 5 vocaboli a quattro persone e 4 a una; per 24 è un vocabolo a testa. I posti non ancora occupati hanno carte riservate, non visibili o confermabili dagli altri giocatori.

Tutti vedono posti occupati e capienza. Prima della chiusura degli ingressi soltanto l’organizzatore può modificare la capienza, rimuovere un altro partecipante, copiare il codice, condividere il link e confermare il gruppo. La capienza non può scendere sotto il numero dei partecipanti registrati. Cambiandola, le carte non confermate vengono riequilibrate fra i posti previsti; i vocaboli confermati restano assegnati ai propri autori. Per questo, dopo contributi già confermati, la distribuzione finale può differire dalla ripartizione teorica iniziale: non si spostano o cancellano parole definitive per ottenere un conteggio identico. Il selettore mostra allora quante conferme vengono conservate e quante parole restano da ripartire.

Ogni identità registrata occupa un posto, anche se offline. Le altre schede della stessa identità non occupano nuovi posti. A lobby piena un nuovo ingresso riceve esattamente **La lobby è al completo.**; gli accessi vengono verificati in sequenza sullo stato autorevole. Il recupero con ID e token rimane possibile a stanza piena.

Per chiudere gli ingressi servono almeno **quattro giocatori connessi**. Le parole da completare vengono distribuite fra i partecipanti registrati, inclusi quelli momentaneamente disconnessi che mantengono il proprio posto. Esempio: con 4 partecipanti su 10 posti e nessuna conferma precedente, chiudendo gli ingressi si assegnano 6 carte a testa. Se uno aveva già confermato una parola, la conserva e riceve soltanto il lavoro ancora da completare. I vocaboli non vengono riestratti.

La rimozione richiede conferma, libera un posto e annulla tutte le sessioni del partecipante. Le parole che ha già confermato rimangono nel dizionario con il suo nome; quelle non confermate tornano disponibili per la ripartizione. Non è un divieto permanente di accesso: finché ci sono posti e gli ingressi sono aperti, la persona può entrare di nuovo come nuova identità.

Da **Chiudi ingressi** o dal raggiungimento della fase **Lingua completata** non si possono più modificare nome/capienza, rimuovere partecipanti o accettare nuove identità. Soltanto le riconnessioni sono consentite. Tornando in lobby per una nuova partita si conservano codice, nome, capienza e partecipanti e vengono generati 24 nuovi vocaboli, subito disponibili.

## Nome della lingua e dizionario personale

BABILON resta il nome del gioco. Ogni stanza conserva sul server un proprio `languageName`, indipendente dalle altre lobby. Il campo **Come si chiamerà la vostra lingua?** è obbligatorio soltanto per creare una lobby: per entrare bastano nickname e codice. Il nome accetta da 1 a 40 caratteri (lettere, numeri, spazi, apostrofi e trattini). L’organizzatore può cambiarlo dalla lobby con **Salva nome**, finché gli ingressi sono aperti; durante la partita il server rifiuta ulteriori modifiche. Il nome viene conservato nelle riconnessioni e quando si torna in lobby per una nuova partita.

Il dizionario è disponibile durante tutte le fasi. I due pulsanti **Italiano → [nome lingua]** e **[nome lingua] → Italiano** invertono entrambe le colonne e ordinano alfabeticamente la colonna di sinistra. La preferenza è salvata nel browser con la chiave `babilon-dictionary-order`; non fa parte dello stato multiplayer e non modifica gli altri dispositivi. Le schede dello stesso profilo browser condividono la memoria locale: usa profili isolati per giocatori differenti. L’app non propaga cambiamenti di modalità via Socket.IO.

La ricerca è immediata, parziale e cerca contemporaneamente in entrambe le lingue, ignorando accenti e maiuscole. Il contatore indica i risultati e il totale. Aggiungere vocaboli non cambia né il filtro né l’ordine scelto: le nuove righe entrano nella posizione corretta. Su smartphone le colonne restano affiancate; nome, totale, ricerca, modalità e intestazioni rimangono visibili mentre scorre soltanto la lista.

A partita conclusa seleziona la direzione e scarica **PDF** o **CSV**, anche dal dizionario aperto. Il download comprende l’intero dizionario, anche se la ricerca è filtrata. Entrambi i formati riportano **IL GRANDE DIZIONARIO DI [NOME]**, **Creato dal popolo di Babilon.**, le intestazioni corrette e gli autori, con righe ordinate sulla prima colonna. Nel CSV le prime due righe contengono titolo e dedica; la terza contiene le intestazioni. Il parametro autenticato `?order=italian` o `?order=language` seleziona l’ordine; se omesso si usa l’italiano. I valori sconosciuti vengono rifiutati.

## Chiudere una lobby

Il pulsante **Chiudi lobby** è disponibile in qualsiasi fase al creatore e all’organizzatore attuale. Se la guida passa a un altro partecipante, il creatore mantiene il diritto di chiudere dopo la riconnessione. Il pulsante apre una conferma con **Annulla** e **Chiudi per tutti**: la chiusura interrompe la partita, elimina lo stato della stanza dal server e avvisa tutti i dispositivi, incluse più schede della stessa identità. Tutti tornano alla schermata iniziale e le sessioni della stanza vengono cancellate dal browser. Il codice viene liberato e può essere scelto per una nuova lobby, ma le credenziali precedenti non permettono di recuperare la partita chiusa; le altre lobby proseguono regolarmente. Le preferenze personali del dizionario restano salvate.

Esporta prima il dizionario se vuoi conservarlo. **Esci**, disponibile in lobby, scollega invece soltanto il tuo dispositivo e non chiude la stanza.

## Sessioni e disconnessioni

- Un ID pubblico e un token segreto casuale identificano ogni giocatore. Il token è salvato nel `localStorage` del browser e non viene trasmesso agli altri partecipanti.
- Socket.IO tenta automaticamente la riconnessione. Aggiornando la pagina si recupera la sessione **sullo stesso server**, senza perdere carte, traduzioni o ruoli.
- Più schede della stessa identità sono supportate: il giocatore è offline soltanto quando tutte le sue connessioni sono chiuse.
- L'organizzatore passa automaticamente al primo partecipante connesso se quello precedente si disconnette.
- Nella lobby l’organizzatore può rimuovere qualsiasi altro partecipante, connesso o offline, liberandone il posto. Durante la partita le identità vengono conservate: si attende il ritorno di chi deve tradurre, battezzare o contribuire, senza saltare automaticamente i suoi diritti. È quindi necessario che tutti completino o saltino l'espansione. Il pulsante di uscita è disponibile in lobby; durante la partita si può chiudere la scheda e rientrare dallo stesso browser.
- Le lobby senza nessun partecipante connesso vengono eliminate dopo 24 ore. Cancellare i dati del browser o cambiare browser perde il token: non è possibile impersonare un'identità usando soltanto il nickname.
- Lo stato risiede **nella memoria del processo Node**, senza database. Riavvii, sospensioni dell'hosting, crash o nuovi deploy cancellano le stanze. La riconnessione conserva lo stato solo finché quel processo rimane attivo. Usa **una sola istanza**, senza cluster o repliche: distribuire lo stato tra istanze richiederebbe un servizio condiviso.

## Caricare su GitHub

Il progetto contiene `.gitignore`: dipendenze, log e `.env` non vengono pubblicati. `package-lock.json` va incluso, insieme al font e alla sua licenza.

1. Accedi a [GitHub](https://github.com/) e crea un repository vuoto, ad esempio `babilon`, senza inizializzare README o `.gitignore` remoti.
2. Nel terminale, dalla cartella del progetto:

```sh
git init
git add .
git commit -m "Prima versione completa di BABILON"
git branch -M main
git remote add origin https://github.com/TUO-UTENTE/babilon.git
git push -u origin main
```

Sostituisci `TUO-UTENTE` con il tuo account. GitHub può richiedere l'autenticazione tramite credential manager, GitHub CLI o token personale; non inserire credenziali nei file del progetto. In alternativa usa GitHub Desktop e scegli **Add local repository**, poi **Publish repository**.

## Aggiornare una versione già caricata

L’archivio **BABILON-per-GitHub.zip** contiene soltanto i sorgenti e le risorse necessarie, senza `node_modules`. Estrailo e carica il contenuto nella radice del repository con **Add file → Upload files**, mantenendo `public/`, `data/`, `test/` e `scripts/` come cartelle. Conferma la sostituzione dei file omonimi. Non caricare lo ZIP come singolo file e non caricare `node_modules`.

Questa modifica estende il progetto completo esistente: serve caricare insieme frontend, backend, `game.js`, `public/dictionary.js`, `data/`, `package.json` e `package-lock.json`. Sostituire soltanto HTML o JavaScript del browser non aggiorna lo stato autorevole e rende i protocolli incompatibili. Se sul repository è presente una precedente versione ridotta a `server.js`, `package.json` e `public/`, carica tutti i file dello ZIP per riallinearli al progetto completo.

Su Render puoi mantenere **Build Command: `npm install`** oppure usare `npm ci` dopo aver caricato anche il `package-lock.json` aggiornato. **Start Command deve contenere soltanto `npm start`**. Avvia **Manual Deploy → Deploy latest commit** se il servizio non effettua deploy automatici. Il link rimane quello del servizio Render; GitHub Pages non esegue il backend multiplayer. Il deploy riavvia il processo e cancella le partite in corso: completa le sessioni ed esporta i dizionari prima di aggiornare.

## Pubblicare gratuitamente su Render

Crea un **Web Service Node**, non uno Static Site: Socket.IO richiede un server sempre raggiungibile. Frontend, socket ed esportazioni provengono dallo stesso servizio. Non devi inserire indirizzi o URL nel codice client.

### Con Blueprint

1. Carica il progetto su GitHub.
2. Accedi a [Render](https://render.com/), collega GitHub e scegli **New → Blueprint**.
3. Seleziona il repository e il branch `main`. Render legge `render.yaml` nella radice.
4. Verifica che il servizio `babilon` usi **Free**, poi avvia il deploy.
5. Apri l'URL HTTPS `https://…onrender.com` restituito da Render. Crea una lobby da quell'indirizzo e condividi il link: funziona anche tra reti diverse.

### Configurazione manuale

Da **New → Web Service**, collega il repository e imposta:

| Campo             | Valore                                   |
| ----------------- | ---------------------------------------- |
| Runtime           | Node                                     |
| Branch            | main                                     |
| Build Command     | `npm ci`                                 |
| Start Command     | `npm start`                              |
| Instance Type     | Free                                     |
| Health Check Path | `/health`                                |
| Environment       | `NODE_ENV=production`, `NODE_VERSION=22` |

Non impostare `PORT`: Render lo fornisce. Il server ascolta già su `0.0.0.0`. Seleziona una regione vicina ai giocatori. Mantieni una sola istanza. Non serve configurare CORS, un database, un servizio statico separato o API esterne.

Render assegna HTTPS e supporta le connessioni WebSocket. Il piano Free sospende un servizio dopo 15 minuti senza traffico HTTP o messaggi WebSocket; il primo accesso dopo la sospensione può richiedere attesa. Il piano ha quote e può subire riavvii. **Una sospensione o un riavvio perde le partite in memoria.** Evita deploy durante le partite. La configurazione gratuita è adatta alla prima versione e a sessioni di gioco; non offre persistenza durevole.

Riferimenti ufficiali: [Node/Express](https://render.com/docs/deploy-node-express-app), [Web Services](https://render.com/docs/web-services), [WebSocket](https://render.com/docs/websocket), [limiti del piano gratuito](https://render.com/docs/free). Condizioni consultate il 3 dicembre 2026: verifica il riepilogo Render prima di confermare la creazione del servizio.

## Test e verifica

`npm test` usa il test runner integrato di Node. La suite verifica:

- archivi sufficienti e senza duplicati;
- generazione dei 24 vocaboli alla creazione, carte riservate alla capienza, traduzioni immediate e assegnazioni stabili ai nuovi ingressi;
- conferma del gruppo parziale senza rigenerazione e conservazione delle parole/autori dopo cambi di capienza e rimozioni;
- separazione di lobby, creazione, lingua completata e partita, senza scelta anticipata dei sacerdoti o avvio automatico;
- pulsante di avvio bloccato fino a 24 conferme, rivalidazione dei duplicati, autorizzazioni e click simultanei;
- riconnessione in attesa e trasferimento del diritto di avvio al nuovo organizzatore;
- codici obbligatori da 3 a 20 caratteri, esempi numerici, maiuscole/minuscole, caratteri vietati, estremi di lunghezza e nessuna generazione alternativa;
- creazioni simultanee dello stesso codice, accesso in minuscolo, immutabilità, riutilizzo dopo chiusura e rifiuto delle vecchie sessioni;
- 26 turni con 24 partecipanti nel motore, cicli di sacerdoti distinti e conclusione manuale autorizzata solo tra riti completi;
- capienza obbligatoria da 4 a 24, modifica riservata all’organizzatore, limiti sui posti già occupati;
- accessi simultanei all’ultimo posto, rientro a lobby piena e posti riservati ai disconnessi;
- rimozione di un partecipante connesso con annullamento di tutte le sue sessioni, anche su più schede;
- avvio con quattro connessi e capienza non raggiunta, distribuzione sui partecipanti e blocco delle modifiche dopo l’avvio;
- nome obbligatorio, rinomina autorizzata solo prima dell’avvio, sincronizzazione e recupero;
- ordinamento bidirezionale, intestazioni invertite, ricerca senza accenti e inserimento ordinato;
- chiusura autorizzata in tutte le fasi, cancellazione definitiva, notifiche ai dispositivi e isolamento delle altre lobby;
- PDF e CSV in entrambe le direzioni, titolo personalizzato e righe CSV confrontate con l’ordine previsto;
- distribuzione equa dei 24 vocaboli con ogni numero di partecipanti da 4 a 24, vocaboli sacri, sacerdoti distinti e futuri nascosti;
- limiti di lobby, nickname, validazione, eventi non autorizzati, immutabilità e collisioni delle traduzioni;
- partita da 24 giocatori e 26 turni nel motore di gioco;
- partita completa attraverso vere connessioni Socket.IO, con quattro giocatori simulati, sei turni e un’altra lobby indipendente;
- isolamento della parola segreta, tentativi di accesso non autorizzati, conferme simultanee e un solo battesimo;
- disconnessione, cambio organizzatore, recupero con token e conservazione dello stato;
- completamento delle espansioni, fine partita e riavvio con gli stessi partecipanti;
- download PDF e CSV autenticati, controllo dell'intestazione PDF e del contenuto CSV, risposta HTTP e intestazioni di sicurezza.

Per una prova reale, usa quattro dispositivi o profili isolati. Controlla tutta la sequenza, attiva/disattiva la rete su un dispositivo e aggiorna la pagina. Su mobile verifica anche condivisione, tastiera e download: Safari può aprire il PDF nel proprio visualizzatore, da cui puoi salvarlo o condividerlo.

### Ripetere la verifica grafica automatizzata

La verifica browser è separata dai test del motore. Avvia un server temporaneo isolato e lo chiude alla fine:

```sh
npx playwright install chromium
npm run test:browser
```

Il test apre quattro contesti browser isolati, prova l’intera partita tramite i pulsanti, controlla il layout mobile da 320, 390 e 430 px, tablet da 768 px e desktop da 1440 px, con due colonne e controlli fissi, prova traduzioni immediate in lobby, conservazione delle bozze fra sezioni, navigazione anche nei dialoghi, movimento ridotto, codice manuale, rifiuto dei duplicati, accesso in minuscolo, link d’invito, attesa dopo la ventiquattresima parola, avvio manuale con celebrazione, sei turni e conclusione manuale, selettore e anteprima della capienza, rimozione, riaccesso e avvio a capienza parziale con 24 carte, verifica la sincronizzazione del nome, le preferenze indipendenti e il recupero dopo il refresh, prova la ricerca senza accenti e gli aggiornamenti in tempo reale, scarica PDF/CSV e chiude la lobby per tutti. Salva screenshot nella cartella temporanea del sistema. Puoi utilizzare Chrome già installato impostando `CHROME_PATH` al suo eseguibile; `TEST_URL` permette di scegliere un server già avviato; in quel caso il test non lo arresta alla fine. Non lanciare questo test contro stanze con persone reali: crea proprie lobby di prova.

La prima verifica locale è stata completata con Chrome headless, su desktop e viewport mobile; non sostituisce una prova fisica su iPhone/Safari o Android.

## Sicurezza e architettura

`game.js` gestisce lo stato autorevole e le transizioni. `server.js` valida gli eventi e genera uno stato personalizzato per ciascuna identità. Il segreto viene inviato solo al sacerdote durante l'indovinello, poi soltanto al battezzatore nel rito: non appare negli stati degli altri, negli HTML o negli archivi pubblici. Diventa pubblico dopo il battesimo. L'ordine futuro dei sacerdoti non viene mai incluso nei dati client.

Le parole sono in `data/`, fuori dalla cartella pubblica. Il server impone vincoli di fase, ruolo, unicità e lunghezza. I testi vengono validati e sottoposti a escape prima del rendering; non vengono eseguiti HTML o script degli utenti. Helmet imposta le intestazioni di sicurezza; il socket accetta connessioni browser dallo stesso host, limita il peso dei messaggi e applica un limite di eventi per connessione. Non usare il token come codice di invito: è una credenziale privata. Gli export richiedono il token nell'header Authorization e sono disponibili solo a partita conclusa. Il CSV protegge le celle da formule dei fogli di calcolo.

La partita non si affida ai dati salvati nel browser per selezionare parole, sacerdoti o fasi. La validazione delle risposte pronunciate a voce è affidata al sacerdote. Il prototipo non include moderazione, account o protezione distribuita dagli abusi; eventuali installazioni pubbliche su larga scala richiederanno limiti infrastrutturali aggiuntivi.

## File principali

```text
server.js                 Express, Socket.IO, export PDF/CSV
game.js                   Motore e proiezioni private dello stato
public/index.html         Struttura, regolamento e finestre di dialogo
public/style.css          Nuova interfaccia blu, responsive e animazioni
public/app.js             UI, socket, ripresa sessione, ricerca e download
public/dictionary.js      Ordinamento, ricerca e colonne condivisi con gli export
public/lobby-code.js      Validazione condivisa dei codici tra server e browser
public/favicon.svg        Simbolo minimale della nuova identità
public/assets/            Lilita One, Fredoka, Nunito, icone Lucide e licenze
data/initial.json         425 parole per i vocaboli iniziali
data/targets.json         1.352 parole da indovinare
data/Dictionary.ttf       Noto Sans per i PDF
data/FONT-LICENSE.txt     Licenza SIL Open Font License
test/                     Test di motore e integrazione
render.yaml               Blueprint Render Free
package-lock.json         Versioni riproducibili delle dipendenze
```

Il gioco non dipende da CDN o servizi grafici esterni: Lilita One, Fredoka, Nunito e le icone Lucide sono inclusi in `public/assets/`. Le licenze dei font sono in `LILITA-ONE-LICENSE.txt`, `FREDOKA-LICENSE.txt` e `NUNITO-LICENSE.txt` (SIL Open Font License); quella delle icone è in `LUCIDE-LICENSE.txt` (ISC/MIT). Il vecchio asset della ziggurat è stato rimosso e sostituito dal favicon minimale. Il PDF conserva Noto Sans, distribuito con SIL Open Font License 1.1 in `data/FONT-LICENSE.txt`, e usa la nuova identità e i colori blu. Il font comprende l’alfabeto latino esteso; alfabeti al di fuori della sua copertura possono non essere rappresentati nel PDF.
