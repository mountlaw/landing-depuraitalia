# Landing Depuratori Italia

> **Questo archivio è PUBBLICO.** Chiunque vede tutto: file, storia e
> messaggi delle modifiche. Qui dentro non vanno mai chiavi del gestionale
> (`lk_...`), password, token o indirizzi `/api/ingresso`, nemmeno per prova o
> in un commento. Se ci finisce una chiave, ditelo subito ad Andrea: va
> revocata e rifatta. Cancellarla dal file non basta.

Le landing delle campagne Meta e Google di Depuratori Italia, più la pagina di
ringraziamento.

| Pagina | File | Indirizzo |
|---|---|---|
| La formula | `formula.html` | https://analisi.depuraitalia.it/formula |
| L'analisi dell'acqua | `analisi.html` | https://analisi.depuraitalia.it/analisi |
| Il video | `video.html` | https://analisi.depuraitalia.it/video |
| Grazie (dopo l'invio) | `thank-you.html` | https://analisi.depuraitalia.it/thank-you |

La radice e le pagine che non esistono rimandano a www.depuratoritalia.it.

## Accesso

- Ogni persona dell'agenzia usa il **proprio account GitHub**, con la verifica
  in due passaggi. Manda il suo nome utente ad Andrea, che la invita come
  collaboratrice e la toglie a fine incarico.
- Mai account condivisi, mai l'account di Andrea.
- Zapier ha un accesso a parte (l'account di Idea Casa).

## Come si modifica

Il ramo `main` è quello online e non si scrive direttamente.

1. Si modifica un file: dal sito di GitHub con la matita, oppure con un ramo
   proprio.
2. Si salva come **proposta di modifica** (pull request): «Commit changes» →
   «Create a new branch…» → «Propose changes» → «Create pull request».
3. Parte il **controllo automatico**:
   - spunta verde: si preme **Merge** e in un paio di minuti la pagina è
     online;
   - X rossa: aprendola si legge cosa sistemare. Finché c'è la X la modifica
     non entra, e online resta la pagina di prima.
4. Le modifiche a `controlli/`, `.github/` e `modello/` aspettano anche
   l'approvazione di Andrea.

Lo stesso controllo si lancia sul proprio computer con
`node controlli/controlla.mjs` (Node 18 o più recente).

**Attenzione agli apostrofi.** Dentro gli script e in `DI_CONFIG` i testi
stanno fra apici `'...'`: un apostrofo si scrive `\'` (`l\'acqua`) e ogni
voce di `DI_CONFIG` finisce con una virgola. Un errore qui blocca tutta la
pagina; il controllo lo trova e dice la riga.

## Landing nuove

Ogni file `.html` nella cartella principale è una landing e si apre col suo
nome (`promo-natale.html` diventa `/promo-natale`). Fanno eccezione
`thank-you.html`, `index.html`, `404.html`, i file di verifica di Google
(`google….html`) e le pagine che dichiarano nell'head
`<meta name="landing" content="no">` (per esempio una pagina informativa
senza modulo).

Per farne una nuova:
1. si copia `modello/landing-modello.html` (o una delle tre) nella cartella
   principale, con un nome breve in minuscolo, senza spazi né accenti;
2. in `DI_CONFIG.variant` si scrive quel nome: arriva nel gestionale e nel
   foglio come «landing». Due landing non possono avere lo stesso nome;
3. testi, immagini, sezioni e grafica sono liberi; restano uguali le cose di
   «Cosa non si tocca»;
4. si usano gli stessi due indirizzi di Zapier delle altre landing: nessuno
   Zap nuovo;
5. si porta online come spiegato sotto, dopo la prova vera.

**Immagini, video e altri file** si mettono nell'archivio, per esempio in
`media/`, e vengono pubblicati insieme alle pagine. Non vengono pubblicati
`controlli/`, `modello/`, `.github/` e i file `.md`. Ogni risorsa si carica
dall'archivio stesso o da questi siti: www.depuratoritalia.it,
www.youtube-nocookie.com, i.ytimg.com. Un sito nuovo (caratteri, video,
immagini) si chiede prima ad Andrea. I collegamenti `<a href>` invece possono
puntare ovunque.

## Cosa non si tocca

Il modulo della richiesta manda il contatto a Zapier, e da lì al gestionale e
al foglio delle telefoniste. Il controllo blocca la pubblicazione se cambia
una di queste cose:

- **Lo script del modulo.** `<script data-modulo-lead-js>` resta identico a
  `controlli/modulo-lead.js`, sta prima di `window.DI_CONFIG` e c'è una
  volta sola. Nessuno script della pagina lo sostituisce o lo cambia.
- **Il form.** Ce n'è **uno solo**: `<form id="richiesta">`, senza `action`.
  Nelle tre landing ha la classe `leadform`, che il loro script usa per
  agganciarlo. Ha un tasto `type="submit"` e contiene i campi con questi nomi:
  - `provincia` (una `<select>`, valori = sigle come MI);
  - `nome`;
  - `telefono` (solo cellulari);
  - `consenso_privacy`;
  - `consenso_piattaforme`;
  - il campo trappola `sito_web` con `class="hp"` e `tabindex="-1"`, nascosto
    dalla regola CSS `.hp{position:absolute;left:-9999px}`, mai
    `type="hidden"`.
- **La casella facoltativa per Google e Meta** (`consenso_piattaforme`): mai
  spuntata in partenza, mai obbligatoria.
- **L'invio.** Si manda solo con `ML.invia({modulo:f,hookTelefoniste:C.hookTelefoniste,hookGestionale:C.hookGestionale,testoConsenso:C.testoConsenso,...})`
  e il controllo del cellulare `ML.cellulare(d.get('telefono'))`. Niente altri
  `fetch`, `XMLHttpRequest`, `sendBeacon` o `.submit()`.
- **`DI_CONFIG`.** Restano `thankYouUrl:'thank-you.html'`, `gtmId:''` e
  `testoConsenso`; `draft` è `true` o `false` senza apici.
- **Su ogni pagina, compresa quella di grazie:**
  - niente pixel, Tag Manager, Clarity, gtag, Hotjar, TikTok o Google Fonts;
  - niente salvato nel browser (cookie, localStorage, sessionStorage);
  - tutto questo finché non c'è il banner dei cookie e l'ok di Andrea.

Se cambia il testo di una casella del consenso (lo decide Andrea con
l'avvocato), cambia anche `testoConsenso`, per esempio `'v2 2027-01'`: nel
gestionale resta scritto quale testo ha visto ogni persona.

## Dove si cambiano le cose

- **Telefono**:
  - il numero scritto nella pagina: in alto e in fondo in formula e analisi,
    in fondo in video;
  - tutti i link `href="tel:+39…"` (senza spazi, con +39);
  - `phone` in `DI_CONFIG`;
  - in `thank-you.html`, il testo e il link.
- **Zone e province**: nello script di ogni pagina l'elenco `R`, con regioni e
  province, e il testo predefinito «Lombardia, Piemonte ed Emilia-Romagna».
- **Posti al mese per provincia**: `slotsPerProvince` in `DI_CONFIG`. Il
  numero dei posti rimasti compare online solo con un file vero in
  `slotsFeedUrl`, in JSON come `{"MI":7,"BO":0}`.
- **Il video della pagina video**:
  - `vslYoutube` con **solo l'ID** del video (11 caratteri, per esempio
    `dQw4w9WgXcQ`), oppure `vslMp4` con un file dell'archivio
    (`media/video.mp4`) o un indirizzo https;
  - poi vanno allineati al video vero `vslDuration` (oggi «90 secondi», è nel
    titolo) e i secondi dei quattro capitoli in `video.html`
    (`data-seek="20"`, `"40"`, `"58"`, `"72"`).
- **Video delle testimonianze**: gli ID YouTube in `videos` (`v1`…`v4`), in
  tutte le pagine che li hanno. Senza ID quei riquadri restano foto.

## Cosa arriva a Zapier

Ogni invio manda ai due Zap questi campi:
- `id_esterno`, `alla_fonte_il`;
- `nome`, `cognome`, `telefono`, `email`, `comune`, `cap`, `provincia`;
- `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`;
- `gclid`, `gbraid`, `wbraid`, solo con la casella facoltativa spuntata;
- `pagina_url`, `referrer`;
- `consenso_privacy`, `consenso_piattaforme`, `consenso_testo`.

Le domande in più del modulo arrivano col prefisso `altro_`:
- sulla pagina analisi, `altro_acqua` e `altro_famiglia`;
- su tutte, `altro_landing` (il `variant`) e `altro_regione`.

Se una domanda cambia nome, va cambiata anche la colonna nello Zap del
foglio, altrimenti resta vuota senza avvisi.

## Cosa manca prima di andare online

Le pagine sono in **bozza** (`draft:true`): si vede la barra gialla in alto.
**In bozza il modulo non manda niente SOLO finché `hookTelefoniste` e
`hookGestionale` sono vuoti.** Appena ci sono gli indirizzi di Zapier, manda
contatti VERI anche in bozza: alle telefoniste, al gestionale, e poi apre la
pagina di grazie. Ogni prova si fa col nome che comincia con `<test lead`.

Al posto di ogni testo in giallo (`class="v"`) va scritto il testo
confermato, poi si toglie la classe. I segnaposti come «… da confermare» o
«… da inserire» vanno riscritti, non solo tolti dal giallo. Oggi mancano:

- **Il prezzo** della formula: importo (o «a partire da»), ogni quanto, per
  quanto tempo. Va nella sezione della formula e nella domanda «Quanto costa».
- **Le voci incluse**: installazione e assistenza indicate come incluse.
- **I numeri**:
  - le recensioni, «circa 3.000» su Google e «circa 1.500» su Trustpilot;
  - «oltre 5.000 famiglie»;
  - sulla pagina analisi, «più di 20.000 analisi negli ultimi 5 anni».
- **Appuntamenti e zone**: quanti appuntamenti al mese per provincia
  (`slotsPerProvince`, oggi 19) e le zone coperte.
- **Il depuratore**: le sostanze filtrate e le norme rispettate.
- **La pagina analisi**: se l'analisi è davvero senza costi né obblighi
  («senza alcun obbligo», «non ti impegna a nulla», anche nella descrizione
  della pagina), e cosa si controlla.
- **L'azienda**: partita IVA e sede in fondo alla pagina; il telefono (vedi
  «Dove si cambiano le cose»).
- **I video**: quello della pagina video e quelli delle testimonianze.

## Per andare online

1. Testi confermati scritti al posto dei gialli, e `class="v"` tolte.
2. In `DI_CONFIG` di ogni pagina, dentro gli apici che ci sono già, i due
   indirizzi «Catch Hook» di Zapier:
   - `hookTelefoniste:'https://hooks.zapier.com/hooks/catch/…/…/',` (Zap A,
     il foglio delle telefoniste);
   - `hookGestionale:'https://hooks.zapier.com/hooks/catch/…/…/',` (Zap B, il
     gestionale).

   Sono due indirizzi diversi, gli stessi per tutte le landing.
3. `draft:false,`

Le tre landing di oggi si chiamano `formula`, `analisi` e `vsl` (`variant`):
su una landing online il nome non si cambia, se no nel foglio la colonna
«landing» cambia a metà.

Con `draft:false` il controllo è più severo. Non pubblica se resta:
- un testo in giallo o una frase «da confermare» o «da inserire» (anche nel
  titolo, nella descrizione o in un `alt`);
- un indirizzo di Zapier mancante, sbagliato o uguale all'altro;
- una pagina col lettore video (`data-vsl`) senza video.

Gli indirizzi e `draft:false` si mettono **nello stesso salvataggio**: una
bozza con gli indirizzi manda contatti veri.

Dopo la pubblicazione, la **prova vera**, da un iPhone e da un Android, per
ogni landing: due lead col nome che comincia con `<test lead` e la **casella
facoltativa spuntata**, uno aprendo la pagina con `?gclid=prova123`
nell'indirizzo e uno con `?wbraid=prova456`. Il contatto deve arrivare nel
foglio e nel gestionale, e la run dello Zap B deve rispondere `201` senza
avvisi. Sui lead veri senza la casella o senza un clic Google, l'avviso
«gclid: assente» è normale.

## La prima volta (la fa Andrea, una volta sola)

1. **GitHub Pages**: Settings → Pages → Source = «GitHub Actions». Poi
   «Custom domain» = `analisi.depuraitalia.it` e, appena il certificato è
   pronto, «Enforce HTTPS».
2. **DNS** (Aruba, dominio depuraitalia.it): un record CNAME `analisi` →
   `mountlaw.github.io`.
3. **Protezioni**:
   - una regola sul ramo `main` (Settings → Rules): proposta di modifica
     obbligatoria, controllo «controlla» verde, approvazione dei proprietari
     del codice;
   - il file `.github/CODEOWNERS`;
   - nel profilo GitHub di Andrea, la verifica del dominio
     `depuraitalia.it` per GitHub Pages.

GitHub Pages ha un limite morbido di circa 100 GB al mese di traffico. Le
pagine pesano 0,5-0,7 MB l'una perché le immagini sono dentro l'HTML. Se il
traffico cresce molto, si spostano le immagini in `media/` oppure si passa a
un altro hosting: basta cambiare il record DNS.
