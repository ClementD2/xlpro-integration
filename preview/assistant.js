"use strict";

(function exposeOperationalAssistant() {
  const memory = { connectionId: null, state: null, evidence: null, comparison: null, image: null, draft: "", failure: null, pending: null, feedbackState: null, refreshFailure: null, scrollTop: 0, followMessages: true };
  let timer, mounted, resume, working = false, foreground = false, transcriptKey = "", decisionKey = "";
  const escape = value => String(value ?? "").replace(/[&<>"']/g, character =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const labels = { update: "Actualiser Sources et Data", configure: "Configurer", build: "Compiler",
    test: "Compiler et tester", run: "Lancer XLPro4 local", debug: "Ouvrir VS Code (atelier)",
    logs: "Nettoyer les anciens journaux", objects: "Nettoyer les objets de compilation" };
  const errors = {
    ENGINE_LOGIN_FAILED: "La connexion officielle n’a pas abouti. Vérifie la console et les droits de ton compte ; aucun message n’est envoyé automatiquement.",
    ENGINE_LOGIN_REQUIRED: "Le CLI ne reconnaît aucune authentification après la fermeture de la console. Relance « Se connecter à GitHub Copilot… » et termine la connexion officielle. Aucun message n’a été envoyé au modèle.",
    ENGINE_AUTH_CHECK_FAILED: "Le statut de connexion n’a pas pu être vérifié. Réessaie « Se connecter à GitHub Copilot… » ; aucune authentification ni réussite d’accès au modèle n’est présumée.",
    ENGINE_LOGIN_BUSY: "Une connexion est déjà en cours. Termine ou ferme sa console avant de réessayer.",
    ENGINE_NOT_INSTALLED: "Le moteur intégré manque dans cette installation. Conserve le dossier complet de l’application.",
    ENGINE_START_FAILED: "Le moteur intégré n’a pas démarré. Aucune commande ni demande cloud n’a été exécutée.",
    ENGINE_START_TIMEOUT: "Le moteur intégré n’a pas répondu dans le délai de démarrage.",
    ENGINE_ALREADY_RUNNING: "Ce profil possède déjà un moteur actif. Attends sa fermeture ; aucun processus existant n’est repris ou tué.",
    ENGINE_BUSY: "Le moteur intégré travaille encore. Attends sa fin avant de changer d’atelier.",
    INVALID_WORKSHOP: "Sélectionne Build\\LocalDev avec Sources, Data, Develop.ps1, LocalSafety.ps1 et BuildDriver.cmd.",
    ATELIER_NOT_CONNECTED: "Active l’Assistant intégré, ou relie explicitement un ancien moteur déjà lancé.",
    ATELIER_UNAVAILABLE: "L’atelier ne répond pas. Vérifie son lancement ; aucune commande n’est relancée.",
    ATELIER_AUTH_REQUIRED: "La session de l’atelier a expiré. Sélectionne à nouveau son fichier de session.",
    INVALID_ATELIER_SESSION: "Ce fichier n’est pas une session locale valide de l’atelier.",
    INVALID_ATELIER_REQUEST: "La demande est invalide. Vérifie le message et les autorisations choisies.",
    ATELIER_BUSY: "Une demande est déjà en cours. Attends son résultat.",
    ATELIER_TIMEOUT: "Le délai a expiré. L’opération peut avoir été reçue : actualise son état avant toute nouvelle demande.",
    INVALID_ATELIER_RESPONSE: "Réponse de l’atelier invalide. Aucune réussite n’est présumée.",
    STALE_ATELIER_DECISION: "Cette autorisation, proposition ou étude a changé. Actualise avant de décider.",
    EVIDENCE_TOO_LARGE: "Fichier trop volumineux : texte limité à 1 Mio, image à 2 Mio, étude à 64 Mio.",
    INVALID_IMAGE_FILE: "Sélectionne une image PNG ou JPEG de 2 Mio maximum, avec une signature de fichier reconnue.",
    EVIDENCE_NOT_UTF8: "Ce fichier n’est pas un texte UTF-8 lisible. Aucune conversion implicite n’a été faite.",
    EVIDENCE_FILE_CHANGED: "Le fichier a changé pendant sa lecture. Sélectionne la version souhaitée.",
    LINKED_EVIDENCE_FILE: "Les liens et jonctions ne sont pas suivis. Sélectionne le fichier réel.",
    INVALID_EVIDENCE_FILE: "Sélectionne un fichier texte pris en charge.",
    ASSISTANT_ERROR: "L’opération n’a pas abouti. Vérifie les accès et actualise l’état ; rien n’est relancé automatiquement."
  };
  const node = (tag, text, className) => {
    const element = document.createElement(tag); element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const unmount = () => {
    clearTimeout(timer);
    const transcript = mounted?.querySelector("#atelier-transcript");
    if (transcript) {
      memory.scrollTop = transcript.scrollTop;
      memory.followMessages = transcript.scrollTop + transcript.clientHeight >= transcript.scrollHeight - 40;
    }
    mounted = null; resume = null;
  };

  /** Mount a native-only operational workbench. Engine history remains separate from the selected dossier. */
  function mount(region, desktop, record, onReport) {
    unmount(); mounted = region; transcriptKey = ""; decisionKey = "";
    region.innerHTML = `<section class="operational-assistant">
      <div class="workbench-toolbar"><span id="atelier-status" role="status">Aucune connexion automatique</span>
        <div class="operational-actions"><button class="button primary" id="atelier-start">Activer l’Assistant intégré</button><button class="text-link" id="atelier-login">Se connecter à GitHub Copilot…</button><button class="text-link" id="atelier-refresh" hidden>Actualiser l’état</button></div>
      </div>
      <div class="workbench-notices"><p id="atelier-feedback" role="status"></p><p id="atelier-activity" class="form-note" hidden></p><p id="atelier-error" class="meeting-error" role="alert" hidden></p></div>
      <aside id="atelier-tools-panel" class="atelier-side-panel" aria-label="Atelier et commandes locales" tabindex="-1">
        <div class="assistant-panel-heading"><h2>Atelier</h2><button class="text-link" type="button" data-close-tools>Fermer le panneau</button></div>
        <p class="form-note">L’atelier est commun à la conversation. Le dossier affiché ne lui accorde aucun accès.</p>
        <div class="operational-actions"><button class="button" id="atelier-configure">Choisir l’atelier de compilation…</button><button class="button" data-local="read">Lire un fichier texte…</button><button class="button" data-local="compare">Comparer deux fichiers…</button></div>
        <section id="atelier-job-tools" hidden><h3>Développer et vérifier</h3>
        <div class="operational-actions">${["debug", "build", "configure", "run"].map(action => `<button class="button" data-atelier-job="${action}">${labels[action]}</button>`).join("")}</div>
        <p class="form-note">Chaque action attend sa confirmation Windows. Ouvrir VS Code ne lance pas XLPro. Une commande acceptée n’est pas encore une réussite.</p>
        <details class="operational-tools"><summary>Tests, mises à jour et maintenance</summary>
        <details class="operational-diagnostics"><summary>État technique, versions, journaux et stockage</summary><pre id="atelier-diagnostics" tabindex="0"></pre></details>
        <div class="operational-actions">${["test", "update", "logs", "objects"].map(action => `<button class="button quiet" data-atelier-job="${action}">${labels[action]}</button>`).join("")}<button class="text-link" id="atelier-scan">Mesurer le stockage</button></div>
        <p class="form-note">Les commandes utilisent les droits de ton compte, sans bac à sable. Le nettoyage exige une mesure préalable.</p></details></section>
        <details class="workbench-connection"><summary>Connexion et historique</summary><p class="form-note">Le moteur et son SDK sont intégrés. Le compte Copilot reste nécessaire. Sources, Data, compilation et VS Code C++ dépendent de l’atelier choisi ; le chat peut fonctionner sans atelier.</p><div class="operational-actions"><button class="button" id="atelier-connect">Relier un ancien moteur déjà lancé…</button><button class="text-link" id="atelier-disconnect" hidden>Déconnecter</button><button class="text-link" id="atelier-restore">Restaurer la dernière correction source…</button><button class="text-link" id="atelier-clear">Effacer la conversation de l’atelier…</button></div></details>
        <section id="local-evidence" aria-label="Lecture locale et provenance" hidden></section>
        <section id="local-comparison" aria-label="Comparaison locale" hidden></section>
      </aside>
      <section id="atelier-offline" class="atelier-offline"><h2>Ton travail, au centre.</h2><p>Active l’Assistant pour retrouver la conversation de cet atelier. Aucun envoi n’est automatique.</p><p class="form-note">Pour une lecture sans Copilot, ouvre « Preuves ». Pour compiler ou ouvrir VS Code, ouvre « Atelier ».</p></section>
      <div id="atelier-connected" class="atelier-conversation" hidden>
        <div class="atelier-conversation-scroll" id="atelier-transcript" role="log" aria-label="Conversation de l’atelier" tabindex="0"><div class="operational-transcript"></div></div>
        <div class="atelier-decisions"><div id="atelier-requests" aria-live="polite"></div><div id="atelier-proposals"></div></div>
        <form id="atelier-chat" class="local-record-form">
          <div class="composer-toolbar"><details class="consent-disclosure"><summary id="atelier-consent-summary">Accords pour cet envoi · aucun</summary>
          <fieldset class="wide operational-consents"><legend>Accords pour cet envoi uniquement</legend>
            <label><input type="checkbox" name="consent" required> J’autorise l’envoi à GitHub Copilot (traitement cloud).</label>
            <label><input type="checkbox" name="allowSources"> Autoriser la lecture des sources de cet atelier.</label>
            <label><input type="checkbox" name="allowData"> Autoriser la lecture des données catalogue de cet atelier.</label>
            <label><input type="checkbox" name="allowStudy"> Autoriser la lecture partielle de l’étude jointe identifiée ci-dessous.</label>
            <label><input type="checkbox" name="agentMode"> Mode agent : sources et catalogue doivent être autorisés ; chaque commande attend encore mon accord.</label>
            <label><input type="checkbox" name="includeDiagnostic"> Inclure le diagnostic technique de l’atelier.</label>
            <label><input type="checkbox" name="includeImage"> Envoyer aussi la copie d’image sélectionnée ci-dessous.</label>
            <label><input type="checkbox" name="includeDossier"> Inclure les repères affichés du dossier ${escape(record.reference)} : titre, environnement et contour.</label>
          </fieldset></details><button class="text-link" type="button" id="atelier-study">Joindre une étude…</button><button class="text-link" type="button" id="atelier-image">Choisir une image…</button><button class="text-link" type="button" id="atelier-clear-study">Retirer l’étude</button><button class="text-link" type="button" id="atelier-clear-image" hidden>Retirer l’image</button></div>
          <label class="wide composer-input"><span class="visually-hidden">Ta demande</span><textarea name="text" rows="2" maxlength="5000" required placeholder="Ta demande à Copilot…">${escape(memory.draft)}</textarea></label>
          <div class="form-actions wide composer-actions"><button class="button primary" type="submit">Envoyer à Copilot</button><button class="text-link" type="button" id="atelier-interrupt">Interrompre la demande</button><button class="text-link" type="button" id="atelier-show-request" hidden>Voir la demande en attente</button><button class="text-link" type="button" id="atelier-latest" hidden>Nouveaux messages ↓</button><button class="text-link" type="reset">Effacer le brouillon</button></div>
          <details class="composer-attachments"><summary>Pièces jointes et empreintes</summary>
          <p class="form-note wide" id="atelier-image-name">Aucune image sélectionnée. La sélection seule n’autorise pas son envoi.</p>
          <p class="form-note wide" id="atelier-study-name">Aucune étude jointe.</p>
          </details>
        </form>
      </div></section>`;
    const workspace = region.closest(".assistant-workspace");
    const $ = selector => region.querySelector(selector) || workspace?.querySelector(selector);
    const panel = value => region.dispatchEvent(new CustomEvent("assistant-panel", { bubbles: true, detail: value }));
    const evidenceHost = workspace?.querySelector("#assistant-evidence-readings");
    if (evidenceHost) evidenceHost.append($("#local-evidence"), $("#local-comparison"));
    $("#atelier-tools-panel").hidden = Boolean(workspace);
    $("#assistant-evidence-panel")?.setAttribute("tabindex", "-1");
    const feedback = message => { if (mounted === region) $("#atelier-feedback").textContent = message; };
    const error = result => {
      memory.failure = result;
      if (mounted !== region) return;
      $("#atelier-error").textContent = errors[result.code] || result.message || `Opération refusée (${result.code}).`;
      $("#atelier-error").hidden = false;
    };
    const refreshError = result => {
      error(result); memory.refreshFailure = result;
      feedback("Actualisation impossible. Clique « Actualiser l’état » pour vérifier le résultat ; aucune commande n’est relancée.");
    };
    const updateButtons = () => {
      if (mounted !== region) return;
      const connected = Boolean(memory.connectionId), busy = memory.state?.assistant?.busy;
      $("#atelier-connected").hidden = !connected;
      $("#atelier-start").hidden = connected;
      $("#atelier-offline").hidden = connected;
      $("#atelier-job-tools").hidden = !connected;
      $("#atelier-connect").hidden = connected;
      $("#atelier-disconnect").hidden = !connected;
      $("#atelier-refresh").hidden = !connected;
      $("#atelier-show-request").hidden = !connected || !memory.state?.assistant?.requests?.length;
      region.querySelectorAll("button").forEach(button => { button.disabled = working || !desktop?.assistant; });
      workspace?.querySelectorAll("[data-assistant-read]").forEach(button => {
        button.disabled = working || !desktop?.assistant;
        button.title = working ? "Attends la fin de l’opération en cours." :
          !desktop?.assistant ? "Lecture disponible dans le logiciel Windows." : "";
      });
      $("#atelier-chat").querySelectorAll("input,textarea").forEach(field => { field.disabled = foreground || busy; });
      $("#atelier-chat button[type='submit']").disabled = working || !memory.state?.assistant?.available || busy;
      $("#atelier-interrupt").hidden = !busy;
      $("#atelier-restore").hidden = !memory.state?.assistant?.canRestore;
      $("#atelier-clear-study").hidden = !memory.state?.assistant?.study;
      $("#atelier-status").textContent = !desktop?.assistant ? "Disponible dans le logiciel Windows" : !connected ?
        "Aucun moteur relié" : memory.state?.assistant?.requests?.length ? "Une décision t’attend" :
          busy ? `Demande en cours dans l’atelier${memory.state?.assistant?.phase ? ` · ${memory.state.assistant.phase}` : ""}` : "Atelier relié · lecture de son état";
    };
    const showLocal = () => {
      const evidence = memory.evidence;
      $("#atelier-image-name").textContent = memory.image ?
        `${memory.image.name} · ${memory.image.bytes} octets · SHA-256 ${memory.image.sha256}. Copie locale, non envoyée. Coche son accord d’envoi pour la transmettre avec ta demande.` :
        "Aucune image sélectionnée. La sélection seule n’autorise pas son envoi.";
      $("#atelier-clear-image").hidden = !memory.image;
      $("#local-evidence").hidden = !evidence;
      if (evidence) {
        $("#local-evidence").innerHTML = `<h3>${escape(evidence.name)}</h3><p>Lecture ponctuelle · ${evidence.bytes} octets · ${evidence.lines} ligne(s) · ${escape(evidence.readAt)}.</p><p>SHA-256 <code>${escape(evidence.sha256)}</code></p><pre tabindex="0">${escape(evidence.excerpt)}</pre><p>${evidence.truncated ? "Extrait limité aux 120 premières lignes et 16 000 caractères. Le reste n’est pas affiché." : "Extrait complet."} Aucun diagnostic ni envoi cloud.</p>`;
      }
      const comparison = memory.comparison;
      $("#local-comparison").hidden = !comparison;
      if (comparison) {
        $("#local-comparison").innerHTML = `<h3>Comparaison de deux fichiers</h3><p>A : ${escape(comparison.left.name)} · SHA-256 <code>${escape(comparison.left.sha256)}</code><br>B : ${escape(comparison.right.name)} · SHA-256 <code>${escape(comparison.right.sha256)}</code></p><p>${comparison.identicalBytes ? "Octets identiques." : `${comparison.changedLines} ligne(s) différente(s). Les octets diffèrent${!comparison.changedLines ? " : encodage, BOM ou fins de ligne à examiner" : ""}.`} Comparaison positionnelle, non sémantique : une insertion décale les lignes suivantes.</p><div class="comparison-table" tabindex="0"><table><thead><tr><th>Ligne</th><th>A</th><th>B</th></tr></thead><tbody>${comparison.rows.map(row => `<tr><th>${row.line}</th><td><pre>${escape(row.left ?? "[Ligne absente]")}</pre></td><td><pre>${escape(row.right ?? "[Ligne absente]")}</pre></td></tr>`).join("")}</tbody></table></div><p>${comparison.omittedRows} différence(s) supplémentaire(s) non affichée(s). Lignes affichées limitées à 500 caractères${comparison.rows.some(row => row.truncated) ? " ; certaines sont tronquées" : ""}. Aucune modification ni conclusion automatique sur la cause.</p>`;
      }
    };
    const progressKey = state => JSON.stringify([state?.assistant?.busy, state?.assistant?.error, state?.assistant?.requests, state?.job, state?.storageBusy, state?.storageError]);
    const showProgress = () => {
      if (mounted !== region || !memory.pending || memory.feedbackState === progressKey(memory.state)) return;
      memory.feedbackState = null;
      const state = memory.state, assistant = state.assistant, pending = memory.pending;
      if (pending.operation === "send") {
        if (assistant.error) {
          feedback("Demande Copilot arrêtée. Consulte le message d’erreur.");
        } else if (assistant.requests.length) {
          feedback("Une réponse ou une autorisation est attendue. Ouvre la demande ci-dessous ; aucune action n’est autorisée automatiquement.");
          return;
        } else if (assistant.busy) {
          feedback("Copilot traite la demande. Les commandes restent soumises à ton accord.");
          return;
        } else if (assistant.messages.at(-1)?.role === "assistant" && assistant.messages.at(-1).text.trim()) {
          feedback("Réponse reçue. Consulte le résultat dans la conversation.");
        } else {
          error({ message: "La demande est terminée sans réponse. Actualise l’état avant de la renvoyer.", code: "ATELIER_EMPTY_RESPONSE" });
        }
      } else if (pending.operation === "job") {
        const job = state.job;
        if (!job || job.action !== pending.action) return;
        if (job.running) {
          feedback("Commande locale acceptée, encore en cours ; pas encore une réussite. Consulte les détails de l’atelier.");
          return;
        }
        if (job.outcome === "requested") feedback(job.message);
        else if (job.exitCode === 0) feedback("Commande locale terminée. Consulte son résultat dans les détails de l’atelier.");
        else {
          feedback("Commande locale arrêtée.");
          error({ code: "ATELIER_JOB_FAILED", message: job.message || "La commande a échoué. Consulte le journal de l’atelier." });
        }
      } else if (pending.operation === "scan") {
        if (state.storageBusy) { feedback("Mesure du stockage en cours. Aucun nettoyage automatique."); return; }
        if (state.storageError) error({ code: "ATELIER_SCAN_FAILED", message: state.storageError });
        else if (state.storage) feedback("Mesure du stockage disponible dans les détails de l’atelier. Rien n’a été nettoyé.");
        else error({ code: "ATELIER_SCAN_FAILED", message: "La mesure du stockage n’est pas disponible. Actualise l’état." });
      }
      memory.pending = null;
    };
    const renderState = () => {
      if (mounted !== region) return;
      const state = memory.state, assistant = state?.assistant;
      updateButtons();
      if (!state) return;
      const lastActivity = assistant.activity?.at(-1);
      const activityTime = lastActivity && Number.isFinite(lastActivity.timestamp) ?
        new Date(lastActivity.timestamp * 1000) : null;
      $("#atelier-activity").hidden = !lastActivity;
      $("#atelier-activity").textContent = lastActivity ?
        `Dernier événement moteur${activityTime && Number.isFinite(activityTime.getTime()) ? ` à ${activityTime.toLocaleTimeString("fr-FR")}` : ""} : ${lastActivity.text}. Ce repère n’atteste pas une progression continue.` : "";
      $("#atelier-diagnostics").textContent = JSON.stringify({ repositories: state.repositories, repositoryError: state.repositoryError,
        environment: state.environment, application: state.application, job: state.job, output: state.output,
        runtime: state.runtime, storage: state.storage, storageBusy: state.storageBusy, storageError: state.storageError }, null, 2);
      $("#atelier-study-name").textContent = assistant.study ?
        `${assistant.study.name} · SHA-256 ${assistant.study.sha256} · lecture partielle uniquement après accord à l’envoi.` : "Aucune étude jointe.";
      if (assistant.error) error({ code: "ATELIER_REJECTED", message: assistant.error });
      const messagesKey = JSON.stringify(assistant.messages);
      if (messagesKey !== transcriptKey) {
        const transcript = $("#atelier-transcript");
        const stick = transcriptKey ? transcript.scrollTop + transcript.clientHeight >= transcript.scrollHeight - 40 : memory.followMessages;
        const previousTop = transcriptKey ? transcript.scrollTop : memory.scrollTop;
        transcript.firstElementChild.replaceChildren(...assistant.messages.map(message => {
          const article = node("article", "", "operational-message");
          article.append(node("strong", message.role === "user" ? "Toi" : "Copilot"), node("p", message.text));
          if (message.role === "assistant" && message.text.trim()) {
            const button = node("button", "Préparer ce texte dans le retour de ce dossier", "text-link");
            button.type = "button";
            button.addEventListener("click", () => {
              if (message.text.length > 4000) { error({ message: "La réponse dépasse 4 000 caractères. Rédige une synthèse dans le retour plutôt que de tronquer la preuve.", code: "REPORT_TOO_LARGE" }); return; }
              onReport(message.text);
              feedback("Texte placé dans le brouillon de retour du dossier affiché. Relis-le avant de le transmettre au suivi.");
            });
            article.append(button);
          }
          return article;
        }));
        if (!assistant.messages.length) transcript.firstElementChild.append(node("p", "La conversation de cet atelier est vide. Prépare ta demande ci-dessous, puis choisis les accords de cet envoi.", "conversation-empty"));
        if (stick) transcript.scrollTop = transcript.scrollHeight;
        else transcript.scrollTop = previousTop;
        $("#atelier-latest").hidden = stick;
        transcriptKey = messagesKey;
      }
      const key = JSON.stringify([assistant.requests, assistant.proposals]);
      if (key !== decisionKey) {
        const requests = $("#atelier-requests"); requests.replaceChildren();
        for (const request of assistant.requests) {
          const article = node("article", "", "operational-decision");
          article.tabIndex = -1;
          article.append(node("h3", request.title), node("pre", request.details));
          const decide = payload => run({ operation: "decide", id: request.id, ...payload });
          if (request.kind === "question") {
            for (const choice of request.choices) {
              const button = node("button", choice, "button"); button.addEventListener("click", () => decide({ answer: choice })); article.append(button);
            }
            if (request.allowFreeform || !request.choices.length) {
              const label = node("label", "Ta réponse"), input = node("textarea", "");
              input.maxLength = 6000; label.append(input);
              const button = node("button", "Répondre", "button");
              button.addEventListener("click", () => { if (input.value.trim()) decide({ answer: input.value }); else input.focus(); });
              article.append(label, button);
            }
          } else {
            const refuse = node("button", "Refuser", "button quiet"), approve = node("button", "Autoriser cette action une fois…", "button");
            refuse.addEventListener("click", () => decide({ approved: false }));
            approve.addEventListener("click", () => decide({ approved: true }));
            article.append(refuse, approve, node("p", "Accord distinct de l’envoi cloud. Sans réponse, aucune autorisation. Une confirmation Windows précède tout accord positif."));
          }
          requests.append(article);
        }
        const proposals = $("#atelier-proposals"); proposals.replaceChildren();
        for (const proposal of assistant.proposals) {
          const article = node("article", "", "operational-decision");
          article.append(node("h3", "Correction proposée · non appliquée"), node("code", proposal.path),
            node("p", proposal.reason), node("pre", proposal.diff));
          const apply = node("button", "Confirmer l’application de cette proposition…", "button");
          apply.addEventListener("click", () => run({ operation: "apply", id: proposal.id }));
          article.append(apply); proposals.append(article);
        }
        decisionKey = key;
      }
      updateButtons();
    };
    const refresh = async () => {
      if (working || !memory.connectionId || mounted !== region) return;
      working = true;
      updateButtons();
      try {
        const result = await desktop.assistant({ operation: "refresh", connectionId: memory.connectionId });
        if (!result.ok) { refreshError(result); return; }
        if (memory.failure && memory.failure === memory.refreshFailure) {
          memory.failure = null; $("#atelier-error").hidden = true;
        }
        memory.refreshFailure = null;
        memory.state = result.state; showProgress(); renderState();
        if (mounted === region) timer = setTimeout(refresh, 2000);
      } catch {
        refreshError({ code: "ATELIER_UNAVAILABLE" });
      } finally {
        working = false; updateButtons();
        if (mounted !== region) resume?.();
      }
    };
    const run = async input => {
      if (working || !desktop?.assistant) return;
      clearTimeout(timer); working = true; foreground = true; memory.failure = null; memory.feedbackState = null; updateButtons(); $("#atelier-error").hidden = true;
      try {
        if (input.operation === "loginEngine") feedback("Connexion officielle, puis vérification du statut. La console peut se fermer si une authentification est déjà disponible. Aucun message n’est envoyé au modèle.");
        const result = await desktop.assistant({ ...input, ...(memory.connectionId && !["read", "compare", "connect", "image", "startEngine", "configureEngine", "loginEngine"].includes(input.operation) ? { connectionId: memory.connectionId } : {}) });
        if (!result.ok) {
          if (input.operation === "loginEngine") feedback("Connexion non confirmée. Aucun message envoyé au modèle.");
          if (result.code === "CANCELLED") {
            feedback("Opération annulée. Aucune nouvelle demande transmise.");
            memory.feedbackState = progressKey(memory.state);
          }
          else error(result);
          return false;
        }
        if (input.operation === "loginEngine" && result.authenticated !== true) {
          feedback("Connexion non confirmée. Aucun message envoyé au modèle.");
          error({ code: "ENGINE_AUTH_CHECK_FAILED" }); return false;
        }
        if (result.connectionId) { memory.connectionId = result.connectionId; memory.state = result.state; }
        if (input.operation === "disconnect") { memory.connectionId = null; memory.state = null; memory.image = null; memory.pending = null; }
        if (result.evidence) memory.evidence = result.evidence;
        if (result.comparison) memory.comparison = result.comparison;
        if (result.image) memory.image = result.image;
        if (result.accepted && ["send", "job", "scan"].includes(input.operation)) memory.pending = { operation: input.operation, action: input.action };
        if (input.operation === "send") {
          memory.draft = ""; memory.image = null;
          const currentChat = mounted?.querySelector("#atelier-chat");
          if (currentChat) { currentChat.reset(); currentChat.elements.text.value = ""; delete currentChat.dataset.unsaved; }
        }
        showLocal();
        if (["read", "compare"].includes(input.operation)) panel("evidence");
        if (["image", "attachStudy"].includes(input.operation)) $("#atelier-chat .composer-attachments").open = true;
        if (!result.accepted || result.connectionId) renderState();
        feedback(input.operation === "loginEngine" ?
          "Connexion GitHub Copilot reconnue par le CLI. Aucun message envoyé au modèle." :
          result.accepted ? "Demande acceptée par le moteur. Actualisation du résultat en cours ; ce n’est pas encore une réussite d’exécution." : "Opération terminée. Aucun envoi cloud implicite.");
        return true;
      } catch {
        error({ code: "ATELIER_UNAVAILABLE" }); return false;
      } finally {
        working = false; foreground = false; updateButtons();
        if (memory.connectionId && mounted === region) await refresh();
        else if (mounted !== region) resume?.();
      }
    };
    region.querySelectorAll("[data-local]").forEach(button => button.addEventListener("click", () => run({ operation: button.dataset.local })));
    $("#atelier-connect").addEventListener("click", () => run({ operation: "connect" }));
    $("#atelier-start").addEventListener("click", () => run({ operation: "startEngine" }));
    $("#atelier-configure").addEventListener("click", () => run({ operation: "configureEngine" }));
    $("#atelier-login").addEventListener("click", () => run({ operation: "loginEngine" }));
    $("#atelier-disconnect").addEventListener("click", () => run({ operation: "disconnect" }));
    $("#atelier-image").addEventListener("click", () => run({ operation: "image" }));
    $("#atelier-clear-image").addEventListener("click", () => {
      memory.image = null; chat.elements.includeImage.checked = false; showLocal(); syncConsents();
    });
    $("#atelier-refresh").addEventListener("click", () => { clearTimeout(timer); refresh(); });
    $("#atelier-show-request").addEventListener("click", () => {
      const request = $("#atelier-requests").firstElementChild;
      request?.scrollIntoView({ block: "nearest" });
      request?.focus({ preventScroll: true });
    });
    $("#atelier-latest").addEventListener("click", () => {
      const transcript = $("#atelier-transcript");
      transcript.scrollTop = transcript.scrollHeight;
      memory.followMessages = true; $("#atelier-latest").hidden = true;
    });
    $("#atelier-transcript").addEventListener("scroll", () => {
      const transcript = $("#atelier-transcript");
      memory.scrollTop = transcript.scrollTop;
      memory.followMessages = transcript.scrollTop + transcript.clientHeight >= transcript.scrollHeight - 40;
      if (memory.followMessages) $("#atelier-latest").hidden = true;
    });
    $("[data-close-tools]").addEventListener("click", () => {
      panel(""); workspace?.querySelector("[data-assistant-panel='atelier']")?.focus({ preventScroll: true });
    });
    for (const [id, operation] of [["atelier-scan", "scan"], ["atelier-interrupt", "interrupt"], ["atelier-restore", "restore"],
      ["atelier-clear", "clear"], ["atelier-study", "attachStudy"]]) $( `#${id}`).addEventListener("click", () => run({ operation }));
    $("#atelier-clear-study").addEventListener("click", () => run({ operation: "clearStudy", studySha256: memory.state.assistant.study.sha256 }));
    region.querySelectorAll("[data-atelier-job]").forEach(button => button.addEventListener("click", () => {
      const action = button.dataset.atelierJob;
      if (["logs", "objects"].includes(action) && !Number.isFinite(memory.state?.storage?.measuredAt)) {
        error({ code: "MEASUREMENT_REQUIRED", message: "Mesure d’abord le stockage. La confirmation sera liée à cette mesure." }); return;
      }
      run({ operation: "job", action, ...(["logs", "objects"].includes(action) ? { preview: memory.state.storage.measuredAt } : {}) });
    }));
    const chat = $("#atelier-chat");
    const syncConsents = () => {
      const count = [...chat.querySelectorAll("input[type='checkbox']")].filter(input => input.checked).length;
      $("#atelier-consent-summary").textContent = `Accords pour cet envoi · ${count ? `${count}/8` : "aucun"}`;
    };
    chat.addEventListener("change", syncConsents);
    chat.addEventListener("invalid", () => { chat.querySelector(".consent-disclosure").open = true; }, true);
    chat.addEventListener("reset", () => {
      memory.draft = ""; memory.image = null; showLocal();
      chat.querySelector(".consent-disclosure").open = false;
      $("#atelier-consent-summary").textContent = "Accords pour cet envoi · aucun";
    });
    chat.addEventListener("keydown", event => {
      if (event.key === "Escape" && chat.querySelector(".consent-disclosure").open) {
        chat.querySelector(".consent-disclosure").open = false;
        $("#atelier-consent-summary").focus();
        event.preventDefault();
      }
      if (event.key === "Enter" && event.ctrlKey && !chat.querySelector("button[type='submit']").disabled) {
        event.preventDefault(); chat.requestSubmit();
      }
    });
    chat.elements.text.addEventListener("input", () => { memory.draft = chat.elements.text.value; });
    chat.addEventListener("submit", async event => {
      event.preventDefault();
      const flags = ["consent", "allowSources", "allowData", "allowStudy", "agentMode", "includeDiagnostic"];
      const input = Object.fromEntries(flags.map(key => [key, chat.elements[key].checked]));
      if (chat.elements.includeImage.checked) {
        if (!memory.image) { error({ code: "INVALID_IMAGE_FILE" }); return; }
        input.image = { mime: memory.image.mime, data: memory.image.data };
      }
      let text = chat.elements.text.value;
      if (chat.elements.includeDossier.checked) text += `\n\nContexte déclaré du dossier : ${JSON.stringify({ reference: record.reference, title: record.title, scope: record.scope, contour: record.contour })}`;
      if (input.allowStudy) input.studySha256 = memory.state.assistant.study?.sha256;
      if (input.agentMode && (!input.allowSources || !input.allowData)) {
        error({ code: "INVALID_ATELIER_REQUEST", message: "Le mode agent exige un accord explicite aux sources et au catalogue." }); return;
      }
      await run({ operation: "send", text, ...input });
    });
    resume = () => {
      showLocal(); renderState(); updateButtons();
      if (memory.failure) error(memory.failure);
      if (memory.connectionId && desktop?.assistant && !working) refresh();
    };
    resume();
  }
  globalThis.XLProOperationalAssistant = Object.freeze({ mount, unmount });
}());
