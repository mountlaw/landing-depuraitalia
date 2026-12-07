// CONTROLLO DELLE LANDING, prima di ogni pubblicazione.
//
// Gira da solo su GitHub a ogni proposta di modifica e a ogni modifica su
// main (.github/workflows/pubblica.yml): se trova un problema la
// pubblicazione NON parte e qui sotto si legge perche'. Si lancia anche sul
// proprio computer:  node controlli/controlla.mjs
//
// Cosa controlla:
//  1. SU TUTTE LE PAGINE PUBBLICATE (landing, grazie, index, 404, altre):
//     niente pixel, tracciamenti o risorse da siti non ammessi, niente dati
//     salvati nel browser, niente chiavi del gestionale, script che si
//     leggono senza errori (un apostrofo dentro '...' blocca tutta la pagina).
//  2. SULLE LANDING: il modulo della richiesta intatto (lo script che manda
//     il contatto a Zapier, un solo form, i nomi dei campi che il gestionale
//     legge, la casella facoltativa mai spuntata, il campo trappola
//     nascosto), DI_CONFIG letto come lo legge il browser.
//  3. SOLO QUANDO UNA LANDING E' ONLINE (draft:false): niente da riempire
//     (testi in giallo, «da confermare», «da inserire»), i due indirizzi di
//     Zapier giusti e diversi, il video se la pagina ha il lettore.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const radice = join(dirname(fileURLToPath(import.meta.url)), "..");
const errori = [];
const avvisi = [];
const sbagliato = (pagina, cosa) => errori.push(`${pagina}: ${cosa}`);
// Gli a capo di Windows (CRLF) non contano.
const leggiTesto = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

// Lo script del modulo: si cambia solo d'accordo con chi gestisce il
// gestionale (Andrea Monti). Se cambia, cambia anche questa impronta.
const IMPRONTA_MODULO = "1a02eeee2b5bbe8fef39a1d062c0fdb27276a255cc4cc13f4334cd2d731aaf09";
const ZAPIER = /^https:\/\/hooks\.zapier\.com\/hooks\/catch\/\d+\/[A-Za-z0-9]+\/?$/;
const ID_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;

// Le pagine che si pubblicano ma non sono landing (nessun modulo).
const NON_LANDING = new Set(["thank-you.html", "index.html", "404.html"]);
const eVerificaDominio = (n) => /^google[0-9a-f]+\.html$/i.test(n);
const dichiarataNonLanding = (html) => /<meta\s+name="landing"\s+content="no"\s*\/?>/i.test(html);

// I siti da cui una pagina puo' caricare qualcosa (script, immagini, video,
// iframe, stili, caratteri, fetch). I collegamenti <a href> possono andare
// ovunque. Un sito nuovo si chiede prima ad Andrea.
const SITI_AMMESSI = new Set(["www.depuratoritalia.it", "depuratoritalia.it", "www.youtube-nocookie.com", "i.ytimg.com", "hooks.zapier.com"]);
const CARICATORE_GTM = "https://www.googletagmanager.com/gtm.js?id=";

// Tracciamenti noti, scritti in qualunque modo (anche come immagine o dentro uno script).
const TRACCIAMENTI = [
  "connect.facebook.net", "facebook.com/tr", "fbevents", "fbq(", "clarity.ms", "clarity(", "googletagmanager.com/gtag",
  "gtag('config'", 'gtag("config"', "GTM-", "google-analytics.com", "googleadservices.com", "doubleclick.net",
  "analytics.tiktok.com", "ttq.", "hotjar", "snap.licdn.com", "bat.bing.com", "fonts.googleapis.com", "fonts.gstatic.com",
  "_hsq", "mc.yandex",
];

// --- lo script del modulo ---
const modulo = leggiTesto(join(radice, "controlli", "modulo-lead.js"));
if (createHash("sha256").update(modulo).digest("hex") !== IMPRONTA_MODULO) {
  errori.push("controlli/modulo-lead.js e' stato cambiato: va rimesso com'era (lo script del modulo non si tocca).");
}
if (/<\/script|<!--/i.test(modulo)) errori.push("controlli/modulo-lead.js contiene una chiusura di script o un commento HTML.");
// La regola degli indirizzi di Zapier e' quella del modulo stesso (ModuloLead.hookBuono).
let hookBuonoDelModulo = () => true;
try {
  const finto = { document: { readyState: "loading", addEventListener() {}, querySelectorAll: () => [] } };
  finto.window = finto;
  vm.runInNewContext(modulo, finto, { timeout: 1000 });
  if (finto.ModuloLead && typeof finto.ModuloLead.hookBuono === "function") hookBuonoDelModulo = finto.ModuloLead.hookBuono;
} catch {
  /* se non si carica qui, resta la regola ZAPIER */
}
const hookOk = (h) => typeof h === "string" && ZAPIER.test(h) && hookBuonoDelModulo(h);
const normaHook = (h) => String(h ?? "").trim().replace(/\/+$/, "").toLowerCase();

/** Gli script in linea (senza src), con la riga dove cominciano. */
function scriptInLinea(html) {
  const fuori = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\ssrc\s*=/.test(m[1])) continue;
    fuori.push({ attr: m[1], codice: m[2], riga: html.slice(0, m.index).split("\n").length, indice: m.index });
  }
  return fuori;
}

/** Il testo visibile: senza script, stili, commenti e la barra della bozza. */
function corpoVisibile(html) {
  const corpo = html.split(/<body[^>]*>/i)[1] ?? "";
  return corpo
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<div class="draftbar">[\s\S]*?<\/div>/i, "");
}
const testo = (s) => s.replace(/<[^>]+>/g, " ").replace(/<[^>]*$/, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** Controlli che valgono per OGNI pagina pubblicata. */
function controllaPrivacy(nome, html, inizioModulo, fineModulo, ammessiInPiu = new Set()) {
  // Fuori dallo script del modulo (che nei commenti dice cosa NON fa).
  const fuori = inizioModulo >= 0 ? html.slice(0, inizioModulo) + html.slice(fineModulo) : html;
  for (const vietato of ["sessionStorage", "localStorage", "indexedDB", "document.cookie", "navigator.sendBeacon", "XMLHttpRequest", "new Image("]) {
    if (fuori.includes(vietato)) sbagliato(nome, `c'e' «${vietato}»: la pagina non salva niente nel browser e non manda dati per altre strade.`);
  }
  for (const traccia of TRACCIAMENTI) {
    if (fuori.includes(traccia)) sbagliato(nome, `c'e' «${traccia}»: niente pixel ne' tracciamenti senza il banner dei cookie e l'ok di Andrea.`);
  }
  // Ogni indirizzo assoluto fuori da un <a href>: solo dai siti ammessi.
  for (const m of fuori.matchAll(/\b(https?):\/\/([a-z0-9.-]+\.[a-z]{2,})([^\s"'<>)\\]*)/gi)) {
    const prima = fuori.slice(Math.max(0, m.index - 300), m.index);
    if (/<a\b[^>]*\shref\s*=\s*["']?$/i.test(prima)) continue; // un collegamento: puo' andare ovunque
    if (/<link\b[^>]*rel=["']?canonical["']?[^>]*href=["']?$/i.test(prima)) continue;
    const host = m[2].toLowerCase();
    if (host === "www.w3.org") continue; // gli xmlns degli SVG
    if (m[0].startsWith(CARICATORE_GTM)) continue; // il caricatore del Tag Manager: parte solo con gtmId, che resta vuoto
    if (m[1].toLowerCase() === "http") {
      sbagliato(nome, `indirizzo non sicuro (http://) «${m[0].slice(0, 60)}»: solo https.`);
      continue;
    }
    if (!SITI_AMMESSI.has(host) && !ammessiInPiu.has(m[0].replace(/\/$/, ""))) {
      sbagliato(nome, `carica qualcosa da «${host}»: i siti ammessi sono ${[...SITI_AMMESSI].join(", ")}. Un sito nuovo si chiede prima ad Andrea.`);
    }
  }
  // Le chiavi del gestionale non vanno mai in una pagina.
  if (/\blk_[A-Za-z0-9_-]{16,}/.test(html)) sbagliato(nome, "c'e' una chiave del gestionale (lk_...): va tolta subito e detto ad Andrea, che la revoca.");
  if (/\/api\/ingresso/.test(fuori)) sbagliato(nome, "c'e' un indirizzo del gestionale (/api/ingresso): le pagine mandano solo a Zapier.");
  // Gli script devono leggersi: un apostrofo dentro '...' o una virgola mancante bloccano tutta la pagina.
  for (const s of scriptInLinea(html)) {
    const tipo = (/\stype\s*=\s*["']?([^"'\s>]+)/i.exec(s.attr)?.[1] ?? "").toLowerCase();
    if (tipo === "application/ld+json") {
      try {
        JSON.parse(s.codice);
      } catch (e) {
        sbagliato(nome, `riga ${s.riga}: il JSON-LD non si legge (${e.message}).`);
      }
      continue;
    }
    if (tipo && tipo !== "text/javascript") continue;
    try {
      new vm.Script(s.codice, { filename: nome });
    } catch (e) {
      sbagliato(nome, `lo script che comincia alla riga ${s.riga} ha un errore (${e.message}): di solito un apostrofo dentro '...' (si scrive \\', per esempio l\\'acqua) o una virgola mancante fra due voci di DI_CONFIG.`);
    }
  }
}

/** Legge DI_CONFIG come lo legge il browser. */
function leggiConfigurazione(nome, html) {
  const blocchi = scriptInLinea(html).filter((s) => /window\.DI_CONFIG\s*=(?!=)/.test(s.codice));
  if (blocchi.length !== 1) {
    sbagliato(nome, blocchi.length ? "window.DI_CONFIG e' scritto in piu' script: deve essercene uno solo." : "non trovo window.DI_CONFIG.");
    return null;
  }
  try {
    const finto = { window: {} };
    vm.runInNewContext(blocchi[0].codice, finto, { timeout: 1000 });
    const C = finto.window.DI_CONFIG;
    if (!C || typeof C !== "object") throw new Error("non e' un oggetto");
    return { C, indice: blocchi[0].indice };
  } catch (e) {
    sbagliato(nome, `DI_CONFIG non si legge (${e.message}): controlla virgole e apostrofi.`);
    return null;
  }
}

const varianti = new Map();

function controllaLanding(nome, html) {
  const inizio = html.indexOf("<script data-modulo-lead-js>");
  const fine = inizio >= 0 ? html.indexOf("</script>", inizio) : -1;
  const cfg = leggiConfigurazione(nome, html);
  const C = cfg?.C ?? {};
  // Il video e il file dei posti possono stare su un sito https a scelta.
  const ammessi = new Set(
    ["vslMp4", "vslVtt", "slotsFeedUrl"].map((k) => (typeof C[k] === "string" ? C[k].replace(/\/$/, "") : "")).filter((v) => /^https:\/\//.test(v)),
  );
  controllaPrivacy(nome, html, inizio, fine, ammessi);

  // --- lo script del modulo ---
  if (inizio < 0) {
    sbagliato(nome, "manca lo script del modulo (<script data-modulo-lead-js>).");
  } else {
    if (html.slice(inizio + "<script data-modulo-lead-js>".length, fine) !== "\n" + modulo) {
      sbagliato(nome, "lo script del modulo (<script data-modulo-lead-js>) e' stato cambiato: va rimesso uguale a controlli/modulo-lead.js.");
    }
    if (cfg && inizio > cfg.indice) sbagliato(nome, "lo script del modulo deve stare prima di window.DI_CONFIG.");
    if (html.indexOf("<script data-modulo-lead-js>", inizio + 1) >= 0) sbagliato(nome, "lo script del modulo c'e' due volte.");
  }
  const fuori = inizio >= 0 ? html.slice(0, inizio) + html.slice(fine) : html;
  for (const vietato of ["application/json", "leadEndpoint", 'name="website"', 'name="privacy"']) {
    if (fuori.includes(vietato)) sbagliato(nome, `c'e' «${vietato}»: il modulo si manda solo con ML.invia, coi nomi dei campi del gestionale.`);
  }

  // --- il modulo: uno solo ---
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  if (forms.length !== 1) {
    sbagliato(nome, forms.length ? `ci sono ${forms.length} moduli <form>: ce ne deve essere uno solo, quello della richiesta.` : 'manca il modulo <form id="richiesta">.');
  }
  const form = forms[0] ?? "";
  const apertura = /<form\b[^>]*>/i.exec(form)?.[0] ?? "";
  const campo = (n) => new RegExp(`<input[^>]*\\sname="${n}"[^>]*>`).exec(form)?.[0] ?? "";
  if (form) {
    if (!/\sid="richiesta"/.test(apertura)) sbagliato(nome, 'il modulo deve avere id="richiesta".');
    if (/data-modulo-lead/.test(apertura)) sbagliato(nome, "il modulo non deve avere data-modulo-lead (manderebbe due volte).");
    if (/\saction\s*=/.test(apertura)) sbagliato(nome, "il modulo non deve avere action: lo manda solo lo script, a Zapier.");
    for (const n of ["nome", "telefono", "consenso_privacy", "consenso_piattaforme", "sito_web"]) {
      if (!campo(n)) sbagliato(nome, `nel modulo manca il campo name="${n}" (il gestionale legge quel nome).`);
    }
    const trappola = campo("sito_web");
    if (trappola && !(/class="(?:[^"]*\s)?hp(?:\s[^"]*)?"/.test(trappola) && /tabindex="-1"/.test(trappola))) {
      sbagliato(nome, 'il campo trappola name="sito_web" deve restare nascosto (class="hp" e tabindex="-1").');
    }
    if (trappola && /type="hidden"/.test(trappola)) sbagliato(nome, 'il campo trappola non e\' type="hidden": si nasconde col CSS .hp.');
    if (!/\.hp\s*\{[^}]*position\s*:\s*absolute[^}]*\}/.test(html)) {
      sbagliato(nome, "manca la regola CSS .hp{position:absolute;left:-9999px} che nasconde il campo trappola: senza, chi ci scrive va al grazie e il contatto non parte.");
    }
    if (/\schecked|\srequired/.test(campo("consenso_piattaforme"))) {
      sbagliato(nome, "la casella facoltativa per Google e Meta non puo' essere gia' spuntata ne' obbligatoria.");
    }
    if (!/<select\b[^>]*\sname="provincia"/.test(form)) sbagliato(nome, 'nel modulo manca <select name="provincia">.');
    if (!/<button\b[^>]*type="submit"|<input\b[^>]*type="submit"/.test(form)) sbagliato(nome, 'nel modulo manca il tasto d\'invio (type="submit").');
    // Lo script della pagina deve agganciare proprio questo modulo.
    const classi = (/\sclass="([^"]*)"/.exec(apertura)?.[1] ?? "").split(/\s+/);
    const agganciaClasse = /form\.leadform/.test(fuori);
    const agganciaId = /#richiesta|getElementById\(\s*['"]richiesta['"]\s*\)/.test(fuori);
    if (agganciaClasse && !classi.includes("leadform")) sbagliato(nome, "lo script della pagina aggancia form.leadform: il modulo deve avere la classe leadform.");
    if (!agganciaClasse && !agganciaId) sbagliato(nome, "lo script della pagina non aggancia il modulo (#richiesta o form.leadform).");
    // I pezzi del form che lo script della pagina usa: se mancano, il modulo non va avanti o non dice gli errori.
    const classiNelForm = [...form.matchAll(/\sclass="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
    const ha = (c) => classiNelForm.some((cl) => cl.includes(c));
    if (/\$\$\(\s*'\.step'\s*,\s*f\s*\)/.test(fuori)) {
      if (!ha("step")) sbagliato(nome, "lo script della pagina va avanti a passi (.step) ma nel modulo non ci sono passi con la classe step.");
      else if (!classiNelForm.some((cl) => cl.includes("step") && cl.includes("on"))) sbagliato(nome, 'il primo passo del modulo deve avere le classi "step on" (se no non si vede).');
    }
    if (/\$\(\s*'\.err'\s*,\s*(f|steps\[i\])\s*\)/.test(fuori) && !ha("err")) {
      sbagliato(nome, 'nel modulo manca il riquadro dei messaggi (class="err"): senza, gli errori non si vedono o l\'invio si blocca.');
    }
    if (!/addEventListener\(\s*['"]submit['"]/.test(fuori) || !/preventDefault\(\)/.test(fuori)) {
      sbagliato(nome, "lo script della pagina deve gestire l'invio (addEventListener('submit') con preventDefault()).");
    }
  }
  if (!/ML\.invia\(\{modulo:f,hookTelefoniste:C\.hookTelefoniste,hookGestionale:C\.hookGestionale,testoConsenso:C\.testoConsenso/.test(fuori)) {
    sbagliato(nome, "l'invio non passa piu' da ML.invia con i due indirizzi di Zapier della configurazione.");
  }
  if (!/ML\.cellulare\(d\.get\('telefono'\)\)/.test(fuori)) sbagliato(nome, "manca il controllo del cellulare (ML.cellulare).");
  // Nessuno sostituisce ModuloLead e nessuno manda il modulo per altre strade.
  const senzaAlias = fuori.replace(/\bML\s*=\s*window\.ModuloLead\b/g, "");
  if (/\b(ModuloLead|ML)\s*(\.\s*\w+\s*)?=(?!=)/.test(senzaAlias) || /Object\.(assign|defineProperty)\s*\(\s*(window\.)?(ModuloLead|ML)\b/.test(fuori)) {
    sbagliato(nome, "ModuloLead (o ML) viene cambiato dalla pagina: non si tocca.");
  }
  const fetchTutti = (fuori.match(/\bfetch\s*\(/g) ?? []).length;
  const fetchPosti = (fuori.match(/\bfetch\s*\(\s*C\.slotsFeedUrl\s*\)/g) ?? []).length;
  if (fetchTutti > fetchPosti) sbagliato(nome, "c'e' un fetch(...) in piu': la pagina manda il modulo solo con ML.invia.");
  if (/\.submit\s*\(\s*\)/.test(fuori)) sbagliato(nome, "c'e' un .submit(): la pagina manda il modulo solo con ML.invia.");

  // --- la configurazione ---
  if (!cfg) return;
  if (typeof C.draft !== "boolean") sbagliato(nome, "in DI_CONFIG draft deve essere true o false (senza apici).");
  if (typeof C.variant !== "string" || !/^[a-z0-9-]{2,40}$/.test(C.variant)) {
    sbagliato(nome, "in DI_CONFIG variant e' il nome della landing: lettere minuscole, numeri e trattini (per esempio 'promo-natale').");
  } else if (!nome.startsWith("modello/")) {
    varianti.set(C.variant, [...(varianti.get(C.variant) ?? []), nome]);
  }
  if (C.gtmId !== "") sbagliato(nome, "gtmId deve restare '' (Tag Manager spento finche' non c'e' il banner dei cookie e l'ok di Andrea).");
  if (typeof C.testoConsenso !== "string" || !C.testoConsenso.trim()) sbagliato(nome, "in DI_CONFIG manca testoConsenso.");
  if (C.thankYouUrl !== "thank-you.html") sbagliato(nome, "thankYouUrl deve restare 'thank-you.html'.");
  if (typeof C.hookTelefoniste !== "string" || typeof C.hookGestionale !== "string") {
    sbagliato(nome, "in DI_CONFIG hookTelefoniste e hookGestionale devono esserci (anche vuoti: '').");
  }
  for (const k of ["vslMp4", "vslVtt", "slotsFeedUrl"]) {
    const v = C[k];
    if (typeof v === "string" && v && !/^https:\/\//.test(v)) {
      if (/^[a-z]+:/i.test(v) || v.includes("..") || !existsSync(join(radice, v.replace(/^\.?\//, "")))) {
        sbagliato(nome, `${k}: '${v}' non c'e' nell'archivio (si mette il percorso di un file dell'archivio, per esempio 'media/video.mp4', o un indirizzo https completo).`);
      }
    }
  }
  if (typeof C.vslYoutube === "string" && C.vslYoutube && !ID_YOUTUBE.test(C.vslYoutube)) {
    sbagliato(nome, "vslYoutube vuole solo l'ID del video (11 caratteri, per esempio dQw4w9WgXcQ), non l'indirizzo intero.");
  }
  if (C.videos && typeof C.videos === "object") {
    for (const [k, v] of Object.entries(C.videos)) {
      if (typeof v === "string" && v && !ID_YOUTUBE.test(v)) sbagliato(nome, `videos.${k} vuole solo l'ID YouTube (11 caratteri), non l'indirizzo intero.`);
    }
  }

  // --- solo online ---
  if (C.draft === false) {
    if (nome.startsWith("modello/")) sbagliato(nome, "il modello resta in bozza: si copia nella cartella principale e si mette online la copia.");
    if (!hookOk(C.hookTelefoniste)) sbagliato(nome, "online serve hookTelefoniste: l'indirizzo «Catch Hook» dello Zap A di Zapier (https://hooks.zapier.com/hooks/catch/.../.../).");
    if (!hookOk(C.hookGestionale)) sbagliato(nome, "online serve hookGestionale: l'indirizzo «Catch Hook» dello Zap B di Zapier.");
    if (C.hookTelefoniste && normaHook(C.hookTelefoniste) === normaHook(C.hookGestionale)) {
      sbagliato(nome, "hookTelefoniste e hookGestionale devono essere due indirizzi diversi (due Zap diversi).");
    }
    const visibile = corpoVisibile(html);
    for (const m of visibile.matchAll(/class="([^"]*)"/g)) {
      if (!m[1].split(/\s+/).includes("v")) continue;
      const dopo = testo(visibile.slice(m.index, m.index + 400).replace(/^[^>]*>/, ""));
      sbagliato(nome, `testo ancora in giallo (class="v"): va scritto il testo confermato e tolta la classe. Comincia con «${dopo.slice(0, 80)}»`);
    }
    const testa = testo((html.split(/<body[^>]*>/i)[0] ?? "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, ""));
    const meta = [...(html.split(/<body[^>]*>/i)[0] ?? "").matchAll(/<meta[^>]*\scontent="([^"]*)"/gi)].map((m) => m[1]).join(" ");
    const alt = [...visibile.matchAll(/\salt="([^"]*)"/g)].map((m) => m[1]).join(" ");
    const t = `${testo(visibile)} ${testa} ${meta} ${alt}`.toLowerCase();
    for (const frase of ["da confermare", "da inserire"]) {
      if (t.includes(frase)) sbagliato(nome, `nel testo (o nel titolo, nella descrizione, in un alt) c'e' ancora «${frase}».`);
    }
    if (/<[^>]*\sdata-vsl[\s>]/.test(visibile) && !C.vslMp4 && !C.vslYoutube) {
      sbagliato(nome, "online una pagina col lettore video (data-vsl) ha bisogno del video: vslMp4 o vslYoutube in DI_CONFIG.");
    }
  } else if (C.draft === true && !nome.startsWith("modello/")) {
    const collegata = C.hookTelefoniste || C.hookGestionale;
    avvisi.push(
      `${nome}: e' in BOZZA (draft:true)${collegata ? ", ma con gli indirizzi di Zapier: MANDA CONTATTI VERI (le prove solo col nome che comincia con «<test lead»)" : ": il modulo non manda niente"}.`,
    );
  }
}

// --- tutte le pagine ---
const tutteLeHtml = readdirSync(radice).filter((n) => n.endsWith(".html")).sort();
const modello = existsSync(join(radice, "modello", "landing-modello.html")) ? ["modello/landing-modello.html"] : [];
let landing = 0;
for (const nome of [...tutteLeHtml, ...modello]) {
  const html = leggiTesto(join(radice, nome));
  if (NON_LANDING.has(nome) || eVerificaDominio(nome) || dichiarataNonLanding(html)) {
    controllaPrivacy(nome, html, -1, -1);
    if (/<form\b/i.test(html) || /window\.DI_CONFIG/.test(html)) {
      sbagliato(nome, 'questa pagina non e\' una landing ma ha un modulo o DI_CONFIG: o si toglie, o diventa una landing (senza <meta name="landing" content="no">).');
    }
  } else {
    controllaLanding(nome, html);
    if (!nome.startsWith("modello/")) landing += 1;
  }
}
if (landing === 0) errori.push("non c'e' nessuna landing (.html nella cartella principale).");
if (!existsSync(join(radice, "thank-you.html"))) errori.push("manca thank-you.html (la pagina dopo l'invio).");
for (const [v, pagine] of varianti) {
  if (pagine.length > 1) errori.push(`variant:'${v}' e' uguale in ${pagine.join(", ")}: ogni landing ha il suo nome, se no nel gestionale non si distinguono.`);
}

// L'archivio e' pubblico: le chiavi del gestionale non vanno in nessun file.
function tuttiIFile(cartella) {
  return readdirSync(cartella).flatMap((n) => {
    if (n === ".git" || n === "node_modules" || n === "_sito") return [];
    const p = join(cartella, n);
    return statSync(p).isDirectory() ? tuttiIFile(p) : [p];
  });
}
for (const p of tuttiIFile(radice)) {
  if (statSync(p).size > 5_000_000 || !/\.(html|js|mjs|json|md|txt|yml|yaml|css|csv|vtt)$/i.test(p)) continue;
  if (/\blk_[A-Za-z0-9_-]{16,}/.test(readFileSync(p, "utf8"))) {
    errori.push(`${relative(radice, p)}: c'e' una chiave del gestionale (lk_...). L'archivio e' pubblico: va detto subito ad Andrea, che la revoca.`);
  }
}

for (const a of avvisi) console.log(`Avviso: ${a}`);
if (errori.length) {
  console.error(`\nNON SI PUBBLICA. Da sistemare (${[...new Set(errori)].length}):\n- ${[...new Set(errori)].join("\n- ")}`);
  process.exit(1);
}
console.log("\nTutto a posto: si pubblica.");
