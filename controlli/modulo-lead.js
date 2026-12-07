/*
 * MODULO LEAD PER LE LANDING DI DEPURATORITALIA (versione del 03/12/2026)
 *
 * Due modi di usarlo:
 *  1. una landing nuova: lo si include una volta prima della chiusura del
 *     body (un tag script con src="modulo-lead.js" e defer) e si mette sul
 *     form l'attributo data-modulo-lead (vedi esempio.html);
 *  2. una landing che ha gia' il suo modulo (passi, controlli, pagina di
 *     grazie), come le tre in pagine/: lo si incolla intero in un tag script
 *     e il suo invio chiama ModuloLead.invia({...}) al posto del suo fetch.
 *     Su quel form NON va data-modulo-lead (si manderebbe due volte).
 * In questo file non deve mai comparire la chiusura di un tag script ne'
 * l'apertura di un commento HTML: lo si incolla dentro la pagina.
 *
 * Cosa fa, all'invio del modulo:
 *  - controlla che il telefono sia un CELLULARE italiano (3xx...): il
 *    gestionale aggancia il lead all'appuntamento leggendo il cellulare;
 *  - crea un id NUOVO per ogni invio e scrive l'ora dell'invio (UTC);
 *  - prende gli UTM dall'indirizzo della pagina e, SOLO se la persona ha
 *    spuntato la casella facoltativa per Meta e Google, anche gclid, gbraid e
 *    wbraid (senza quel consenso la conversione non partirebbe comunque);
 *  - le domande in piu' del modulo (orario preferito, messaggio...) passano
 *    col prefisso «altro_» (orario -> altro_orario), fino a 30, tagliate a
 *    500 caratteri;
 *  - manda lo stesso modulo a DUE Catch Hook di Zapier, indipendenti:
 *    quello delle telefoniste (l'action del form, Zap A) e quello del
 *    gestionale (data-hook-gestionale, Zap B). Se il gestionale ha un
 *    problema, le telefoniste ricevono lo stesso;
 *  - in formato form (application/x-www-form-urlencoded: e' un'intestazione
 *    che non fa scattare il controllo CORS preventivo);
 *  - va alla pagina di grazie SOLO se lo Zap delle telefoniste ha risposto
 *    bene; se no mostra il messaggio d'errore col numero da chiamare.
 *
 * ATTENZIONE: un indirizzo di Zapier scritto male risponde «ok» al primo
 * invio, e uno Zap appena spento anche per qualche minuto. La pagina non lo
 * puo' vedere: ogni landing nuova (o action cambiata) si prova con un lead
 * «<test lead» che deve arrivare alle telefoniste e nel gestionale.
 *
 * Cosa NON fa: non salva niente nel browser (niente cookie, niente
 * localStorage), non carica script di altri, non contiene chiavi. La chiave
 * del gestionale sta solo in Zapier.
 */
(function (globale) {
  "use strict";

  var CLIC = ["gclid", "gbraid", "wbraid"];
  var UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  var PERSONA = ["nome", "cognome", "nome_completo", "email", "comune", "cap", "provincia"];
  var MAX_CLIC = 500;
  var MAX_ALTRO = 500;
  var MAX_ALTRI = 30;
  var MAX_UTM = 300;
  var ATTESA_MS = 15000;

  /** I parametri dell'indirizzo (?gclid=...&utm_source=...) come oggetto semplice. */
  function parametri(cerca) {
    var fuori = {};
    var testo = String(cerca || "").replace(/^\?/, "");
    if (!testo) return fuori;
    var pezzi = testo.split("&");
    for (var i = 0; i < pezzi.length; i++) {
      if (!pezzi[i]) continue;
      var uguale = pezzi[i].indexOf("=");
      var chiave = uguale < 0 ? pezzi[i] : pezzi[i].slice(0, uguale);
      var valore = uguale < 0 ? "" : pezzi[i].slice(uguale + 1);
      try {
        chiave = decodeURIComponent(chiave.replace(/\+/g, " "));
        valore = decodeURIComponent(valore.replace(/\+/g, " "));
      } catch (e) {
        continue;
      }
      if (!(chiave in fuori)) fuori[chiave] = valore;
    }
    return fuori;
  }

  /**
   * Il cellulare italiano ripulito (3471234567), o null se non e' un
   * cellulare. Si tiene solo cifre e «+»: un numero incollato dai Contatti ha
   * caratteri invisibili di direzione del testo.
   */
  function cellulare(valore) {
    var s = String(valore || "").replace(/[^\d+]/g, "");
    s = s.replace(/^(\+39|0039)/, "");
    return /^3\d{8,9}$/.test(s) ? s : null;
  }

  /** Un id diverso per ogni invio. randomUUID manca sui Safari vecchi e fuori da https. */
  function idInvio(c) {
    try {
      if (c && typeof c.randomUUID === "function") return c.randomUUID();
    } catch (e) {
      /* si passa alla strada sotto */
    }
    var b = new Uint8Array(16);
    if (c && typeof c.getRandomValues === "function") c.getRandomValues(b);
    else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = "";
    for (var j = 0; j < 16; j++) h += (b[j] < 16 ? "0" : "") + b[j].toString(16);
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  /**
   * Taglia a n caratteri senza spezzare un carattere doppio (un'emoji, nel
   * nome di un'inserzione): mezzo carattere fa fermare encodeURIComponent.
   */
  function taglia(s, n) {
    var t = s.slice(0, n);
    return /[\uD800-\uDBFF]$/.test(t) ? t.slice(0, -1) : t;
  }

  /** Il testo con ogni mezzo carattere rimasto solo (incollato) sostituito da «?» nel rombo. */
  function benFormato(v) {
    return String(v).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (m) {
      return m.length === 2 ? m : "�";
    });
  }

  /** Un valore dell'indirizzo buono da mandare: senza spazi dentro e non troppo lungo. */
  function pulito(v, max) {
    if (typeof v !== "string") return null;
    var s = v.trim();
    if (!s || s.length > max || /\s/.test(s)) return null;
    return s;
  }

  /**
   * IL CORPO DA MANDARE A ZAPIER (tutti testi). I nomi sono gia' quelli del
   * gestionale: nello Zap si mappano uno a uno, senza rinominare niente.
   *  campi: {nome, cognome, telefono, email, cap, ..., privacy: bool, piattaforme: bool}
   *  query: i parametri dell'indirizzo; adesso: Date; id: l'id dell'invio;
   *  pagina: indirizzo della pagina SENZA i parametri; referrer: da dove arriva.
   */
  function costruisciCorpo(o) {
    var campi = o.campi || {};
    var query = o.query || {};
    var corpo = { id_esterno: o.id, alla_fonte_il: o.adesso.toISOString() };
    for (var i = 0; i < PERSONA.length; i++) {
      var v = campi[PERSONA[i]];
      if (typeof v === "string" && v.trim()) corpo[PERSONA[i]] = v.trim();
    }
    corpo.telefono = cellulare(campi.telefono) || String(campi.telefono || "").trim();
    corpo.consenso_privacy = campi.privacy ? "1" : "0";
    corpo.consenso_piattaforme = campi.piattaforme ? "1" : "0";
    if (o.testoConsenso) corpo.consenso_testo = String(o.testoConsenso);
    if (campi.piattaforme) {
      for (var c = 0; c < CLIC.length; c++) {
        var clic = pulito(query[CLIC[c]], MAX_CLIC);
        if (clic) corpo[CLIC[c]] = clic;
      }
    }
    for (var u = 0; u < UTM.length; u++) {
      var utm = query[UTM[u]];
      if (typeof utm === "string" && utm.trim()) corpo[UTM[u]] = taglia(utm.trim(), MAX_UTM);
    }
    if (o.pagina) corpo.pagina_url = o.pagina;
    if (o.referrer) corpo.referrer = o.referrer;
    // Le domande in piu' della landing (orario preferito, messaggio...): passano
    // col prefisso «altro_», cosi' non prendono mai il posto di un campo che il
    // gestionale legge (un «id», un «phone», una «campagna» scritti dalla landing).
    var altri = o.altri || {};
    for (var k in altri) {
      if (Object.prototype.hasOwnProperty.call(altri, k) && RISERVATI.indexOf(k) < 0) corpo["altro_" + k] = altri[k];
    }
    return corpo;
  }

  /** I nomi che il pezzo scrive da se': una domanda in piu' con lo stesso nome si ignora. */
  var RISERVATI = ["id_esterno", "alla_fonte_il", "telefono", "canale", "sito_web", "consenso_privacy", "consenso_piattaforme", "consenso_testo", "consenso_marketing", "consenso_ad_user_data", "consenso_ad_personalization", "pagina_url", "referrer", "fbclid"]
    .concat(PERSONA, CLIC, UTM);

  /** Gli altri campi del modulo (non quelli letti qui, non file, tasti o password), come testo. */
  function altriCampi(modulo) {
    var fuori = {};
    var el = modulo.elements;
    var quanti = 0;
    if (!el || typeof el.length !== "number") return fuori;
    for (var i = 0; i < el.length && quanti < MAX_ALTRI; i++) {
      var c = el[i];
      if (!c || !c.name || RISERVATI.indexOf(c.name) >= 0) continue;
      var tipo = String(c.type || "").toLowerCase();
      if (/^(file|submit|button|reset|password|image)$/.test(tipo)) continue;
      var v;
      if (tipo === "checkbox") v = c.checked ? (c.value && c.value !== "on" ? c.value : "1") : "";
      else if (tipo === "radio") {
        if (!c.checked) continue;
        v = c.value;
      } else v = c.value;
      v = taglia(String(v == null ? "" : v).trim(), MAX_ALTRO);
      if (!v) continue;
      if (c.name in fuori) fuori[c.name] += ", " + v; // caselle multiple con lo stesso nome
      else {
        fuori[c.name] = v;
        quanti++;
      }
    }
    return fuori;
  }

  /** {chiave: valore} -> testo «form» (a=1&b=2), quello che il Catch Hook legge. */
  function comeForm(corpo) {
    var pezzi = [];
    for (var k in corpo) {
      if (Object.prototype.hasOwnProperty.call(corpo, k)) {
        pezzi.push(encodeURIComponent(benFormato(k)) + "=" + encodeURIComponent(benFormato(corpo[k])));
      }
    }
    return pezzi.join("&");
  }

  /** Solo l'origine di chi ci manda (https://www.google.com), mai l'indirizzo intero. */
  function soloOrigine(indirizzo) {
    var m = /^(https?:\/\/[^\/?#]+)/i.exec(String(indirizzo || ""));
    return m ? m[1] : "";
  }

  function valore(modulo, nome) {
    var el = modulo.elements[nome];
    return el && typeof el.value === "string" ? el.value : "";
  }

  function spuntata(modulo, nome) {
    var el = modulo.elements[nome];
    return !!(el && el.checked);
  }

  /** Un indirizzo di Catch Hook vero: https, di Zapier, non quello d'esempio. */
  function hookBuono(h) {
    return /^https:\/\/hooks\.zapier\.com\/hooks\/catch\//.test(h) && !/\/0000000\/|xxxxxxx/.test(h);
  }

  var FORM = "application/x-www-form-urlencoded";

  /** I campi che il gestionale legge, presi dal modulo per nome. */
  function campiDalModulo(modulo) {
    var campi = { privacy: spuntata(modulo, "consenso_privacy"), piattaforme: spuntata(modulo, "consenso_piattaforme") };
    for (var i = 0; i < PERSONA.length; i++) campi[PERSONA[i]] = valore(modulo, PERSONA[i]);
    campi.telefono = valore(modulo, "telefono");
    return campi;
  }

  /**
   * Una sola chiamata per indirizzo. keepalive (gestionale): la richiesta
   * finisce anche se intanto si apre la pagina di grazie. segnale
   * (telefoniste): per lasciar perdere dopo 15 secondi.
   */
  function manda(finestra, indirizzo, testo, keepalive, segnale) {
    var opzioni = { method: "POST", body: testo, headers: { "Content-Type": FORM } };
    if (keepalive) opzioni.keepalive = true;
    if (segnale) opzioni.signal = segnale;
    try {
      return finestra.fetch(indirizzo, opzioni);
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function aspetta(finestra, ms) {
    return new Promise(function (fatto) {
      finestra.setTimeout(fatto, ms);
    });
  }

  function niente() {}

  /**
   * L'INVIO AI DUE ZAP. Lo usa collega e lo chiamano le landing che hanno
   * gia' il loro modulo. Costruisce il corpo dal modulo e lo manda.
   *  o: {modulo, hookTelefoniste, hookGestionale, testoConsenso, extra, finestra}
   *  extra: altre risposte da aggiungere (la landing, la regione...): passano
   *  col prefisso altro_ come le domande del modulo.
   * La promessa si risolve quando le telefoniste hanno ricevuto (e il
   * gestionale ha avuto al massimo 3 secondi per finire). Si rifiuta se le
   * telefoniste non hanno ricevuto entro 15 secondi, o subito, senza mandare
   * niente, se gli indirizzi non vanno bene (errore «Modulo non collegato»).
   * I controlli sui campi (cellulare, privacy, trappola) li fa chi chiama.
   */
  function invia(o) {
    var finestra = o.finestra || globale;
    var telefoniste = o.hookTelefoniste || "";
    var gestionale = o.hookGestionale || "";
    if (!hookBuono(telefoniste) || !hookBuono(gestionale) || telefoniste === gestionale) {
      return Promise.reject(new Error("Modulo non collegato"));
    }
    // Qualunque errore nel preparare il corpo diventa un rifiuto: chi chiama ha
    // gia' spento il tasto e lo deve poter riaccendere col messaggio.
    var testo;
    try {
      var altri = altriCampi(o.modulo);
      var extra = o.extra || {};
      for (var k in extra) {
        if (!Object.prototype.hasOwnProperty.call(extra, k) || k in altri) continue;
        var v = taglia(String(extra[k] == null ? "" : extra[k]).trim(), MAX_ALTRO);
        if (v) altri[k] = v;
      }
      testo = comeForm(
        costruisciCorpo({
          campi: campiDalModulo(o.modulo),
          query: parametri(finestra.location.search),
          adesso: new Date(),
          id: idInvio(finestra.crypto),
          pagina: finestra.location.origin + finestra.location.pathname,
          referrer: soloOrigine(finestra.document && finestra.document.referrer),
          testoConsenso: o.testoConsenso || "",
          altri: altri,
        })
      );
    } catch (e) {
      return Promise.reject(e);
    }
    // Il gestionale: parte per primo e non si aspetta. Un suo errore non
    // ferma mai la persona ne' le telefoniste.
    var alGestionale = manda(finestra, gestionale, testo, true, null).then(niente, niente);
    var controllo = typeof finestra.AbortController === "function" ? new finestra.AbortController() : null;
    var timer = controllo
      ? finestra.setTimeout(function () {
          controllo.abort();
        }, ATTESA_MS)
      : null;
    return manda(finestra, telefoniste, testo, false, controllo ? controllo.signal : null).then(
      function (r) {
        if (timer) finestra.clearTimeout(timer);
        if (!r || !r.ok) throw new Error("risposta " + (r ? r.status : "vuota"));
        // Si lascia al gestionale al massimo 3 secondi per finire.
        return Promise.race([alGestionale, aspetta(finestra, 3000)]).then(niente);
      },
      function (e) {
        if (timer) finestra.clearTimeout(timer);
        throw e;
      }
    );
  }

  function collega(modulo, finestra) {
    // Lo script incluso due volte non deve agganciare due volte lo stesso modulo (doppi invii).
    if (modulo.getAttribute("data-collegato")) return;
    if (modulo.setAttribute) modulo.setAttribute("data-collegato", "1");
    // Zap A, le telefoniste: sta in action, cosi' senza JavaScript il modulo
    // arriva comunque a loro (solo coi campi scritti dalla persona).
    var hookTelefoniste = modulo.getAttribute("action") || "";
    // Zap B, il gestionale.
    var hookGestionale = modulo.getAttribute("data-hook-gestionale") || "";
    var grazie = modulo.getAttribute("data-grazie") || "";
    var aiuto = modulo.getAttribute("data-telefono-aiuto") || "";
    var testoConsenso = modulo.getAttribute("data-testo-consenso") || "";
    var tasto = modulo.querySelector("[type=submit]");
    var errore = modulo.querySelector("[data-errore]");
    var inVolo = false;

    function mostra(messaggio) {
      if (!errore) return;
      errore.textContent = messaggio;
      errore.hidden = !messaggio;
    }

    function sblocca() {
      inVolo = false;
      if (tasto) tasto.disabled = false;
    }

    // Tornando indietro dalla pagina di grazie il browser puo' ridare la
    // pagina com'era (bfcache), col tasto spento: si riaccende.
    if (typeof finestra.addEventListener === "function") {
      finestra.addEventListener("pageshow", function (e) {
        if (e && e.persisted) {
          sblocca();
          mostra("");
        }
      });
    }

    var telefono = modulo.elements.telefono;
    if (telefono && telefono.addEventListener) {
      telefono.addEventListener("input", function () {
        if (telefono.setCustomValidity) telefono.setCustomValidity("");
      });
    }

    modulo.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (inVolo) return;
      mostra("");
      if (telefono && !cellulare(telefono.value)) {
        var msg = "Scrivi un numero di cellulare italiano, per esempio 347 123 4567.";
        if (telefono.setCustomValidity && modulo.reportValidity) {
          telefono.setCustomValidity(msg);
          modulo.reportValidity();
        } else mostra(msg);
        return;
      }
      // Il campo trappola: lo riempiono solo i programmi che compilano tutto.
      if (valore(modulo, "sito_web")) {
        if (grazie) finestra.location.assign(grazie);
        return;
      }
      // Errori di montaggio: si vedono alla prima prova, e la pagina non manda niente.
      if (!telefono) {
        mostra("Modulo non collegato: manca il campo telefono (name=\"telefono\").");
        return;
      }
      if (!hookBuono(hookTelefoniste)) {
        mostra("Modulo non collegato: manca l'indirizzo di Zapier delle telefoniste (action del form).");
        return;
      }
      if (!hookBuono(hookGestionale) || hookGestionale === hookTelefoniste) {
        mostra("Modulo non collegato: manca l'indirizzo di Zapier del gestionale (data-hook-gestionale), diverso da quello delle telefoniste.");
        return;
      }
      inVolo = true;
      if (tasto) tasto.disabled = true;
      invia({
        modulo: modulo,
        hookTelefoniste: hookTelefoniste,
        hookGestionale: hookGestionale,
        testoConsenso: testoConsenso,
        finestra: finestra,
      }).then(
        function () {
          if (grazie) finestra.location.assign(grazie);
          else mostra("Grazie! Ti richiamiamo noi.");
        },
        function () {
          sblocca();
          mostra(
            "Non siamo riusciti a ricevere la richiesta. Riprova tra un momento" +
              (aiuto ? " oppure chiamaci al " + aiuto : "") +
              "."
          );
        }
      );
    });
  }

  var esportato = {
    parametri: parametri,
    cellulare: cellulare,
    idInvio: idInvio,
    costruisciCorpo: costruisciCorpo,
    comeForm: comeForm,
    soloOrigine: soloOrigine,
    collega: collega,
    invia: invia,
    hookBuono: hookBuono,
    altriCampi: altriCampi,
  };
  globale.ModuloLead = esportato;

  if (globale.document && typeof globale.fetch === "function") {
    var avvia = function () {
      var moduli = globale.document.querySelectorAll("form[data-modulo-lead]");
      for (var i = 0; i < moduli.length; i++) collega(moduli[i], globale);
    };
    if (globale.document.readyState === "loading") globale.document.addEventListener("DOMContentLoaded", avvia);
    else avvia();
  }
})(typeof window !== "undefined" ? window : this);
