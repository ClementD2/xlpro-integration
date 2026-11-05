"use strict";

let calendarImport = null;
let calendarReading = false;
let calendarFailure = "";
let removedRecord = null;
let draggedProject = null;
let boardOpen = false;
let assistantPanel = "";
let assistantPanelWidth = 340;
let assistantPanelLeft = false;
const calendarErrors = {
  INVALID_CALENDAR: "Le fichier ne contient pas un calendrier ICS complet reconnu.",
  INVALID_CALENDAR_DATE: "Une date ICS est invalide ou contient des secondes non nulles. Aucune date n’a été arrondie.",
  INVALID_CALENDAR_EVENT: "Un rendez-vous est incomplet ou ses dates se contredisent.",
  CALENDAR_RECURRENCE_UNSUPPORTED: "Ce fichier contient une récurrence. Exporte les rendez-vous individuels ; aucune série n’est aplatie ni importée partiellement.",
  CALENDAR_CANCELLED_EVENT: "Ce fichier contient un rendez-vous annulé. Retire-le de l’export avant l’import ; aucun brouillon actif n’a été créé.",
  AMBIGUOUS_CALENDAR_TIME: "Une heure est ambiguë ou inexistante au changement d’heure. Exporte ce rendez-vous en UTC.",
  UNSUPPORTED_CALENDAR_ZONE: "Un fuseau du fichier n’est pas reconnu. Exporte les rendez-vous en UTC.",
  CALENDAR_FIELD_TOO_LONG: "Un champ dépasse les limites du suivi. Aucun texte n’a été tronqué.",
  CALENDAR_NOT_UTF8: "Le calendrier doit être encodé en UTF-8. Aucune conversion implicite n’a été faite.",
  CALENDAR_READ_FAILED: "Lecture du calendrier impossible. Vérifie le fichier et ses droits d’accès.",
  CALENDAR_ALREADY_IMPORTED: "Cet identifiant ICS figure déjà dans le suivi. L’existant n’est pas remplacé.",
  INVALID_CALENDAR_SELECTION: "Sélectionne au moins un rendez-vous valide, dans la limite de 100 réunions au total. Aucune réunion n’a été ajoutée.",
  DUPLICATE_CALENDAR_UID: "Plusieurs rendez-vous portent le même identifiant dans ce fichier. Vérifie l’export.",
  CALENDAR_TOO_LARGE: "Le fichier dépasse les limites : 1 Mio et 500 rendez-vous à prévisualiser.",
  CALENDAR_STALE: "Le suivi a changé depuis l’aperçu. Sélectionne à nouveau le fichier avant de confirmer.",
  EVIDENCE_TOO_LARGE: "Le calendrier dépasse 1 Mio. Exporte une période plus courte."
};

// All records below are invented UI fixtures, never imported operational data.
let projects = [
  {
    id: "demo-envelope",
    reference: "PV-0001",
    title: "Vérifier une règle d’enveloppe",
    description: "Comprendre l’écart observé, tester une correction en base locale, puis préparer les éléments pour la base globale.",
    status: "En cours",
    scope: "Base locale",
    contour: "Dev",
    family: "Enveloppes",
    activity: "Correction de données",
    next: "Comparer le résultat attendu avec le résultat obtenu",
    nextNote: "Conserver les conditions du test avant de modifier la règle.",
    steps: [
      ["complete", "Reproduire l’écart", "Conditions de reproduction notées dans le dossier.", "Fait"],
      ["current", "Identifier la règle concernée", "Comparer la sélection, la règle et le résultat.", "En cours"],
      ["pending", "Tester la correction en local", "Régénérer uniquement le cache concerné, après validation.", "À faire"],
      ["pending", "Préparer le passage en base globale", "Joindre les constats et les limites de la vérification.", "À faire"]
    ],
    journal: "L’écart est reproductible dans le scénario fictif. La règle en cause n’est pas encore confirmée.",
    observations: [
      ["Constat", "observed", "Le résultat obtenu ne correspond pas au résultat attendu dans le scénario de démonstration.", "Scénario fictif", "comparaison-exemple.txt"],
      ["Hypothèse", "hypothesis", "Une condition de la règle pourrait exclure une configuration attendue. Il reste à vérifier la condition réellement utilisée.", "À vérifier", "Aucune lecture de fichier effectuée"],
      ["Proposition", "proposal", "Comparer la sélection et la règle, puis préparer un test local avant tout changement global.", "Prochaine vérification", "Aucune modification autorisée"]
    ],
    report: "Scénario de démonstration : écart reproduit. La condition de la règle reste à vérifier. Prochaine étape : comparer la sélection et le résultat, sans modifier la base globale."
  },
  {
    id: "demo-reference",
    reference: "PV-0002",
    title: "Contrôler une référence catalogue",
    description: "Vérifier la cohérence entre la référence attendue et les données de sélection, sans modifier la base partagée.",
    status: "À clarifier",
    scope: "Base globale · lecture prévue",
    contour: "Fra",
    family: "Catalogue",
    activity: "Diagnostic",
    next: "Préciser la référence et les conditions de sélection",
    nextNote: "Le dossier manque encore d’un résultat attendu explicite.",
    steps: [
      ["current", "Recueillir le cas attendu", "Référence et conditions à préciser.", "À clarifier"],
      ["pending", "Comparer les données de sélection", "Consultation en lecture seule à valider.", "À faire"],
      ["pending", "Consigner les écarts", "Distinguer ce qui est constaté de ce qui reste à confirmer.", "À faire"]
    ],
    journal: "Dossier fictif en attente d’un cas de référence suffisamment précis.",
    observations: [
      ["Constat", "observed", "Le cas attendu n’est pas suffisamment documenté dans cet exemple.", "Dossier fictif", "Aucune donnée catalogue consultée"],
      ["Hypothèse", "hypothesis", "L’écart peut venir des conditions de sélection plutôt que de la référence elle-même.", "À vérifier", "Aucun résultat confirmé"],
      ["Proposition", "proposal", "Compléter le cas attendu avant d’ouvrir un accès en lecture aux données.", "Prochaine vérification", "Aucun accès accordé"]
    ],
    report: "Scénario de démonstration : diagnostic non conclu. Compléter le résultat attendu et les conditions de sélection avant la comparaison."
  },
  {
    id: "demo-script",
    reference: "PV-0003",
    title: "Préparer une évolution de script",
    description: "Formaliser le comportement souhaité et les cas à préserver avant de préparer la modification.",
    status: "Cadré",
    scope: "Base locale",
    contour: "Dev",
    family: "Nomenclature",
    activity: "Évolution",
    next: "Valider les cas de non-régression",
    nextNote: "Le périmètre est défini ; la modification n’est pas encore réalisée.",
    steps: [
      ["complete", "Décrire le besoin", "Comportement attendu explicité.", "Fait"],
      ["complete", "Délimiter les cas concernés", "Périmètre du scénario fictif établi.", "Fait"],
      ["current", "Définir les vérifications", "Inclure les configurations qui ne doivent pas changer.", "En cours"]
    ],
    journal: "Le besoin fictif est cadré. Aucune modification du script n’a été effectuée.",
    observations: [
      ["Constat", "observed", "Le besoin et le périmètre du scénario fictif sont définis.", "Dossier fictif", "Note de cadrage illustrative"],
      ["Hypothèse", "hypothesis", "Des configurations voisines pourraient dépendre de la même condition.", "À vérifier", "Dépendances non inspectées"],
      ["Proposition", "proposal", "Établir les cas de non-régression avant de préparer un changement.", "Prochaine vérification", "Aucun script modifié"]
    ],
    report: "Scénario de démonstration : périmètre cadré. Restent les cas de non-régression et la vérification des dépendances."
  }
];

const fixtureProjects = projects;
let workspace = XLProTrackingWorkflow.initialWorkspace();
let activeMeetingId = "demo-integration-meeting";
let editorReturnFocus;
let editorDirty = false;
let meetings = [{
  id: "demo-integration-meeting",
  title: "Point d’intégration XLPro",
  outcomes: [
    { id: "demo-outcome-action", kind: "action", text: "Comparer la sélection et la règle dans le scénario local.", projectId: "demo-envelope" },
    { id: "demo-outcome-decision", kind: "decision", text: "Préciser le résultat attendu avant de consulter les données catalogue.", projectId: "demo-reference" },
    { id: "demo-outcome-note", kind: "note", text: "Conserver les conditions de test avec chaque constat.", projectId: "" }
  ]
}];
const outcomeLabels = { action: "Action", decision: "Décision", blocage: "Blocage", note: "Note" };
const pointLabels = { fait: "Constat", decision: "Décision", blocage: "Blocage", note: "Note" };
const itemLabels = { open: "À traiter", wip: "En cours", done: "Résolu / livré" };
const priorityLabels = { 1: "Haute", 2: "Normale", 3: "Basse" };
const planningLabels = { overdue: "En retard", today: "Aujourd’hui", upcoming: "Dans les 7 prochains jours",
  later: "Plus tard", undated: "Sans échéance", done: "Terminés" };
let planningRows = [];
let showDonePlanning = false;
let displayedDay = localDay();
let annualYear = null;
let annualFilters = { query: "", state: "__all", family: "__all", goal: "__all" };
let removedClassification = null;
let stepToReveal = null;
let removedOutcome = null;
const workflowErrors = {
  MISSING_MEETING: "Cette réunion n’est plus disponible dans l’aperçu. Recharge la page pour retrouver l’exemple.",
  EMPTY_MEETING: "Ajoute au moins un élément au compte rendu avant de préparer la clôture.",
  INVALID_AUTHOR: "L’auteur indiqué doit rester du texte de 160 caractères au plus. Aucune identité n’est déduite automatiquement.",
  INVALID_OUTCOME_ID: "Deux éléments du compte rendu ont une identité incohérente. La clôture est arrêtée.",
  INVALID_KIND: "Choisis un type reconnu pour chaque élément du compte rendu.",
  INVALID_TEXT: "Chaque élément doit contenir un texte, limité à 2 000 caractères.",
  UNKNOWN_PROJECT: "Un dossier lié n’est plus disponible. Corrige la destination avant de clôturer.",
  INVALID_TIMESTAMP: "La date de clôture est invalide. Aucun élément n’a été ajouté aux dossiers.",
  INVALID_PROJECT_COLLECTION: "Le contenu d’un dossier est incohérent. Aucun élément n’a été ajouté."
};

const sheet = document.querySelector("#sheet");
const search = document.querySelector("#search");
const main = document.querySelector("main");
const positions = new Map();
const drafts = new Map();
const reports = new Map();
let activeId = projects[0].id;
let section = "steps";
let investigationView = "evidence";
let visibleKey = "";
const desktop = window.XLProDesktop;
let examplesEnabled = !desktop && new URLSearchParams(location.search).get("examples") === "qualification";
let profileLoaded = false;
let revision = 0;
let editGeneration = 0;
let savedGeneration = 0;
let savePromise = null;
let saveTimer;
let saveBlocked = false;
let closingRequested = false;
let persistedSnapshot = "";
let lastSavedAt;
let lastStorageError = "STORAGE_ERROR";
let backupOperation = false;
let dashboardInspectionRevision = null;
let dashboardMergeState = null;

function storedMeeting(meeting, named = false) {
  return {
    ...(named ? { id: meeting.id, title: meeting.title, createdAt: meeting.createdAt,
      ...(Object.hasOwn(meeting, "updatedAt") ? { updatedAt: meeting.updatedAt } : {}),
      ...(Object.hasOwn(meeting, "context") ? { context: meeting.context } : {}) } : {}),
    ...(named && meeting.dashboardSource ? { dashboardSource: meeting.dashboardSource } : {}),
    outcomes: meeting.outcomes.map(({ id, kind, text, projectId, by, pushedAt }) => ({
      id, kind, text, projectId, ...(by !== undefined ? { by } : {}),
      ...(meeting.dashboardSource && pushedAt !== undefined ? { pushedAt } : {})
    })),
    ...(meeting.closedAt ? { closedAt: meeting.closedAt } : {})
  };
}

function snapshot() {
  return {
    schemaVersion: 12,
    meeting: storedMeeting(meetings[0]),
    workspace: { ...workspace, meetings: meetings.slice(1).map(meeting => storedMeeting(meeting, true)) },
    drafts: [...drafts],
    reports: [...reports],
    navigation: { activeId, route: route(), section, investigationView, meetingId: activeMeetingId, annualYear }
  };
}

function setWorkInert(value) {
  document.querySelectorAll(".app-header, .app-layout").forEach(element => { element.inert = value; });
}

function applySnapshot(value) {
  const valid = XLProEvaluationState.validateSnapshot(value);
  const materialized = XLProEvaluationState.materialize(valid, fixtureProjects, XLProMeetingWorkflow);
  workspace = valid.workspace;
  projects = materialized.projects.filter(record => examplesEnabled || record.localRecord);
  meetings = materialized.meetings;
  drafts.clear();
  reports.clear();
  valid.drafts.forEach(([id, text]) => drafts.set(id, text));
  valid.reports.forEach(([id, text]) => reports.set(id, text));
  activeId = valid.navigation.activeId;
  section = valid.navigation.section;
  investigationView = valid.navigation.investigationView;
  activeMeetingId = valid.navigation.meetingId;
  selectAvailableRecords();
  annualYear = valid.navigation.annualYear;
  removedClassification = null;
  annualFilters = { query: "", state: "__all", family: "__all", goal: "__all" };
  positions.clear();
  visibleKey = "";
  removedOutcome = null;
  history.replaceState(null, "", `#${valid.navigation.route}`);
}

const storageErrors = {
  STORAGE_ERROR: "La sauvegarde locale est inaccessible. Vérifie l’espace disque et les droits du profil, puis réessaie. Les modifications restent dans cette fenêtre.",
  CORRUPT_STATE: "La sauvegarde locale est endommagée. Elle n’a pas été remplacée par les exemples. Restaure un point précédent ou un fichier de sauvegarde externe après confirmation.",
  REVISION_CONFLICT: "Le profil a changé depuis sa lecture. Tes modifications n’ont pas écrasé l’autre version. Garde cette fenêtre ouverte pour préserver ton travail.",
  INVALID_STATE: "Le contenu ne respecte pas le format de cette version. Rien n’a été enregistré. Garde cette fenêtre ouverte.",
  INVALID_REVISION: "La révision locale est incohérente. Rien n’a été écrasé.",
  UNSUPPORTED_SCHEMA: "Ce profil appartient à une autre version du logiciel. Il n’a pas été modifié. Utilise une version compatible.",
  NO_CHECKPOINT: "Aucun point précédent n’est disponible. La sauvegarde actuelle n’a pas été remplacée.",
  UNTRUSTED_CALLER: "Cette fenêtre n’est pas autorisée à accéder au profil."
};
const backupErrors = {
  INVALID_BACKUP: "Ce fichier n’est pas une sauvegarde XLPro Integration valide. Choisis un export intact de cette évaluation.",
  UNSUPPORTED_BACKUP_VERSION: "Cette sauvegarde nécessite une autre version du logiciel. Utilise une version compatible ; aucun suivi n’a été remplacé.",
  BACKUP_INTEGRITY_ERROR: "Le contenu de la sauvegarde a changé ou est endommagé. Choisis une autre copie intacte. Rien n’a été remplacé.",
  BACKUP_TOO_LARGE: "La sauvegarde dépasse la limite de 16 Mo. Aucun fichier ni suivi n’a été remplacé.",
  BACKUP_FILE_CHANGED: "Le fichier a changé pendant sa lecture. Termine sa copie ou sa synchronisation, puis réessaie.",
  BACKUP_READ_ERROR: "Le fichier ne peut pas être lu. Vérifie sa présence, ses droits d’accès et la disponibilité de son emplacement.",
  BACKUP_WRITE_ERROR: "L’export n’a pas abouti. Vérifie les droits, l’espace disque ou choisis un autre emplacement. Le suivi local est conservé.",
  INVALID_BACKUP_PATH: "Choisis un fichier .json hors du dossier du logiciel et du profil local : la sauvegarde doit rester séparée.",
  BACKUP_BUSY: "Une sauvegarde externe est déjà en cours. Termine la fenêtre Windows avant de réessayer."
};
const dashboardImportErrors = {
  INVALID_DASHBOARD_EXPORT: "Ce fichier n’est pas un export complet reconnu du Dashboard. Réexporte le suivi en JSON depuis l’ancien outil ; une sauvegarde de cette évaluation est un autre format.",
  UNSUPPORTED_DASHBOARD_VERSION: "La version de cet export n’est pas prise en charge. Aucun contenu n’a été converti ni transféré.",
  DASHBOARD_TOO_LARGE: "Le fichier dépasse 16 Mo. L’analyse est arrêtée, sans modifier le fichier ni le profil.",
  DASHBOARD_TOO_COMPLEX: "L’export dépasse les limites du précontrôle : 1 000 entrées par collection et 50 000 entrées examinées. Aucune analyse partielle n’est présentée comme complète.",
  DASHBOARD_READ_ERROR: "Le fichier ne peut pas être lu. Vérifie sa présence, ses droits d’accès et la disponibilité de son emplacement.",
  DASHBOARD_FILE_CHANGED: "Le fichier a changé pendant sa lecture. Termine sa copie ou sa synchronisation, puis relance l’analyse."
};
const mergeErrors = {
  INVALID_MERGE_PLAN: "Le choix de fusion est invalide. Reprépare l’aperçu ; aucun dossier n’a été remplacé.",
  UNSUPPORTED_MERGE_CONTENT: "Cet export contient des données invalides ou des correspondances non représentables. La fusion est arrêtée en entier ; utilise l’analyse détaillée pour examiner les écarts.",
  STALE_MERGE_PLAN: "Cet aperçu n’est plus actuel. Reprépare la fusion pour comparer les références avec le profil à jour.",
  UNRESOLVED_MERGE: "Résous les conflits, recalcule l’aperçu et confirme sa vérification avant de continuer."
};
const importIssueLabels = {
  INVALID_FIELD: "Valeur ou format à corriger",
  MISSING_FIELD: "Champ obligatoire absent de l’export",
  UNKNOWN_FIELD: "Champ supplémentaire à préserver",
  IDENTITY_MAPPING: "Identité incompatible à faire correspondre",
  DUPLICATE_ID: "Identité répétée dans le fichier",
  DUPLICATE_REFERENCE: "Référence PV répétée dans le fichier",
  REFERENCE_CONFLICT: "Référence PV déjà occupée dans le logiciel",
  TARGET_ID_CONFLICT: "Identité déjà présente dans le profil",
  CAPACITY: "Capacité du profil dépassée en cas d’ajout",
  UNRESOLVED_CLASSIFICATION: "Ancien classement absent du catalogue exporté",
  REVERSED_SCHEDULE: "Échéance antérieure au début prévu",
  DEMO_RECORD: "Dossier d’exemple à distinguer du suivi réel",
  MISSING_ENVIRONMENT: "Environnement et contour non décrits par l’ancien format",
  DERIVED_PLANNED_YEAR: "Année prévue calculée par l’ancien outil, non stockée sur l’étape",
  MISSING_PLANNED_YEAR: "Année prévue impossible à déterminer sans décision",
  UNDATED_COMPLETION: "Étape terminée sans date de réalisation",
  DATE_ONLY_COMPLETION: "Jour de réalisation connu, mais aucun horodatage de clôture",
  NONCANONICAL_COMPLETION: "Date de réalisation nécessitant une conversion explicite",
  HISTORICAL_TIMESTAMP: "Réalisation hors de la chronologie enregistrée du dossier",
  UNFINISHED_COMPLETION: "Date conservée sur une étape non terminée",
  JOURNAL_DATE: "Date du journal incompatible avec la chronologie du dossier",
  JOURNAL_MEETING_LINK: "Lien du journal vers sa réunion à préserver",
  BROKEN_MEETING_LINK: "Réunion liée absente du fichier",
  MISSING_ITEM_HISTORY: "Historique antérieur non fourni : état connu conservable sans date inventée",
  INDEPENDENT_STATUS: "Statut indépendant représentable en mode manuel",
  MISSING_CLOSURE_TIMESTAMP: "Clôture non datée représentable sans date inventée",
  REVERSED_MEETING_SCHEDULE: "Fin de réunion antérieure à son début indiqué",
  DUPLICATE_PROJECT_LINK: "Dossier répété dans les liens d’une réunion",
  BROKEN_PROJECT_LINK: "Dossier lié absent du fichier",
  PROJECTED_OUTCOME: "Élément déjà transmis : correspondance nécessaire pour éviter les doublons",
  DUPLICATE_FAMILY: "Noms de famille équivalents dans l’export",
  CLASSIFICATION_CONFLICT: "Classement déjà présent : rapprochement nécessaire"
};

function showDashboardInspection(result) {
  const { report } = result;
  const counts = { projects: "Dossiers", steps: "Étapes", completedSteps: "Terminées", points: "Points du journal",
    items: "Anomalies / évolutions", meetings: "Réunions", outcomes: "Éléments de réunion", families: "Familles", goals: "Objectifs" };
  const region = document.querySelector("#dashboard-import-report");
  region.innerHTML = `<h3 id="dashboard-inspection-heading" tabindex="-1">${escapeHtml(result.fileName)}</h3>
    <p>${report.current.projects} dossier(s) et ${report.current.meetings} réunion(s) locale(s) déjà présents restent inchangés. Les trois dossiers d’exemple sont réservés.</p>
    <dl class="import-counts">${Object.entries(counts).map(([key, label]) => `<div><dt>${label}</dt><dd data-import-count="${key}">${report.counts[key]}</dd></div>`).join("")}</dl>
    <p><strong>${report.blockers} point(s) bloquant(s) · ${report.notices} repère(s) à confirmer.</strong> ${report.blockers ? "Le transfert doit attendre la résolution de ces écarts." : "Aucun écart détecté dans ce périmètre ; ce rapport ne valide pas à lui seul une migration."} Aucun import n’est exécuté par cette analyse.</p>
    <p id="dashboard-preview-stale" class="import-stale" role="status" hidden>Le profil a changé depuis cette analyse. Relance le contrôle avant de préparer un transfert.</p>
    ${report.issues.length ? `<ul class="import-issues">${report.issues.map(issue => {
      if (!importIssueLabels[issue.code]) throw new Error("Unknown import issue");
      return `<li data-import-issue="${issue.code}"><details><summary><span>${issue.severity === "notice" ? "À confirmer · " : ""}${importIssueLabels[issue.code]}</span><strong>${issue.count}</strong></summary><p>${issue.count > issue.paths.length ? `Premiers ${issue.paths.length} emplacements sur ${issue.count} :` : "Emplacements :"}</p><ul>${issue.paths.map(path => `<li><code>${escapeHtml(path)}</code></li>`).join("")}</ul></details></li>`;
    }).join("")}</ul>` : ""}
    <details class="import-projects"><summary>Consulter les dossiers du fichier (${report.counts.projects})</summary>
      <p>Les références ci-dessous sont celles de la source, pas de nouveaux numéros attribués. ${report.counts.projects > report.projects.length ? `Aperçu limité à ${report.projects.length} dossiers représentables ; les comptages portent sur toutes les entrées du fichier.` : ""}</p>
      <ol class="import-rows">${report.projects.map(project => `<li><span>${escapeHtml(project.reference)}</span><strong>${escapeHtml(project.title)}</strong><span>${project.steps} étape(s) · ${project.points} point(s) · ${project.items} élément(s)</span></li>`).join("")}</ol>
    </details>
    <details class="import-fingerprint"><summary>Identifier le fichier analysé</summary><p>Export version ${report.sourceVersion} · ${report.sourceBytes.toLocaleString("fr-FR")} octets · profil révision ${result.revision}.</p><p>SHA-256 : <code>${report.sourceDigest}</code></p><p>L’empreinte identifie les octets lus ; elle ne certifie pas l’auteur ni la fiabilité du fichier.</p></details>`;
  region.hidden = false;
  dashboardInspectionRevision = result.revision;
  document.querySelector("#dashboard-inspection-heading").focus({ preventScroll: true });
}

async function runDashboardInspection() {
  if (backupOperation) return;
  if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
  if (!document.querySelector("#record-editor").hidden) {
    const error = document.querySelector("#editor-error");
    error.textContent = "Valide ou annule ce formulaire avant d’analyser un ancien export.";
    error.hidden = false;
    return;
  }
  const status = document.querySelector("#dashboard-import-status");
  const error = document.querySelector("#dashboard-import-error");
  document.querySelector("#dashboard-import-report").hidden = true;
  dashboardInspectionRevision = null;
  error.hidden = true;
  backupOperation = true;
  setWorkInert(true);
  document.querySelectorAll("#desktop-storage button").forEach(button => { button.disabled = true; });
  try {
    status.textContent = "Vérification du profil local…";
    if (!profileLoaded || !await flushSave()) {
      status.textContent = "Le profil doit être lisible et son enregistrement confirmé pour comparer les références.";
      return;
    }
    status.textContent = "Choisis un export JSON dans Windows. Le fichier sera lu, pas importé.";
    const result = await desktop.inspectDashboard(revision);
    if (!result.ok) {
      status.textContent = result.code === "CANCELLED" ? "Analyse annulée · aucun transfert." : "Analyse non effectuée.";
      if (result.code !== "CANCELLED") {
        error.textContent = dashboardImportErrors[result.code] || backupErrors[result.code] ||
          storageErrors[result.code] || storageErrors.STORAGE_ERROR;
        error.hidden = false;
        if (result.code === "REVISION_CONFLICT") showStorageError(result.code);
      }
      return;
    }
    showDashboardInspection(result);
    status.textContent = "Analyse terminée en lecture seule. Aucun dossier n’a été ajouté ou remplacé.";
  } catch {
    status.textContent = "Analyse non confirmée.";
    error.textContent = "Le contrôle n’a pas pu aboutir. Le rapport ne doit pas servir de base à un transfert ; relance l’analyse.";
    error.hidden = false;
  } finally {
    backupOperation = false;
    document.querySelectorAll("#desktop-storage button").forEach(button => { button.disabled = false; });
    setWorkInert(!profileLoaded);
  }
}

function applyRestoredProfile(result) {
  applySnapshot(result.snapshot);
  revision = result.revision;
  persistedSnapshot = JSON.stringify(snapshot());
  lastSavedAt = result.savedAt;
  savedGeneration = editGeneration;
  profileLoaded = true;
  saveBlocked = false;
  render();
  savedStatus(result.savedAt);
}

function showMergePlan(result) {
  dashboardMergeState = result;
  const guard = document.querySelector("#tracking-error");
  if (guard) guard.hidden = true;
  const { preview } = result;
  const pv = number => `PV-${String(number).padStart(4, "0")}`;
  const region = document.querySelector("#dashboard-merge-preview");
  region.innerHTML = `<h3 tabindex="-1" id="merge-heading">Fusion de ${escapeHtml(result.fileName)}</h3>
    <p>Les ${preview.existing.projects} dossiers existants restent inchangés. Chaque ajout conserve son ancienne référence. Environnement : <strong>non renseigné</strong> · contour : <strong>non précisé</strong>.</p>
    <p>Reprise des dossiers, étapes, journaux, anomalies/évolutions et classements. Les dates historiques gardent leur précision ; une date absente reste inconnue. Les réunions sont conservées en archives en lecture seule, sans rejouer leurs anciennes transmissions.</p>
    <p id="merge-stale" class="import-stale" hidden>Le profil a changé. Reprépare la fusion ; cet aperçu ne peut plus être appliqué.</p>
    <form id="merge-decisions" class="merge-decisions">
      <h4>Références des dossiers</h4>
      ${preview.projects.map((project, index) => `<div class="merge-row" data-merge-kind="projects" data-source-id="${escapeHtml(project.id)}">
        <div><strong>${escapeHtml(project.title)}</strong><p>${pv(project.sourceNumber)} → ${project.targetNumber ? pv(project.targetNumber) : project.action === "skip" ? "Exclu du transfert" : "Décision requise"}${project.duplicate ? " · Déjà repris depuis cette identité source" : project.conflict ? " · Référence ou identité occupée" : ""}</p></div>
        <div><label for="merge-project-${index}">Choix pour ${pv(project.sourceNumber)}</label><select id="merge-project-${index}" name="action">
          <option value="" ${!project.action ? "selected" : ""}>Choisir…</option>
          <option value="keep" ${project.action === "keep" ? "selected" : ""} ${project.conflict || project.duplicate ? "disabled" : ""}>Ajouter avec la référence d’origine</option>
          <option value="renumber" ${project.action === "renumber" ? "selected" : ""} ${project.duplicate ? "disabled" : ""}>Ajouter avec une nouvelle référence PV</option>
          <option value="skip" ${project.action === "skip" ? "selected" : ""}>Ne pas transférer ce dossier</option>
        </select></div></div>`).join("")}
      ${["families", "goals"].map(key => `<h4>${key === "families" ? "Familles" : "Objectifs"}</h4>
        ${preview.catalogues[key].map((entity, index) => `<div class="merge-row" data-merge-kind="${key}" data-source-id="${escapeHtml(entity.id)}">
          <div><strong>${escapeHtml(entity.name)}</strong>${entity.year ? `<p>Source : ${entity.year} · cible ${entity.target ?? "non renseignée"}</p>` : ""}${entity.conflict ? "<p>Correspondance à confirmer, aucun rapprochement automatique.</p>" : ""}</div>
          <div><label for="merge-${key}-${index}">Choix de classement</label><select id="merge-${key}-${index}" name="mapping">
            <option value="" ${!entity.action ? "selected" : ""}>Choisir…</option>
            <option value="add" ${entity.action === "add" ? "selected" : ""}>Créer un classement distinct</option>
            ${preview.existing[key].map(existing => `<option value="reuse:${escapeHtml(existing.id)}" ${entity.action === "reuse" && entity.value === existing.id ? "selected" : ""}>Utiliser : ${escapeHtml(existing.name)}${existing.year ? ` · ${existing.year} · cible ${existing.target ?? "non renseignée"}` : ""}</option>`).join("")}
          </select><label for="merge-name-${key}-${index}">Nom du nouveau classement</label><input id="merge-name-${key}-${index}" name="newName" maxlength="${key === "families" ? 120 : 200}" value="${escapeHtml(entity.action === "add" ? entity.value : entity.name)}" ${entity.action !== "add" ? "disabled" : ""}></div></div>`).join("")}`).join("")}
      <p>Les dossiers exclus ne seront pas ajoutés. Les familles et objectifs choisis sont traités séparément ; réutiliser un objectif conserve son nom, son année et sa cible actuels au lieu de ceux de la source. Pour garder les deux versions, crée un classement distinct.</p>
      <button class="button" type="submit">Recalculer et vérifier l’aperçu</button>
    </form>
    <p class="merge-summary" role="status">${preview.conflicts.length ? `${preview.conflicts.length} conflit(s) à résoudre avant le transfert.` :
      `${preview.counts.projects} dossier(s), ${preview.counts.meetings ?? 0} réunion(s) archivée(s), ${preview.counts.families} famille(s) et ${preview.counts.goals} objectif(s) seront ajoutés.`}</p>
    ${preview.conflicts.some(conflict => conflict.code === "MEETING_PROJECT_EXCLUDED") ? "<p class='meeting-error'>Une réunion référence un dossier exclu. Réintègre ce dossier et recalcule l’aperçu ; aucune liaison ne sera supprimée implicitement.</p>" : ""}
    ${preview.conflicts.some(conflict => conflict.code === "MEETING_CONFLICT") ? "<p class='meeting-error'>Une identité de réunion entre en conflit avec le profil. Abandonne cet aperçu et fais vérifier cette identité ; aucune archive ne sera remplacée.</p>" : ""}
    <label class="merge-ack"><input id="merge-ack" type="checkbox"> J’ai vérifié les références, les exclusions, les classements et les environnements non renseignés.</label>
    <div class="form-actions"><button id="commit-dashboard-merge" class="button primary" disabled>Sauvegarder puis confirmer la fusion…</button>
      <button id="cancel-dashboard-merge" class="text-link">Abandonner cet aperçu</button></div>
    <details class="import-fingerprint"><summary>Fichier et profil comparés</summary><p>Révision ${result.revision} · SHA-256 <code>${preview.digest}</code>. L’aperçu est temporaire ; aucun transfert n’a encore eu lieu.</p></details>`;
  region.hidden = false;
  region.querySelectorAll("[data-merge-kind='families'], [data-merge-kind='goals']").forEach(row => {
    row.querySelector("select").addEventListener("change", event => {
      row.querySelector("input").disabled = event.target.value !== "add";
    });
  });
  region.querySelector("form").addEventListener("submit", event => {
    event.preventDefault();
    const decisions = { projects: [], families: [], goals: [] };
    for (const row of region.querySelectorAll("[data-merge-kind]")) {
      const key = row.dataset.mergeKind;
      if (key === "projects") decisions.projects.push({ id: row.dataset.sourceId, action: row.querySelector("select").value });
      else {
        const mapping = row.querySelector("select").value;
        decisions[key].push({ id: row.dataset.sourceId, action: mapping.startsWith("reuse:") ? "reuse" : mapping,
          value: mapping.startsWith("reuse:") ? mapping.slice(6) : row.querySelector("input").value });
      }
    }
    if ([...decisions.projects, ...decisions.families, ...decisions.goals].some(choice => !choice.action)) {
      const error = document.querySelector("#dashboard-import-error");
      error.textContent = "Choisis une réponse pour chaque conflit avant de recalculer l’aperçu.";
      error.hidden = false;
      return;
    }
    void runDashboardMerge("update", decisions);
  });
  region.querySelector("#merge-ack").addEventListener("change", syncMergeControls);
  region.querySelector("form").addEventListener("input", syncMergeControls);
  region.querySelector("#commit-dashboard-merge").addEventListener("click", () => { void runDashboardMerge("commit"); });
  region.querySelector("#cancel-dashboard-merge").addEventListener("click", () => { void runDashboardMerge("cancel"); });
  syncMergeControls();
  region.querySelector("h3").focus({ preventScroll: true });
}

function syncMergeControls() {
  const button = document.querySelector("#commit-dashboard-merge");
  if (!button) return;
  const stale = dashboardMergeState?.revision !== revision;
  document.querySelector("#merge-stale").hidden = !stale;
  button.disabled = backupOperation || stale || !dashboardMergeState?.preview.ready ||
    !dashboardMergeState.preview.changed || !document.querySelector("#merge-ack").checked ||
    document.querySelector("#merge-decisions").dataset.unsaved === "true";
}

async function runDashboardMerge(action, decisions) {
  if (backupOperation) return;
  const ownForm = document.querySelector("#merge-decisions");
  if (pendingLocalForms().some(form => !["update", "cancel"].includes(action) || form !== ownForm)) {
    warnUnsubmittedForm(); return;
  }
  if (!document.querySelector("#record-editor").hidden) {
    const error = document.querySelector("#editor-error");
    error.textContent = "Valide ou annule ce formulaire avant de préparer une fusion.";
    error.hidden = false; return;
  }
  const status = document.querySelector("#dashboard-import-status");
  const error = document.querySelector("#dashboard-import-error");
  backupOperation = true; error.hidden = true; setWorkInert(true);
  const formWasInert = ownForm?.inert;
  if (ownForm) ownForm.inert = true;
  document.querySelectorAll("#desktop-storage button").forEach(button => { button.disabled = true; });
  try {
    if (!profileLoaded || !await flushSave()) {
      status.textContent = "Enregistrement local non confirmé : la fusion est arrêtée.";
      return;
    }
    status.textContent = action === "commit" ? "Choisis une sauvegarde externe, puis confirme séparément la fusion dans Windows." :
      action === "prepare" ? "Choisis l’export JSON à fusionner. Aucun transfert à cette étape." : "Vérification de l’aperçu…";
    const input = { action, expectedRevision: revision };
    if (action !== "prepare") input.token = dashboardMergeState?.token;
    if (action === "update") input.decisions = decisions;
    if (action === "commit") input.acknowledged = document.querySelector("#merge-ack").checked;
    const result = await desktop.dashboardMerge(input);
    if (!result.ok) {
      status.textContent = result.code === "CANCELLED" ? "Opération annulée · aucun transfert." : "Fusion non effectuée.";
      if (result.code !== "CANCELLED") {
        error.textContent = mergeErrors[result.code] || dashboardImportErrors[result.code] ||
          backupErrors[result.code] || storageErrors[result.code] || storageErrors.STORAGE_ERROR;
        error.hidden = false;
      }
      if (action === "prepare" || ["STALE_MERGE_PLAN", "DASHBOARD_FILE_CHANGED", "REVISION_CONFLICT"].includes(result.code)) {
        dashboardMergeState = null;
        document.querySelector("#dashboard-merge-preview").hidden = true;
      }
      return;
    }
    if (action === "commit") {
      dashboardMergeState = null;
      document.querySelector("#dashboard-merge-preview").hidden = true;
      document.querySelector("#dashboard-merge-preview").innerHTML = "";
      applyRestoredProfile(result);
      status.textContent = `Fusion enregistrée : ${result.merged.projects} dossier(s) ajouté(s), aucun dossier remplacé. Sauvegarde préalable : ${result.backupFileName}.`;
    } else if (action === "cancel") {
      dashboardMergeState = null;
      document.querySelector("#dashboard-merge-preview").hidden = true;
      document.querySelector("#dashboard-merge-preview").innerHTML = "";
      status.textContent = "Aperçu abandonné · aucun transfert.";
    } else {
      showMergePlan(result);
      status.textContent = "Aperçu préparé. Résous les conflits et vérifie les choix avant toute fusion.";
    }
  } catch {
    status.textContent = "Résultat non confirmé.";
    error.textContent = "La préparation ou la confirmation n’a pas répondu correctement. Recharge le suivi avant de réessayer un transfert ; ne suppose pas qu’il a échoué.";
    error.hidden = false;
    dashboardMergeState = null;
    document.querySelector("#dashboard-merge-preview").hidden = true;
  } finally {
    backupOperation = false;
    if (ownForm) ownForm.inert = Boolean(formWasInert);
    document.querySelectorAll("#desktop-storage button").forEach(button => { button.disabled = false; });
    syncMergeControls(); setWorkInert(!profileLoaded);
  }
}

async function runBackup(importing) {
  if (backupOperation) return;
  if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
  if (!document.querySelector("#record-editor").hidden) {
    const error = document.querySelector("#editor-error");
    error.textContent = "Valide ou annule ce formulaire avant d’exporter ou de restaurer le suivi.";
    error.hidden = false;
    return;
  }
  const status = document.querySelector("#backup-status");
  const error = document.querySelector("#backup-error");
  error.hidden = true;
  backupOperation = true;
  setWorkInert(true);
  document.querySelectorAll("#desktop-storage button").forEach(button => { button.disabled = true; });
  status.textContent = "Préparation du suivi local…";
  try {
    if (profileLoaded && !await flushSave()) {
      status.textContent = "Opération arrêtée : l’enregistrement local n’est pas confirmé.";
      return;
    }
    if (!profileLoaded && !importing) {
      error.textContent = "Le profil doit être lisible avant son export. Tu peux restaurer un fichier externe valide.";
      error.hidden = false;
      status.textContent = "";
      return;
    }
    status.textContent = importing ? "Choisis la sauvegarde dans Windows, puis confirme le remplacement." :
      "Choisis où conserver la sauvegarde dans Windows…";
    const result = importing ? await desktop.importBackup(profileLoaded ? revision : null) : await desktop.exportBackup(revision);
    if (!result.ok) {
      status.textContent = result.code === "CANCELLED" ? "Opération annulée · suivi local inchangé." : "Opération non effectuée.";
      if (result.code !== "CANCELLED") {
        error.textContent = backupErrors[result.code] || storageErrors[result.code] || storageErrors.STORAGE_ERROR;
        error.hidden = false;
        if (result.code === "REVISION_CONFLICT") showStorageError(result.code);
      }
      return;
    }
    if (importing) applyRestoredProfile(result);
    status.textContent = importing ? `Suivi restauré depuis ${result.fileName}. Le fichier source est conservé.` :
      `Sauvegarde créée : ${result.fileName}. Conserve ce fichier séparément du profil local.`;
  } catch {
    status.textContent = "Opération non confirmée.";
    error.textContent = "La fenêtre de sauvegarde n’a pas répondu correctement. Vérifie l’état du profil avant de réessayer.";
    error.hidden = false;
  } finally {
    backupOperation = false;
    document.querySelectorAll("#desktop-storage button").forEach(button => { button.disabled = false; });
    setWorkInert(!profileLoaded);
  }
}

function showStorageError(code) {
  lastStorageError = code;
  saveBlocked = true;
  document.querySelector("#save-status").textContent = "Sauvegarde non confirmée";
  const message = document.querySelector("#save-error");
  message.textContent = storageErrors[code] || storageErrors.STORAGE_ERROR;
  message.hidden = false;
  document.querySelector("#retry-save").hidden = false;
  if (closingRequested) document.querySelector("#close-without-saving").hidden = false;
}

function savedStatus(savedAt) {
  document.querySelector("#save-status").textContent = `Enregistré sur cet appareil · ${new Date(savedAt).toLocaleTimeString("fr-FR")}`;
  document.querySelector("#save-error").hidden = true;
  document.querySelector("#retry-save").hidden = true;
  document.querySelector("#close-without-saving").hidden = true;
  const stale = document.querySelector("#dashboard-preview-stale");
  if (stale) stale.hidden = dashboardInspectionRevision === revision;
  syncMergeControls();
}

function scheduleSave() {
  if (!desktop || !profileLoaded) return;
  if (editGeneration === savedGeneration && JSON.stringify(snapshot()) === persistedSnapshot) return;
  editGeneration += 1;
  if (saveBlocked) return;
  document.querySelector("#save-status").textContent = "Modifications à enregistrer…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void flushSave(); }, 300);
}

async function flushSave() {
  if (!desktop || !profileLoaded || saveBlocked) return false;
  clearTimeout(saveTimer);
  if (savePromise) return savePromise;
  savePromise = (async () => {
    while (savedGeneration !== editGeneration) {
      const generation = editGeneration;
      const state = snapshot();
      if (JSON.stringify(state) === persistedSnapshot) {
        savedGeneration = generation;
        savedStatus(lastSavedAt);
        continue;
      }
      document.querySelector("#save-status").textContent = "Enregistrement local…";
      let result;
      try {
        result = await desktop.save(state, revision);
      } catch {
        showStorageError("STORAGE_ERROR");
        return false;
      }
      if (!result.ok) {
        showStorageError(result.code);
        return false;
      }
      revision = result.revision;
      persistedSnapshot = JSON.stringify(state);
      lastSavedAt = result.savedAt;
      savedGeneration = generation;
      savedStatus(result.savedAt);
    }
    savedStatus(lastSavedAt);
    return true;
  })();
  try {
    return await savePromise;
  } finally {
    savePromise = null;
  }
}

async function loadProfile() {
  setWorkInert(true);
  let result;
  try {
    result = await desktop.load();
  } catch {
    showStorageError("STORAGE_ERROR");
    return;
  }
  examplesEnabled = result.examplesEnabled === true;
  if (!result.ok) {
    showStorageError(result.code);
    return;
  }
  try {
    applySnapshot(result.snapshot);
  } catch (error) {
    if (error.code !== "INVALID_STATE") throw error;
    showStorageError("CORRUPT_STATE");
    return;
  }
  revision = result.revision;
  persistedSnapshot = JSON.stringify(snapshot());
  lastSavedAt = result.savedAt;
  profileLoaded = true;
  saveBlocked = false;
  render();
  savedStatus(result.savedAt);
  setWorkInert(false);
}

function syncDesktopCopy() {
  if (!desktop) return;
  document.querySelector(".preview-notice").hidden = true;
  const messages = [
    [".report-note", "Brouillon enregistré localement après confirmation dans la barre de sauvegarde."],
    [".return-notice > span", "Retour conservé dans ce profil local d’évaluation après sauvegarde."],
    [".meeting-temporary", "Compte rendu et ajouts conservés dans le profil local après sauvegarde. Cette réunion n’envoie aucune invitation et ne déclenche aucune opération XLPro."],
    [".content-footer > span", "Évaluation Windows · profil local distinct des outils existants"]
  ];
  messages.forEach(([selector, text]) => {
    const element = document.querySelector(selector);
    if (element) element.textContent = text;
  });
  if (currentMeeting()?.closedAt && !currentMeeting().dashboardSource && ["meetings", "meeting-review"].includes(route())) {
    document.querySelector(".meeting-header p").textContent = "Les éléments liés sont visibles dans leurs dossiers. Leur sauvegarde est indiquée dans la barre du profil local.";
  }
}

const icons = {
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
  scope: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></svg>'
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function project() {
  return projects.find(record => record.id === activeId);
}

function currentMeeting() {
  return availableMeetings().find(meeting => meeting.id === activeMeetingId);
}

function availableMeetings() {
  const legacyLinked = workspace.projects.some(record =>
    meetings[0].outcomes.some(outcome => outcome.projectId === record.id) ||
    record.steps.some(step => step.source?.meetingId === "demo-integration-meeting") ||
    record.points.some(point => point.meetingId === "demo-integration-meeting"));
  return meetings.filter(meeting => examplesEnabled || meeting.id !== "demo-integration-meeting" || legacyLinked);
}

function selectAvailableRecords() {
  if (!project()) activeId = projects[0]?.id || "demo-envelope";
  if (!currentMeeting()) activeMeetingId = availableMeetings()[0]?.id || "demo-integration-meeting";
}

function refreshWorkspace(next = workspace) {
  const value = snapshot();
  value.workspace = { ...next, meetings: value.workspace.meetings };
  const valid = XLProEvaluationState.validateSnapshot(value);
  const materialized = XLProEvaluationState.materialize(valid, fixtureProjects, XLProMeetingWorkflow);
  workspace = valid.workspace;
  projects = materialized.projects.filter(record => examplesEnabled || record.localRecord);
  meetings = materialized.meetings;
  selectAvailableRecords();
}

function route() {
  const value = location.hash.slice(1);
  return ["assistant", "dossier", "planning", "annual", "meetings", "meeting-review", "about"].includes(value) ? value : "dashboard";
}

function announce(message) {
  document.querySelector("#announcer").textContent = message;
}

const trackingMessages = {
  LINKED_RECORD: "Cet élément conserve un lien de réunion ou une archive clôturée. Il n’est pas retiré ; poursuis dans un nouveau brouillon ou termine le dossier sans effacer sa provenance.",
  INVALID_REMOVAL: "L’élément n’est plus disponible, ou sa restauration entrerait en conflit. Aucun autre enregistrement n’a été remplacé.",
  INVALID_PROJECT_POSITION: "La position a changé. Actualise le tableau avant de déplacer le dossier.",
  INVALID_WORKSPACE: "Le contenu est invalide ou une limite est atteinte : 200 dossiers ; 100 étapes, points manuels ou anomalies/évolutions par dossier ; 100 réunions ; 100 événements d’état par élément. Corrige le formulaire sans fermer cette fenêtre.",
  INVALID_STEP: "Une étape doit contenir 1 à 2 000 caractères. Le texte provenant d’une réunion reste attaché à son compte rendu.",
  INVALID_POINT: "Choisis un type de point et saisis un texte de 1 à 2 000 caractères, pas uniquement des espaces.",
  INVALID_ITEM: "Vérifie le type, le statut et le titre de l’élément. Le titre et la référence sont limités à 160 caractères ; le titre ne peut pas être vide.",
  MISSING_ITEM: "Cet élément n’est plus disponible. Recharge le profil avant de poursuivre.",
  MISSING_PROJECT: "Ce dossier n’est plus disponible. Recharge le profil avant de poursuivre.",
  MISSING_STEP: "Cette étape n’est plus disponible.",
  INVALID_ORDER: "Cette étape ne peut pas être déplacée dans cette direction.",
  DUPLICATE_ID: "Cette identité existe déjà. Rien n’a été ajouté.",
  INVALID_TIMESTAMP: "La date est incohérente. Vérifie l’horloge avant de réessayer.",
  INVALID_SCHEDULE: "Choisis une priorité valide et des dates complètes. L’échéance ne peut pas précéder le début ; les deux dates peuvent rester vides.",
  INVALID_PLANNING_DAY: "La date de référence du planning est invalide. Vérifie l’horloge avant de réessayer.",
  INVALID_CLASSIFICATION: "Vérifie le nom, les classements, l’année entière entre 1900 et 9999 et la cible facultative : un entier positif, sans dépasser 9 007 199 254 740 991. Limites : 100 familles et 200 objectifs.",
  INVALID_NOTES: "Les notes doivent rester du texte, sans dépasser 20 000 caractères. Le contenu précédent reste conservé.",
  INVALID_POINT_AUTHOR: "L’auteur facultatif doit rester du texte de 160 caractères au plus. Aucun nom n’est déduit de ton compte Windows.",
  INVALID_STATUS_MODE: "Choisis le fonctionnement automatique ou un statut manuel explicite. Aucun état d’étape ne sera modifié.",
  INVALID_PROJECT_STATUS: "Choisis un statut de dossier : À faire, En cours ou Terminé.",
  INVALID_MEETING_DETAILS: "Vérifie les repères : lieu et participants de 160 caractères au plus, 100 participants, 200 dossiers liés, ordre du jour de 4 000 caractères et notes de 20 000 caractères au plus.",
  INVALID_MEETING_SCHEDULE: "La fin indiquée ne peut pas précéder le début de la réunion. Ces heures restent locales, sans conversion de fuseau.",
  MISSING_MEETING: "Cette réunion n’existe plus dans ce profil. Les autres réunions restent inchangées.",
  MEETING_CLOSED: "Les minutes sont clôturées et restent en lecture seule. Leurs repères et auteurs ne sont pas réécrits.",
  DUPLICATE_FAMILY: "Cette famille existe déjà. Choisis un autre nom ou renomme la famille existante.",
  MISSING_CLASSIFICATION: "Ce classement n’existe plus. Tes dossiers et étapes restent conservés.",
  INVALID_ANNUAL_YEAR: "Choisis une année entière entre 1900 et 9999.",
  INVALID_COMPLETION_DATE: "Choisis une date de réalisation valide entre le 01/01/1900 et aujourd’hui. Elle peut précéder la création du dossier, pas être dans le futur.",
  STEP_NOT_COMPLETED: "Seule une étape déjà terminée peut recevoir une correction de date. Enregistre d’abord son statut.",
  INVALID_TIME_ZONE: "Le fuseau horaire du bilan est invalide. Vérifie la configuration de cet appareil."
};

function trackingError(error, target = "#tracking-error") {
  if (!(error instanceof XLProTrackingWorkflow.TrackingError) && !(error instanceof XLProEvaluationState.StateValidationError)) throw error;
  const alert = document.querySelector(target);
  alert.textContent = trackingMessages[error.code] || trackingMessages.INVALID_WORKSPACE;
  alert.hidden = false;
  alert.scrollIntoView({ block: "nearest", behavior: "instant" });
}

function runTracking(operation, after = () => {}) {
  try {
    const next = operation();
    refreshWorkspace(next);
    render();
    after();
    return true;
  } catch (error) {
    trackingError(error);
    return false;
  }
}

function closeEditor() {
  const editor = document.querySelector("#record-editor");
  editor.hidden = true;
  editor.innerHTML = "";
  editorDirty = false;
  sheet.hidden = false;
  document.querySelectorAll(".app-header, .dossier-index, #tracking-nav").forEach(element => { element.inert = false; });
  render();
  if (editorReturnFocus?.isConnected) editorReturnFocus.focus({ preventScroll: true });
  else main.focus({ preventScroll: true });
}

function pendingLocalForms() {
  return [...document.querySelectorAll("#sheet form[data-unsaved='true'], #merge-decisions[data-unsaved='true']")];
}

function warnUnsubmittedForm() {
  const alert = document.querySelector("#tracking-error");
  alert.textContent = "Des modifications de formulaire ne sont pas enregistrées. Valide-les ou annule-les avant de changer de vue.";
  alert.hidden = false;
  alert.scrollIntoView({ block: "nearest", behavior: "instant" });
}

function openProjectEditor(projectId) {
  if (desktop && !profileLoaded) return;
  const record = workspace.projects.find(entry => entry.id === projectId);
  if (projectId && !record) return;
  editorReturnFocus = document.activeElement;
  const value = record || { title: "", description: "", scope: "local", contour: "Non précisé", family: "", activity: "",
    priority: 2, start: "", due: "" };
  const editorProjectId = record?.id || crypto.randomUUID();
  let submitted = false;
  const editor = document.querySelector("#record-editor");
  editor.innerHTML = `<header class="editor-heading"><h1 id="editor-heading">${record ? "Modifier le dossier." : "Nouveau dossier."}</h1><p>${record ? `La référence PV-${String(record.num).padStart(4, "0")} et les liens ne changent pas.` : "Un objectif clair, puis une première étape. La référence est attribuée à la création."}</p></header>
    <form id="project-form" class="record-form">
      <label class="wide">Titre du dossier<input name="title" maxlength="160" required value="${escapeHtml(value.title)}" autocomplete="off"></label>
      <label class="wide">Besoin et résultat attendu<textarea name="description" maxlength="4000" rows="4">${escapeHtml(value.description)}</textarea></label>
      <div class="form-field"><label for="project-scope">Environnement</label><select id="project-scope" name="scope"><option value="unknown" ${value.scope === "unknown" ? "selected" : ""}>Non renseigné</option><option value="local" ${value.scope === "local" ? "selected" : ""}>Base locale</option><option value="global" ${value.scope === "global" ? "selected" : ""}>Base globale · aucun accès accordé</option></select></div>
      <div class="form-field"><label for="project-contour">Contour</label><select id="project-contour" name="contour">${["Non précisé", "Dev", "Fra", "Ftp", "Ita"].map(contour => `<option ${value.contour === contour ? "selected" : ""}>${contour}</option>`).join("")}</select></div>
      <label>Famille (repère libre)<input name="family" maxlength="80" value="${escapeHtml(value.family)}" autocomplete="off"></label>
      <label>Activité<input name="activity" maxlength="80" value="${escapeHtml(value.activity)}" autocomplete="off"></label>
      <fieldset class="schedule-fields wide"><legend>Priorité et planning</legend>
        <div class="form-field"><label for="project-priority">Priorité</label><select id="project-priority" name="priority">${Object.entries(priorityLabels).map(([priority, label]) => `<option value="${priority}" ${Number(priority) === value.priority ? "selected" : ""}>${label}</option>`).join("")}</select></div>
        <label>Début prévu<input type="date" name="start" min="0001-01-01" max="9999-12-31" value="${value.start}"></label>
        <label>Échéance<input type="date" name="due" min="0001-01-01" max="9999-12-31" value="${value.due}"></label>
        <p class="form-note wide">Dates facultatives, sans heure. Une échéance dépassée reste un repère : elle ne change pas l’avancement des étapes.</p>
      </fieldset>
      <fieldset class="classification-fields wide"><legend>Classement du bilan annuel</legend>
        <label>Famille du bilan<select name="familyId">${classificationOptions("family", value.familyId)}</select></label>
        <label>Objectif du dossier<select name="goalId">${classificationOptions("goal", value.goalId)}</select></label>
        <p class="form-note wide">Ces valeurs sont transmises aux étapes sans exception individuelle. Le repère libre ci-dessus reste distinct ; aucune famille n’est créée à partir de son texte. Gère les classements depuis le Bilan annuel.</p>
      </fieldset>
      <p class="form-note wide">Le formulaire n’est pas enregistré avant validation. Ce suivi local n’exécute aucune opération XLPro. N’y saisis ni secret ni donnée sensible.</p>
      <p id="editor-error" class="meeting-error wide" role="alert" hidden></p>
      <div class="form-actions wide"><button class="button primary" type="submit">${record ? "Enregistrer le dossier" : "Créer le dossier"}</button><button class="button" type="button" id="cancel-editor">Annuler</button></div>
    </form>`;
  editor.hidden = false;
  sheet.hidden = true;
  document.querySelectorAll(".app-header, .dossier-index, #tracking-nav").forEach(element => { element.inert = true; });
  const form = editor.querySelector("form");
  form.addEventListener("input", () => { editorDirty = true; document.querySelector("#editor-error").hidden = true; });
  editor.querySelector("#cancel-editor").addEventListener("click", closeEditor);
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (submitted) return;
    const input = Object.fromEntries(new FormData(form));
    input.priority = Number(input.priority);
    if (!input.title.trim()) {
      document.querySelector("#editor-error").textContent = "Ajoute un titre, pas uniquement des espaces.";
      document.querySelector("#editor-error").hidden = false;
      form.elements.title.focus();
      return;
    }
    try {
      const id = editorProjectId;
      const now = new Date().toISOString();
      const next = record ? XLProTrackingWorkflow.updateProject(workspace, id, input, now) :
        XLProTrackingWorkflow.createProject(workspace, input, id, now);
      refreshWorkspace(next);
      submitted = true;
      activeId = id;
      section = "steps";
      search.value = "";
      history.replaceState(null, "", "#dossier");
      closeEditor();
      main.focus({ preventScroll: true });
      announce(record ? "Dossier modifié. Vérifie la confirmation de sauvegarde." : "Dossier créé. Ajoute sa première étape.");
    } catch (error) { trackingError(error, "#editor-error"); }
  });
  editor.querySelector("input").focus();
  main.scrollIntoView({ block: "start", behavior: "instant" });
}

function sourceLink(meetingId) {
  const meeting = meetings.find(entry => entry.id === meetingId);
  return `<button class="text-link" data-source-meeting="${meetingId}">Source : ${escapeHtml(meeting?.title || "réunion")} →</button>`;
}

function editableStep(record, step, index, length) {
  const model = workspace.projects.find(entry => entry.id === record.id).steps.find(entry => entry.id === step[5]);
  const recordedDay = model.doneAt ? XLProTrackingWorkflow.calendarDay(model.doneAt, deviceTimeZone()) :
    /^\d{4}-\d\d-\d\d$/.test(model.dashboardSource?.doneAt ?? "") ? model.dashboardSource.doneAt : "";
  return `<form class="step-edit" data-edit-step="${model.id}">
    <label>Texte de l’étape ${index + 1}<textarea name="text" maxlength="2000" rows="2" required ${model.source ? "readonly" : ""}>${escapeHtml(model.text)}</textarea></label>
    ${model.source ? '<p class="form-note">Texte conservé depuis la réunion source. Le statut reste modifiable.</p>' : ""}
    <label>Statut de l’étape ${index + 1}<select name="state">${Object.entries({ todo: "À faire", wip: "En cours", ok: "Terminée", blocked: "Bloquée" }).map(([state, label]) => `<option value="${state}" ${model.state === state ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    ${model.state === "ok" ? `<fieldset class="completion-fields"><legend>Réalisation de cette étape</legend>
      <p class="form-note">${model.doneAt ? `Clôture enregistrée le <time datetime="${model.doneAt}">${formatDate(model.doneAt)}</time>. Cette heure et la clôture du dossier restent conservées.` : recordedDay ? `Jour de réalisation repris de la source : ${formatDay(recordedDay)}. Heure non renseignée.` : "Réalisation reprise de la source, date et heure non renseignées. Aucune clôture fictive n’est créée."}</p>
      <label class="completion-toggle"><input type="checkbox" name="correctCompletion" ${model.completedOn ? "checked" : ""}> Corriger la date de réalisation pour le bilan</label>
      <label>Date de réalisation de l’étape ${index + 1}<input type="date" name="completedOn" min="1900-01-01" max="${localDay()}" required value="${model.completedOn || recordedDay}" ${model.completedOn ? "" : "disabled"}></label>
      <p class="form-note">Sans correction : ${recordedDay ? formatDay(recordedDay) : "date non renseignée"}${model.doneAt ? `, selon le fuseau ${escapeHtml(deviceTimeZone())}` : ""}. Une correction conserve le jour choisi quel que soit le fuseau. Décoche pour revenir à la source ; rouvrir l’étape retire la correction.</p>
    </fieldset>` : ""}
    <fieldset class="classification-fields"><legend>Classement de cette étape</legend>
      <label>Année prévue<input name="year" type="number" min="1900" max="9999" step="1" required value="${model.year}"></label>
      <label>Famille de l’étape<select name="familyId">${classificationOptions("family", model.familyId, true)}</select></label>
      <label>Objectif de l’étape<select name="goalId">${classificationOptions("goal", model.goalId, true)}</select></label>
      <p class="form-note wide">Une étape terminée est comptée dans son année de réalisation, sans changer l’année prévue. « Sans classement » est une exception, pas un héritage.</p>
    </fieldset>
    <div class="form-actions"><button class="button" type="submit">Enregistrer l’étape ${index + 1}</button><button class="text-link" type="reset">Annuler les modifications</button><button class="text-link" type="button" data-move-step="${model.id}" data-direction="-1" aria-label="Monter l’étape ${index + 1}" ${index === 0 ? "disabled" : ""}>↑ Monter</button><button class="text-link" type="button" data-move-step="${model.id}" data-direction="1" aria-label="Descendre l’étape ${index + 1}" ${index === length - 1 ? "disabled" : ""}>↓ Descendre</button></div>
    </form>`;
}

function formatDate(value) {
  return new Date(value).toLocaleString("fr-FR");
}

function localDay() {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function deviceTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function formatDay(value) {
  return value ? value.split("-").reverse().join("/") : "Non renseignée";
}

function deadlineLabel(row) {
  return row.group === "done" ? "Dossier terminé" : row.group === "overdue" ? `En retard de ${-row.daysRemaining} j` :
    row.group === "today" ? "Échéance aujourd’hui" : row.daysRemaining === null ? "Sans échéance" : `Dans ${row.daysRemaining} j`;
}

function scheduleSummary(record) {
  const row = planningRows.find(entry => entry.id === record.id);
  if (!row) return "";
  return `<div class="dossier-schedule"><span class="priority-label">Priorité ${priorityLabels[row.priority].toLocaleLowerCase("fr")}</span>
    ${row.start ? `<span>Début prévu : <time datetime="${row.start}">${formatDay(row.start)}</time></span>` : ""}
    <span class="${["overdue", "today"].includes(row.group) ? "deadline-alert" : ""}">${row.due ? `Échéance : <time datetime="${row.due}">${formatDay(row.due)}</time> · ` : ""}${deadlineLabel(row)}</span><a class="text-link" href="#planning">Voir le planning →</a></div>`;
}

function planningView() {
  const visible = planningRows.filter(row => showDonePlanning || row.group !== "done");
  return `<header class="meeting-header"><div><h1>Planning.</h1><p>Les échéances d’abord. La priorité départage les dossiers à date égale.</p></div><button class="button" data-new-project>+ Nouveau dossier</button></header>
    <div class="planning-controls"><p>Au <time datetime="${displayedDay}">${formatDay(displayedDay)}</time> · jour local de cet appareil</p><label><input id="planning-show-done" type="checkbox" ${showDonePlanning ? "checked" : ""}> Inclure les dossiers terminés</label></div>
    <p class="view-note planning-note">Uniquement tes dossiers suivis, sans les exemples. Les dates restent facultatives ; aucun calendrier externe ni déplacement automatique d’échéance.</p>
    ${!visible.length ? `<section class="planning-empty"><h2>${planningRows.length ? "Tous les dossiers sont terminés." : "Aucun dossier local à planifier."}</h2><p>${planningRows.length ? "Active l’affichage des dossiers terminés pour les consulter." : "Crée un dossier, puis précise une priorité et, si nécessaire, ses dates. Aucune date n’est inventée."}</p></section>` : ""}
    ${planningTimeline(visible)}
    ${Object.entries(planningLabels).map(([group, label]) => {
      const rows = visible.filter(row => row.group === group);
      if (!rows.length) return "";
      return `<section class="planning-group" data-planning-group="${group}"><div class="section-heading"><h2>${label}</h2><span>${rows.length} dossier(s)</span></div><ol>${rows.map(row => {
        const record = projects.find(entry => entry.id === row.id);
        return `<li class="planning-row" data-planned-project="${row.id}"><div class="planning-identity"><span class="reference-badge">${record.reference}</span><button class="planning-project" data-open-project="${row.id}">${escapeHtml(record.title)}</button><span class="planning-progress">${row.completedSteps}/${row.totalSteps} étapes terminées${row.blocked ? " · étape bloquée" : ""}</span></div>
          <div class="planning-dates"><span>Début : ${row.start ? `<time datetime="${row.start}">${formatDay(row.start)}</time>` : "non renseigné"}</span><span>Échéance : ${row.due ? `<time datetime="${row.due}">${formatDay(row.due)}</time>` : "non renseignée"}</span></div>
          <div class="planning-state"><span class="priority-label">Priorité ${priorityLabels[row.priority].toLocaleLowerCase("fr")}</span><span class="${["overdue", "today"].includes(group) ? "deadline-alert" : ""}">${deadlineLabel(row)}</span><span>${record.status}</span></div></li>`;
      }).join("")}</ol></section>`;
    }).join("")}`;
}

function dailyPlanning() {
  const attention = planningRows.filter(row => row.group !== "done" &&
    (["overdue", "today", "upcoming"].includes(row.group) || row.priority === 1 || row.blocked ||
      workspace.projects.find(project => project.id === row.id)?.items.some(item => item.type === "bug" && item.state !== "done")));
  const rank = row => row.blocked ? 0 : row.group === "overdue" ? 1 : row.group === "today" ? 2 :
    workspace.projects.find(project => project.id === row.id)?.items.some(item => item.type === "bug" && item.state !== "done") ? 3 : 4;
  attention.sort((a, b) => rank(a) - rank(b) || a.priority - b.priority || (a.due || "9999").localeCompare(b.due || "9999"));
  if (!attention.length) return "";
  return `<section class="daily-planning"><div class="section-heading"><h2>Échéances et priorités à reprendre</h2><a href="#planning" class="text-link">Tout le planning →</a></div><p class="form-note">Blocages, retards, échéances du jour, anomalies puis priorités. Ce classement n’exécute aucune action.</p><ul>${attention.slice(0, 5).map(row => {
    const record = projects.find(entry => entry.id === row.id);
    return `<li><button class="text-link" data-open-project="${row.id}">${record.reference} · ${escapeHtml(record.title)}</button><span class="${["overdue", "today"].includes(row.group) ? "deadline-alert" : ""}">${deadlineLabel(row)} · priorité ${priorityLabels[row.priority].toLocaleLowerCase("fr")}</span></li>`;
  }).join("")}</ul>${attention.length > 5 ? `<p class="form-note">${attention.length - 5} autre(s) dossier(s) à consulter dans le planning.</p>` : ""}</section>`;
}

function classificationOptions(kind, value, inherit = false) {
  const entries = kind === "family" ? workspace.families : workspace.goals;
  return `${inherit ? `<option value="__inherit" ${value === undefined ? "selected" : ""}>Classement du dossier (hériter)</option>` : ""}
    <option value="" ${value === "" || (!inherit && value === undefined) ? "selected" : ""}>Sans ${kind === "family" ? "famille" : "objectif"}${inherit ? " (exception)" : ""}</option>
    ${value && !entries.some(entry => entry.id === value) ? `<option value="${value}" selected>Classement retiré · non compté</option>` : ""}
    ${entries.map(entry => `<option value="${entry.id}" ${value === entry.id ? "selected" : ""}>${kind === "goal" ? `${entry.year} · ` : ""}${escapeHtml(entry.name)}</option>`).join("")}`;
}

function annualProjection() {
  return XLProAnnualWorkflow.annualWorkspace(workspace, annualYear ?? new Date().getFullYear(),
    Intl.DateTimeFormat().resolvedOptions().timeZone);
}

function annualTasksMarkup(annual) {
  const rows = annual.rows.filter(row =>
    (annualFilters.state === "__all" || row.state === annualFilters.state) &&
    (annualFilters.family === "__all" || row.familyId === annualFilters.family) &&
    (annualFilters.goal === "__all" || row.goalId === annualFilters.goal) &&
    `${row.text} ${row.projectTitle} PV-${String(row.projectNum).padStart(4, "0")}`.toLocaleLowerCase("fr")
      .includes(annualFilters.query.trim().toLocaleLowerCase("fr")));
  const labels = { todo: "À faire", wip: "En cours", ok: "Terminée", blocked: "Bloquée" };
  return `<div class="section-heading"><h2>Étapes de ${annual.year}</h2><span>${rows.length} affichée(s) / ${annual.rows.length}</span></div>
    ${!rows.length ? `<p class="tracking-empty">${annual.rows.length ? "Aucune étape ne correspond aux filtres." : "Aucune étape comptée cette année. Ajoute une étape à un dossier ou modifie son année prévue depuis sa fiche."}</p>` : ""}
    <ol class="annual-tasks">${rows.map(row => `<li class="annual-task"><div><span class="entry-origin">PV-${String(row.projectNum).padStart(4, "0")} · ${escapeHtml(row.projectTitle)}</span>
      <h3>${escapeHtml(row.text)}</h3><p>${row.completionDay ? `Réalisée le ${formatDay(row.completionDay)}${row.completionCorrected ? " · date corrigée" : ""} · prévue en ${row.plannedYear}` : `Prévue en ${row.plannedYear}`} · ${labels[row.state]}</p>
      <p>${escapeHtml(workspace.families.find(entry => entry.id === row.familyId)?.name || "Sans famille")} · ${escapeHtml(workspace.goals.find(entry => entry.id === row.goalId)?.name || "Sans objectif")}</p></div>
      <button class="button" data-open-project="${row.projectId}" data-step-target="${row.stepId}">Ouvrir l’étape</button></li>`).join("")}</ol>`;
}

function catalogueMarkup(kind, annual) {
  const entries = kind === "family" ? workspace.families : workspace.goals;
  const label = kind === "family" ? "famille" : "objectif";
  const fields = (entry, suffix) => `<label>Nom ${kind === "family" ? "de la famille" : "de l’objectif"}<input name="name" required maxlength="${kind === "family" ? 120 : 200}" value="${escapeHtml(entry?.name || "")}" autocomplete="off" aria-label="Nom ${label} ${suffix}"></label>${kind === "goal" ? `<label>Année de l’objectif<input type="number" name="year" min="1900" max="9999" step="1" required value="${entry?.year || annual.year}" aria-label="Année objectif ${suffix}"></label><label class="wide">Cible annuelle (facultative)<input type="number" name="target" min="1" max="9007199254740991" step="1" value="${entry?.target ?? ""}" aria-label="Cible objectif ${suffix}"></label><p class="form-note wide">Nombre d’étapes terminées rattachées à cet objectif pendant son année. Laisse vide pour ne fixer aucune cible. Ce repère ne modifie ni les dates ni l’avancement.</p>` : ""}`;
  return `<section class="annual-catalogue"><h3>${kind === "family" ? "Familles communes" : "Objectifs annuels"}</h3>
    <form class="local-record-form" data-classification-kind="${kind}">${fields(null, "nouveau")}
      <div class="form-actions"><button class="button" type="submit">Créer ${kind === "family" ? "la famille" : "l’objectif"}</button><button type="reset" class="text-link">Effacer le brouillon</button></div></form>
    <ul>${entries.map(entry => `<li><details><summary>${kind === "goal" ? `${entry.year} · ` : ""}${escapeHtml(entry.name)} · modifier</summary>
      <form class="local-record-form" data-classification-kind="${kind}" data-classification-id="${entry.id}">${fields(entry, entry.id)}
        <div class="form-actions"><button class="button" type="submit">Enregistrer ${kind === "family" ? "la famille" : "l’objectif"}</button><button type="reset" class="text-link">Annuler les modifications</button></div></form>
      <details class="classification-removal"><summary>Retirer ${kind === "family" ? "cette famille" : "cet objectif"}</summary><p>Le classement sort du bilan, mais aucun dossier ni aucune étape n’est supprimé. Les références sont conservées ; une annulation reste disponible dans cette fenêtre jusqu’au prochain retrait.</p><button class="button" data-remove-kind="${kind}" data-remove-classification="${entry.id}">Confirmer le retrait</button></details>
    </details></li>`).join("")}</ul></section>`;
}

function annualView() {
  const annual = annualProjection();
  const currentYear = new Date().getFullYear();
  const years = [...new Set([currentYear - 1, currentYear, currentYear + 1, annual.year, ...annual.years])]
    .filter(year => year >= 1900 && year <= 9999).sort((a, b) => b - a);
  const labels = { total: "Toutes les étapes", ok: "Terminées", wip: "En cours", todo: "À faire", blocked: "Bloquées" };
  const months = ["Jan.", "Fév.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
  return `<header class="meeting-header"><div><h1>Bilan annuel.</h1><p>Les étapes de tes dossiers, réunies sans double saisie.</p></div><label class="annual-year">Année du bilan<select id="annual-year">${years.map(year => `<option ${year === annual.year ? "selected" : ""}>${year}</option>`).join("")}</select></label></header>
    <dl class="annual-counts" aria-label="Bilan ${annual.year}">${Object.entries(labels).map(([state, label]) => `<div><dt>${label}</dt><dd data-annual-count="${state}">${annual.counts[state]}</dd></div>`).join("")}</dl>
    <p class="view-note annual-method">Terminées : date corrigée explicitement, sinon clôture dans le fuseau ${escapeHtml(annual.timeZone)} de cet appareil. Autres étapes : année prévue. C’est l’état actuel, pas un historique figé. Les exemples sont exclus.</p>
    <section class="annual-activity"><h2>Réalisations par mois</h2><p class="form-note">Nombre d’étapes terminées ; aucune cible ni aucun quota inventé.</p><ol class="annual-months">${months.map((label, index) => `<li><span>${label}</span><strong>${annual.months[index]}</strong><meter min="0" max="${Math.max(1, ...annual.months)}" value="${annual.months[index]}" aria-label="${label} : ${annual.months[index]} étape(s) terminée(s)">${annual.months[index]}</meter></li>`).join("")}</ol></section>
    <section class="annual-goals"><div class="section-heading"><h2>Objectifs de ${annual.year}</h2><button id="open-catalogues" class="text-link">Gérer les classements ↓</button></div>
      ${!annual.goals.length ? '<p class="tracking-empty">Aucun objectif cette année. Crée un objectif, puis rattache tes dossiers ou certaines étapes. Sans rattachement, aucune étape n’est affectée automatiquement.</p>' : ""}
      <ul>${annual.goals.map(goal => `<li data-annual-goal="${goal.id}"><h3>${escapeHtml(goal.name)}</h3><p>${goal.counts.ok} terminée(s) · ${goal.counts.wip} en cours · ${goal.counts.todo} à faire · ${goal.counts.blocked} bloquée(s)</p><p class="goal-target">${goal.target === undefined ? "Aucune cible chiffrée définie." : `Cible annuelle : ${goal.target.toLocaleString("fr-FR")} étape(s) terminée(s). Le résultat ci-dessus n’est pas plafonné à cette cible.`}</p>${goal.outsideYear ? `<p class="form-note">${goal.outsideYear} étape(s) liée(s) sur une autre année, non comptée(s) ici.</p>` : ""}</li>`).join("")}</ul>
    </section>
    <section class="annual-families"><h2>Répartition par famille</h2><p class="form-note">Le classement du bilan reste distinct du repère libre saisi dans le dossier.</p>
      <ul>${annual.families.map(family => `<li><strong>${escapeHtml(family.name)}</strong><span>${family.counts.total} étape(s) · ${family.counts.ok} terminée(s) · ${family.counts.wip} en cours · ${family.counts.todo} à faire · ${family.counts.blocked} bloquée(s)</span></li>`).join("")}</ul>
    </section>
    <section class="annual-work"><div class="annual-filters">
      <label>Rechercher une étape<input type="search" id="annual-query" value="${escapeHtml(annualFilters.query)}" placeholder="Étape, dossier ou référence…"></label>
      <label>Statut<select id="annual-state"><option value="__all">Tous les statuts</option>${Object.entries(labels).filter(([state]) => state !== "total").map(([state, label]) => `<option value="${state}" ${annualFilters.state === state ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label>Famille du bilan<select id="annual-family"><option value="__all">Toutes les familles</option><option value="" ${annualFilters.family === "" ? "selected" : ""}>Sans famille</option>${workspace.families.map(entry => `<option value="${entry.id}" ${annualFilters.family === entry.id ? "selected" : ""}>${escapeHtml(entry.name)}</option>`).join("")}</select></label>
      <label>Objectif<select id="annual-goal"><option value="__all">Tous les objectifs</option><option value="" ${annualFilters.goal === "" ? "selected" : ""}>Sans objectif</option>${workspace.goals.map(entry => `<option value="${entry.id}" ${annualFilters.goal === entry.id ? "selected" : ""}>${entry.year} · ${escapeHtml(entry.name)}</option>`).join("")}</select></label></div>
      <div id="annual-task-results" aria-live="polite">${annualTasksMarkup(annual)}</div>
    </section>
    <details class="annual-management" id="annual-catalogues"><summary>Gérer les familles et les objectifs</summary><p class="form-note">Le classement du dossier se règle dans « Modifier le dossier ». Chaque étape peut hériter de ce classement ou conserver sa propre exception.</p>
      ${removedClassification ? `<div class="classification-undo" role="status">Classement retiré : ${escapeHtml(removedClassification.entity.name)}. <button class="text-link" id="undo-classification">Annuler le dernier retrait</button></div>` : ""}
      <div class="annual-management-grid">${catalogueMarkup("family", annual)}${catalogueMarkup("goal", annual)}</div></details>`;
}

function bindAnnualControls() {
  sheet.querySelector("#open-catalogues")?.addEventListener("click", () => {
    const catalogue = sheet.querySelector("#annual-catalogues");
    catalogue.open = true;
    catalogue.scrollIntoView({ block: "start", behavior: "instant" });
    catalogue.querySelector("input").focus({ preventScroll: true });
  });
  sheet.querySelector("#annual-year")?.addEventListener("change", event => {
    if (pendingLocalForms().length) {
      event.target.value = annualYear ?? new Date().getFullYear();
      warnUnsubmittedForm(); return;
    }
    annualYear = Number(event.target.value);
    render();
    sheet.querySelector("#annual-year").focus({ preventScroll: true });
  });
  for (const [field, selector] of Object.entries({ query: "#annual-query", state: "#annual-state", family: "#annual-family", goal: "#annual-goal" })) {
    sheet.querySelector(selector)?.addEventListener(field === "query" ? "input" : "change", event => {
      annualFilters[field] = event.target.value;
      sheet.querySelector("#annual-task-results").innerHTML = annualTasksMarkup(annualProjection());
      bindDossierShortcuts();
    });
  }
  sheet.querySelectorAll("[data-classification-kind]").forEach(form => form.addEventListener("submit", event => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(form));
    if (form.dataset.classificationKind === "goal") {
      input.year = Number(input.year);
      input.target = input.target === "" ? null : Number(input.target);
    }
    runTracking(() => XLProAnnualWorkflow.saveEntity(workspace, form.dataset.classificationKind, input,
      form.dataset.classificationId || crypto.randomUUID(), Boolean(form.dataset.classificationId)), () => {
      sheet.querySelector("#annual-catalogues").open = true;
      const next = form.dataset.classificationId ?
        [...sheet.querySelectorAll("[data-classification-id]")].find(entry => entry.dataset.classificationId === form.dataset.classificationId && entry.dataset.classificationKind === form.dataset.classificationKind) :
        sheet.querySelector(`[data-classification-kind="${form.dataset.classificationKind}"]:not([data-classification-id])`);
      if (next.closest("details") !== sheet.querySelector("#annual-catalogues")) next.closest("details").open = true;
      next.elements.name.focus({ preventScroll: true });
      announce("Classement enregistré. Vérifie la confirmation de sauvegarde.");
    });
  }));
  sheet.querySelectorAll("[data-remove-classification]").forEach(button => button.addEventListener("click", () => {
    const kind = button.dataset.removeKind;
    const entity = workspace[kind === "family" ? "families" : "goals"].find(entry => entry.id === button.dataset.removeClassification);
    if (runTracking(() => XLProAnnualWorkflow.removeEntity(workspace, kind, entity.id), () => {
      removedClassification = { kind, entity };
      annualFilters.family = "__all"; annualFilters.goal = "__all";
      render();
      sheet.querySelector("#annual-catalogues").open = true;
      sheet.querySelector("#undo-classification").focus({ preventScroll: true });
    })) announce("Classement retiré. Dossiers et étapes conservés.");
  }));
  sheet.querySelector("#undo-classification")?.addEventListener("click", () => {
    runTracking(() => XLProAnnualWorkflow.restoreEntity(workspace, removedClassification.kind, removedClassification.entity), () => {
      removedClassification = null; render();
      sheet.querySelector("#annual-catalogues").open = true;
      sheet.querySelector("[data-classification-kind] input").focus({ preventScroll: true });
    });
  });
}

function bindDossierShortcuts() {
  sheet.querySelectorAll("[data-open-project]").forEach(button => {
    button.onclick = () => {
      activeId = button.dataset.openProject;
      section = button.dataset.projectSection || "steps";
      stepToReveal = button.dataset.stepTarget || null;
      if (route() === "dossier") render(true);
      else location.hash = "dossier";
    };
  });
}

function openItems(record, type) {
  return (record.items || []).filter(item => item.state !== "done" && (!type || item.type === type)).length;
}

function environmentLabel(record) {
  return record.scope === "Environnement non renseigné" ? "Non renseigné" :
    record.scope.startsWith("Base globale") ? "Global · lecture" : "Local · isolé";
}

function searchableText(record) {
  return [record.title, record.reference, record.description, record.family, record.activity, record.journal, record.notes,
    ...record.steps.map(step => step[1]), ...(record.points || []).flatMap(point => [point.text, point.by]),
    ...(record.items || []).flatMap(item => [item.title, item.ref])]
    .join(" ").toLocaleLowerCase("fr");
}

function journalView(record, report) {
  const entries = [...(record.points || [])].sort((a, b) => b.at.localeCompare(a.at));
  const composer = record.localRecord ? `<details class="record-composer" ${entries.length ? "" : "open"}><summary>+ Ajouter un point au journal</summary>
    <form id="add-point-form" class="local-record-form">
      <div class="form-field"><label for="point-kind">Type de point</label><select id="point-kind" name="kind">${Object.entries(pointLabels).map(([kind, label]) => `<option value="${kind}">${label}</option>`).join("")}</select></div>
      <label>Auteur (facultatif)<input name="by" maxlength="160" autocomplete="off" placeholder="Nom indiqué explicitement"></label>
      <div class="form-field wide"><label for="point-text">Ce qui s’est passé et où reprendre</label><textarea id="point-text" name="text" maxlength="2000" rows="3" required placeholder="Le constat, la décision ou la prochaine vérification…"></textarea></div>
      <p class="form-note wide">Le point est daté à la validation. L’auteur est une mention libre, pas une identité vérifiée ; aucun nom n’est déduit du compte Windows. Pour corriger le point, ajoute une nouvelle entrée. Il ne devient pas automatiquement une preuve dans l’Assistant.</p>
      <div class="form-actions wide"><button class="button primary" type="submit">Consigner le point</button><button class="text-link" type="reset">Effacer le brouillon</button></div>
    </form></details>` : "";
  const timeline = entries.map(point => `<article class="journal-entry ${point.meetingId ? "meeting-point" : point.origin === "dashboard" ? "imported-point" : "manual-point"}">
    <div class="journal-heading"><span class="badge ${point.kind === "blocage" ? "amber" : ""}">${pointLabels[point.kind]}</span><time datetime="${point.at}">${formatDate(point.at)}</time></div>
    <p>${escapeHtml(point.text)}</p>${point.by?.trim() ? `<p class="entry-author">Auteur indiqué : ${escapeHtml(point.by)}</p>` : ""}${point.meetingId ? point.meetingId === "demo-integration-meeting" ? '<a class="text-link" href="#meetings" data-fixture-source>Source : point d’intégration fictif →</a>' : sourceLink(point.meetingId) : point.origin === "dashboard" ? '<span class="entry-origin">Repris de l’ancien Dashboard · date issue de l’export</span>' : '<span class="entry-origin">Saisie manuelle · ce dossier</span>'}</article>`).join("");
  return `<section class="journal-section"><div class="section-heading"><h2>Journal du dossier</h2><span>${record.localRecord ? "Du plus récent au plus ancien" : "Exemple fictif"}</span></div>${composer}
    ${!entries.length && record.localRecord ? '<p class="tracking-empty">Aucun point consigné. Note le premier constat ou la prochaine vérification.</p>' : ""}${timeline}
    <article class="journal-entry"><span class="activity-time">${record.localRecord ? "Création du dossier" : "Point de reprise"}</span>${record.localRecord ? `<time class="activity-time" datetime="${record.createdAt}">${formatDate(record.createdAt)}</time><p>${record.dashboardSource ? "Dossier repris de l’ancien Dashboard. La date de création provient de la source." : "Dossier créé dans le suivi local."}</p>` : `<span class="badge">Constat</span><p>${escapeHtml(record.journal)}</p>`}</article>
    ${report ? `<article class="journal-entry"><span class="activity-time">Dernier retour de l’Assistant · synthèse manuelle</span><p>${escapeHtml(report)}</p></article>` : ""}</section>`;
}

function itemFields(item, key) {
  return `<div class="form-field wide"><label for="${key}-title">Titre de l’élément</label><input id="${key}-title" name="title" maxlength="160" required autocomplete="off" value="${escapeHtml(item.title)}"></div>
    <div class="form-field wide"><label for="${key}-ref">Référence externe (facultative)</label><input id="${key}-ref" name="ref" maxlength="160" autocomplete="off" value="${escapeHtml(item.ref)}"></div>`;
}

function itemsView(record) {
  const items = record.items;
  return `<section class="items-section"><div class="section-heading"><h2>Anomalies et évolutions</h2><span>${openItems(record)} à suivre · ${items.length} au total</span></div>
    <p class="view-note">Un suivi propre à ce dossier. Les références restent du texte : aucune synchronisation ni modification d’un ticket externe.</p>
    <details class="record-composer" ${items.length ? "" : "open"}><summary>+ Signaler une anomalie ou une évolution</summary>
      <form id="add-item-form" class="local-record-form">
        <div class="form-field"><label for="new-item-type">Type d’élément</label><select id="new-item-type" name="type"><option value="bug">Anomalie</option><option value="feature">Évolution</option></select></div>
        ${itemFields({ title: "", ref: "" }, "new-item")}
        <p class="form-note wide">L’élément commence « À traiter ». Son état est indépendant des étapes et de la clôture du dossier.</p>
        <div class="form-actions wide"><button class="button primary" type="submit">Ajouter au suivi</button><button class="text-link" type="reset">Effacer le brouillon</button></div>
      </form></details>
    ${!items.length ? '<p class="tracking-empty">Aucune anomalie ni évolution pour ce dossier. Rien n’est créé à partir des exemples.</p>' : ""}
    <div class="issue-list">${[...items].reverse().map(item => `<article class="issue-entry" data-item="${item.id}">
      <div class="issue-heading"><span class="entry-origin">${item.type === "bug" ? "Anomalie" : "Évolution"}</span><span class="badge ${item.state === "done" ? "green" : item.state === "open" ? "amber" : ""}">${itemLabels[item.state]}</span></div>
      <h3>${escapeHtml(item.title)}</h3>${item.ref ? `<p class="issue-reference">Référence : ${escapeHtml(item.ref)}</p>` : '<p class="issue-reference">Sans référence externe</p>'}
      <p class="entry-origin">Création : <time datetime="${item.createdAt}">${formatDate(item.createdAt)}</time></p>
      ${item.historyBaseline ? `<p class="form-note item-history-baseline">Historique antérieur non fourni. État de référence non daté : <strong>${itemLabels[item.historyBaseline.state]}</strong>.</p>
      <p class="entry-origin item-updated">Dernière modification : ${item.updatedAt ? `<time datetime="${item.updatedAt}">${formatDate(item.updatedAt)}</time>` : "date non renseignée"}.</p>` : ""}
      <details class="issue-editor"><summary>Modifier et suivre</summary><form class="local-record-form" data-edit-item="${item.id}">
        ${itemFields(item, `item-${item.id}`)}
        <div class="form-field"><label for="item-${item.id}-state">État de l’élément</label><select id="item-${item.id}-state" name="state">${Object.entries(itemLabels).map(([state, label]) => `<option value="${state}" ${item.state === state ? "selected" : ""}>${label}</option>`).join("")}</select></div>
        <div class="form-actions wide"><button class="button" type="submit">Enregistrer l’élément</button><button class="text-link" type="reset">Annuler les modifications</button></div>
      </form><h4>${item.historyBaseline ? "Transitions enregistrées" : "Historique des états"}</h4>
      ${item.history.length ? `<ol class="issue-history">${[...item.history].reverse().map(event => `<li><span>${itemLabels[event.state]}</span><time datetime="${event.at}">${formatDate(event.at)}</time></li>`).join("")}</ol>` : '<p class="form-note">Aucune transition datée enregistrée.</p>'}
      <p class="form-note">Un changement d’état est daté. Résoudre, livrer ou rouvrir cet élément ne modifie pas automatiquement les étapes du dossier.</p></details>
    </article>`).join("")}</div></section>`;
}

function projectStatusView(record) {
  const model = workspace.projects.find(entry => entry.id === record.id);
  const manual = model.statusMode === "manual";
  return `<details id="project-status" class="project-notes"><summary>Statut du dossier <span>${manual ? "Choisi séparément" : "Automatique"} · ${escapeHtml(record.status)}</span></summary>
    <form id="project-status-form" class="local-record-form">
      <label class="wide">Pilotage du statut<select name="mode"><option value="automatic" ${manual ? "" : "selected"}>Automatique · selon les étapes</option><option value="manual" ${manual ? "selected" : ""}>Manuel · choisi séparément</option></select></label>
      <label class="wide">Statut choisi du dossier<select name="status" ${manual ? "" : "disabled"}>${Object.entries({ todo: "À faire", wip: "En cours", done: "Terminé" }).map(([value, label]) => `<option value="${value}" ${model.status === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <p class="form-note wide">En manuel, le dossier garde le statut choisi, même si ses étapes ou son journal évoluent. Déclarer le dossier terminé ne termine aucune étape et n’ajoute aucune réalisation au bilan.</p>
      <p class="form-note wide">Repasser en automatique recalcule le statut. Si une clôture doit alors être enregistrée, elle est datée de cette validation, jamais antidatée. Les réalisations déjà enregistrées restent inchangées.</p>
      ${model.status === "done" ? `<p class="form-note wide" id="project-closure-date">${model.closedAt ? `Clôture enregistrée le ${formatDate(model.closedAt)}.` : "Date de clôture non renseignée. Aucune date n’est déduite des étapes ni de l’ouverture du logiciel."}</p>` : ""}
      <div class="form-actions wide"><button class="button" type="submit">Enregistrer le statut</button><button class="text-link" type="reset">Annuler les modifications du statut</button></div>
    </form></details>${removalView(record.id)}`;
}

function bindJournalControls() {
  const statusForm = sheet.querySelector("#project-status-form");
  if (statusForm) {
    const manual = workspace.projects.find(entry => entry.id === activeId).statusMode === "manual";
    statusForm.elements.mode.addEventListener("change", () => {
      statusForm.elements.status.disabled = statusForm.elements.mode.value !== "manual";
    });
    statusForm.addEventListener("reset", () => { statusForm.elements.status.disabled = !manual; });
    statusForm.addEventListener("submit", event => {
      event.preventDefault();
      const input = Object.fromEntries(new FormData(statusForm));
      runTracking(() => XLProTrackingWorkflow.linkActions(
        XLProTrackingWorkflow.updateProjectStatus(snapshot().workspace, activeId, input, new Date().toISOString()), meetings),
      () => {
        sheet.querySelector("#project-status").open = true;
        sheet.querySelector("#project-status-form [name='mode']").focus({ preventScroll: true });
        announce("Statut du dossier validé, sans terminer ni rouvrir ses étapes. Vérifie la confirmation de sauvegarde.");
      });
    });
  }
  const notesForm = sheet.querySelector("#project-notes-form");
  if (notesForm) notesForm.addEventListener("submit", event => {
    event.preventDefault();
    const field = notesForm.elements.notes;
    const notes = field.value === field.defaultValue ? workspace.projects.find(project => project.id === activeId).notes ?? "" : field.value;
    runTracking(() => XLProTrackingWorkflow.updateProjectNotes(workspace, activeId, notes, new Date().toISOString()),
      () => {
        sheet.querySelector("#project-notes").open = true;
        sheet.querySelector("#project-notes-form textarea").focus({ preventScroll: true });
        announce("Notes du dossier validées, sans modifier ses étapes ni son journal. Vérifie la confirmation de sauvegarde.");
      });
  });
  const pointForm = sheet.querySelector("#add-point-form");
  if (pointForm) pointForm.addEventListener("submit", event => {
    event.preventDefault();
    if (pointForm.dataset.submitted) return;
    if (runTracking(() => XLProTrackingWorkflow.addPoint(workspace, activeId, Object.fromEntries(new FormData(pointForm)), crypto.randomUUID(), new Date().toISOString()),
      () => {
        announce("Point consigné dans le journal. Vérifie la confirmation de sauvegarde.");
        sheet.querySelector(".manual-point").setAttribute("tabindex", "-1");
        sheet.querySelector(".manual-point").focus({ preventScroll: true });
      })) pointForm.dataset.submitted = "true";
  });
  const itemForm = sheet.querySelector("#add-item-form");
  if (itemForm) itemForm.addEventListener("submit", event => {
    event.preventDefault();
    if (itemForm.dataset.submitted) return;
    if (runTracking(() => XLProTrackingWorkflow.addItem(workspace, activeId, Object.fromEntries(new FormData(itemForm)), crypto.randomUUID(), new Date().toISOString()),
      () => {
        announce("Élément ajouté au suivi de ce dossier. Vérifie la confirmation de sauvegarde.");
        sheet.querySelector(".issue-entry").setAttribute("tabindex", "-1");
        sheet.querySelector(".issue-entry").focus({ preventScroll: true });
      })) itemForm.dataset.submitted = "true";
  });
  sheet.querySelectorAll("[data-edit-item]").forEach(form => form.addEventListener("submit", event => {
    event.preventDefault();
    const itemId = form.dataset.editItem;
    const current = workspace.projects.find(project => project.id === activeId).items.find(item => item.id === itemId);
    const input = Object.fromEntries(new FormData(form));
    for (const name of ["title", "ref"]) {
      if (form.elements[name].value === form.elements[name].defaultValue.replace(/[\r\n]/g, "")) input[name] = current[name];
    }
    runTracking(() => XLProTrackingWorkflow.updateItem(workspace, activeId, itemId, input, new Date().toISOString()),
      () => {
        const next = [...sheet.querySelectorAll("[data-edit-item]")].find(entry => entry.dataset.editItem === itemId);
        next.closest("details").open = true;
        next.elements.state.focus({ preventScroll: true });
        announce("Élément mis à jour. Son historique est conservé.");
      });
  }));
}

function renderIndex() {
  const query = search.value.toLocaleLowerCase("fr");
  const matches = projects.filter(record => searchableText(record).includes(query));
  const list = document.querySelector("#dossier-list");
  document.querySelector(".index-section-heading .count").textContent = String(projects.length);
  const count = availableMeetings().length;
  document.querySelector("#meeting-count").textContent = `${count} ${examplesEnabled && count === 1 ? "exemple" : count > 1 ? "réunions" : "réunion"}`;
  list.innerHTML = matches.map(record => `
    <button class="dossier-button" data-project="${record.id}" ${record.id === activeId ? 'aria-current="true"' : ""}>
      <span class="reference">${record.reference} <span class="dossier-contour">${record.contour}</span></span>
      <strong>${escapeHtml(record.title)}</strong>
      <span class="list-meta"><span class="list-state ${["À clarifier", "Bloqué"].includes(record.status) ? "blocked" : ["Cadré", "Terminé"].includes(record.status) ? "done" : ""}"><span class="status-dot" aria-hidden="true"></span>${record.status}</span><span>${escapeHtml(record.family)}</span></span>
    </button>`).join("") || `<p class="empty">${projects.length ? "Aucun dossier ne correspond. Essaie un autre mot." : "Aucun dossier pour le moment. Crée ton premier dossier ou reprends un export."}</p>`;
  list.querySelectorAll("[data-project]").forEach(button => button.addEventListener("click", () => {
    if (activeId === button.dataset.project && ["assistant", "dossier"].includes(route())) {
      closeMobileIndex();
      return;
    }
    activeId = button.dataset.project;
    section = "steps";
    closeMobileIndex();
    if (route() !== "assistant" && route() !== "dossier") location.hash = "dossier";
    else render(true);
    announce(`Dossier ${project().reference} sélectionné.`);
  }));
}

function header(record, assistant = false) {
  return `
    <header class="sheet-header">
      ${assistant ? "" : '<a class="record-breadcrumb" href="#dashboard">← Tous les dossiers</a>'}
      <div class="identity"><span class="reference-badge">${record.reference}</span><span class="identity-divider" aria-hidden="true">/</span><span>${escapeHtml(record.family)}</span><span class="badge ${["À clarifier", "Bloqué"].includes(record.status) ? "amber" : ""}">${record.status}</span></div>
      <h1>${escapeHtml(record.title)}</h1>
      <p class="sheet-description">${escapeHtml(record.description)}</p>
      <div class="sheet-tools">
        <div class="scope">${icons.scope}<span><strong>${record.scope}</strong> <span aria-hidden="true">·</span> Contour ${record.contour}</span></div>
        ${record.localRecord ? '<button class="button" id="edit-project">Modifier le dossier</button>' : '<span class="synthetic-tag">Dossier d’exemple · lecture seule</span>'}
      </div>
      ${scheduleSummary(record)}
    </header>`;
}

function details(record) {
  const classification = record.localRecord ? `<dt>Famille du bilan</dt><dd>${escapeHtml(workspace.families.find(entry => entry.id === record.familyId)?.name || "Sans famille")}</dd><dt>Objectif</dt><dd>${escapeHtml(workspace.goals.find(entry => entry.id === record.goalId)?.name || "Sans objectif")}</dd>` : "";
  return `<aside class="detail-aside" aria-label="Repères du dossier">
    <section class="aside-section"><h2>Repères du dossier</h2><dl><dt>Activité</dt><dd>${escapeHtml(record.activity)}</dd><dt>Contour</dt><dd>${record.contour}</dd><dt>Famille · repère libre</dt><dd>${escapeHtml(record.family)}</dd>${classification}<dt>Environnement</dt><dd>${environmentLabel(record)}</dd>${record.dashboardSource ? `<dt>Ancienne référence</dt><dd>PV-${String(record.dashboardSource.num).padStart(4, "0")}</dd><dt>Reprise enregistrée</dt><dd>${formatDate(record.dashboardSource.importedAt)}</dd>` : ""}</dl>${record.localRecord ? '<a href="#annual" class="text-link">Consulter le bilan annuel →</a>' : ""}</section>
    <section class="aside-section"><h2>Le fil du dossier</h2><div class="dossier-flow"><span class="flow-node active">Suivi</span><span class="flow-connector" aria-hidden="true"></span><a class="flow-node" href="#assistant">Investigation ${icons.arrow}</a></div><p>Le même contexte accompagne ton investigation, sans ressaisie.</p></section>
    <section class="aside-section"><h2>Avant de changer les données</h2><p>Un test en base locale n’est pas une mise à jour de la base globale. La régénération des caches reste une opération distincte.</p></section>
  </aside>`;
}

function dashboard(record) {
  const steps = [...record.steps, ...(record.meetingSteps || []).map(step => [
    "pending", step.text, "Action issue d’une réunion. Aucun traitement lancé.", "À faire", step.meetingId
  ])];
  const completed = steps.filter(step => step[0] === "complete").length;
  const report = reports.get(record.id);
  const returned = report ? `<section class="return-notice"><h2>Retour de l’Assistant${record.localRecord ? " · synthèse manuelle" : " · exemple"}</h2><p>${escapeHtml(report)}</p><span>Affiché dans cet aperçu seulement. Non enregistré.</span></section>` : "";
  let content;
  if (section === "journal") {
    content = journalView(record, report);
  } else if (section === "items") {
    content = record.localRecord ? itemsView(record) : `<section class="anomaly-section"><div class="section-heading"><h2>Anomalies et évolutions</h2><span>1 exemple fictif</span></div><article class="anomaly-example"><div class="anomaly-heading"><span class="anomaly-symbol" aria-hidden="true">!</span><div><span class="badge amber">À vérifier</span><h3>Écart à examiner dans le scénario d’exemple</h3></div></div><p>${record.journal}</p><a class="text-link" href="#assistant">Ouvrir l’investigation liée ${icons.arrow}</a></article><p class="view-note">Exemple en lecture seule. Crée un dossier local pour utiliser le suivi des anomalies et évolutions.</p></section>`;
  } else {
    content = `<section class="next-step"><div class="next-title"><span class="next-symbol" aria-hidden="true">${icons.arrow}</span><span class="next-label">Ton prochain pas</span><span class="next-state">${record.status === "Terminé" ? "Dossier terminé" : "Prêt à reprendre"}</span></div><h2>${escapeHtml(record.next)}</h2><p>${record.nextNote}</p><a class="button primary" href="#assistant">Ouvrir dans l’Assistant ${icons.arrow}</a><div class="next-trace" aria-hidden="true"><span></span><i></i><span></span><i></i><span></span></div></section>
      <section><div class="section-heading"><h2>Étapes du dossier</h2><span>${completed} sur ${steps.length} terminées</span></div>${!steps.length ? '<p class="tracking-empty">Aucune étape pour le moment. Ajoute le premier point à vérifier ci-dessous.</p>' : ""}<ol class="steps">${steps.map((step, index) => `<li class="step"><span class="step-marker ${step[0]}" aria-hidden="true">${step[0] === "complete" ? "✓" : index + 1}</span><details class="step-detail"><summary><strong>${escapeHtml(step[1])}</strong><span class="step-expand" aria-hidden="true">+</span></summary><div class="step-detail-body"><p>${escapeHtml(step[2])}</p>${step[4] ? step[4] === "demo-integration-meeting" ? '<a class="text-link" href="#meetings" data-fixture-source>Source : point d’intégration fictif →</a>' : sourceLink(step[4]) : ""}${record.localRecord ? editableStep(record, step, index, steps.length) : '<p class="step-preview-note">Étape d’exemple : son statut n’est pas modifié dans cet aperçu.</p>'}<a class="text-link" href="#assistant">Examiner le contexte dans l’Assistant ${icons.arrow}</a></div></details><span class="step-state ${step[0] === "current" ? "active" : ""}">${step[3]}</span></li>`).join("")}</ol>
      ${record.localRecord ? `<form id="add-step-form" class="add-step-form"><label for="new-step-text">Prochaine étape<textarea id="new-step-text" name="text" maxlength="2000" rows="2" required placeholder="Ce qui doit être fait ou vérifié…"></textarea></label><div class="form-actions"><button class="button" type="submit">Ajouter une étape</button><button class="text-link" type="reset">Effacer le brouillon</button></div><p class="form-note">${record.statusMode === "manual" ? "Le statut du dossier reste choisi séparément. Modifier, terminer ou ajouter une étape ne le change pas." : "Terminer la dernière étape clôture le dossier. En rouvrir ou en ajouter une le remet en cours."}</p></form>` : ""}</section>
      <section class="activity"><div class="section-heading"><h2>Dernier point de reprise</h2><button class="text-link" data-section="journal">Ouvrir le journal →</button></div><span class="badge">${pointLabels[record.points?.[0]?.kind] || "Constat"}</span><p>${escapeHtml(record.journal)}</p></section>
      ${record.localRecord && openItems(record) ? `<div class="issue-reminder"><p>${openItems(record, "bug")} anomalie(s) · ${openItems(record, "feature")} évolution(s) à suivre, indépendamment des étapes.</p><button class="text-link" data-section="items">Ouvrir les éléments à suivre →</button></div>` : ""}`;
  }
  const notes = record.localRecord ? `<details id="project-notes" class="project-notes"><summary>Notes du dossier <span>${record.notes ? "Consulter et modifier" : "Ajouter du contexte libre"}</span></summary>
    <form id="project-notes-form" class="local-record-form"><label class="wide">Contexte libre du dossier<textarea name="notes" maxlength="20000" rows="6">${escapeHtml(record.notes ?? "")}</textarea></label>
      <p class="form-note wide">Jusqu’à 20 000 caractères, avec retours à la ligne. Ces notes sont modifiables ; elles ne remplacent ni les entrées datées du journal ni les preuves de l’Assistant. N’y saisis ni secret ni donnée sensible.</p>
      <div class="form-actions wide"><button class="button" type="submit">Enregistrer les notes</button><button class="text-link" type="reset">Annuler les modifications des notes</button></div></form></details>` : "";
  return `${header(record)}<nav class="sheet-tabs" aria-label="Rubriques du dossier"><button data-section="steps" aria-pressed="${section === "steps"}">Vue d’ensemble</button><button data-section="journal" aria-pressed="${section === "journal"}">Journal <span>${1 + (record.points || []).length + (report ? 1 : 0)}</span></button><button data-section="items" aria-pressed="${section === "items"}">Anomalies <span>${record.localRecord ? openItems(record) : "1"}</span></button></nav>${returned}<div class="sheet-grid"><div class="work-column">${record.localRecord ? projectStatusView(record) : ""}${notes}${content}</div>${details(record)}</div>`;
}

function meetingContextView(meeting, readOnly) {
  if (meeting.id === "demo-integration-meeting") return "";
  const context = meeting.context;
  const value = context ?? { start: "", end: "", location: "", attendees: [], projectIds: [], agendaExtra: "", notes: "" };
  const civilTime = value => value ? `${formatDay(value.slice(0, 10))} à ${value.slice(11)}` : "Non indiqué";
  const linked = value.projectIds.map(id => projects.find(project => project.id === id));
  const facts = context ? `<dl class="meeting-context-facts">
    <div><dt>Début indiqué</dt><dd>${civilTime(value.start)}</dd></div><div><dt>Fin indiquée</dt><dd>${civilTime(value.end)}</dd></div>
    <div><dt>Lieu</dt><dd>${escapeHtml(value.location) || "Non indiqué"}</dd></div>
    <div><dt>Participants indiqués</dt><dd>${value.attendees.length ? value.attendees.map(escapeHtml).join(" · ") : "Non indiqués"}</dd></div>
    <div class="wide"><dt>Dossiers de la réunion</dt><dd>${linked.length ? linked.map(project => `${project.reference} · ${escapeHtml(project.title)}`).join(" ; ") : "Aucun dossier indiqué"}</dd></div></dl>
    <details class="meeting-context-notes"><summary>Ordre du jour et notes de réunion</summary><h4>Complément d’ordre du jour</h4><p class="context-text">${escapeHtml(value.agendaExtra) || "Non renseigné"}</p><h4>Notes libres de la réunion</h4><p class="context-text">${escapeHtml(value.notes) || "Non renseignées"}</p></details>
    ${Object.hasOwn(value, "icsUid") ? `<p class="form-note context-text">Repère calendrier conservé comme texte, sans synchronisation : ${escapeHtml(value.icsUid)}</p>` : ""}` :
    '<p class="form-note">Aucun repère saisi. Les dates, le lieu et les participants ne sont pas déduits des éléments du compte rendu.</p>';
  const editor = readOnly ? "" : `<details id="meeting-context-editor"><summary>${context ? "Modifier le cadre de la réunion" : "Renseigner le cadre de la réunion"}</summary>
    <form id="meeting-context-form" class="local-record-form">
      <label class="wide">Titre de cette réunion<input name="title" maxlength="160" required value="${escapeHtml(meeting.title)}"></label>
      <label>Début indiqué<input type="datetime-local" name="start" min="0001-01-01T00:00" max="9999-12-31T23:59" value="${value.start}"></label>
      <label>Fin indiquée<input type="datetime-local" name="end" min="0001-01-01T00:00" max="9999-12-31T23:59" value="${value.end}"></label>
      <label class="wide">Lieu de la réunion<input name="location" maxlength="160" value="${escapeHtml(value.location)}"></label>
      <label class="wide">Participants indiqués<textarea name="attendees" rows="3" maxlength="16099">${escapeHtml(value.attendees.join("\n"))}</textarea></label>
      <p class="form-note wide">Un participant par ligne, 100 au plus ; les lignes vides sont ignorées lors d’une modification. Les noms sont déclaratifs, pas des identités vérifiées.</p>
      <fieldset class="meeting-context-projects wide"><legend>Dossiers de la réunion</legend>${projects.map(project => `<label><input type="checkbox" name="projectIds" value="${project.id}" ${value.projectIds.includes(project.id) ? "checked" : ""}> ${project.reference} · ${escapeHtml(project.title)}</label>`).join("")}</fieldset>
      <p class="form-note wide">Ces liens servent de repères. Ils ne créent ni action ni point du journal et ne choisissent pas automatiquement la destination des éléments.</p>
      <label class="wide">Complément d’ordre du jour<textarea name="agendaExtra" maxlength="4000" rows="3">${escapeHtml(value.agendaExtra)}</textarea></label>
      <label class="wide">Notes libres de la réunion<textarea name="notes" maxlength="20000" rows="5">${escapeHtml(value.notes)}</textarea></label>
      <p class="form-note wide">Dates facultatives, sans fuseau enregistré : elles restent telles qu’indiquées, même si le fuseau de cet appareil change. Aucun rappel, envoi d’invitation ni calendrier externe n’est connecté. N’y saisis ni secret ni donnée sensible.</p>
      <div class="form-actions wide"><button class="button" type="submit">Enregistrer le cadre de la réunion</button><button class="text-link" type="reset">Annuler les modifications du cadre</button></div>
    </form></details>`;
  return `<section class="meeting-context-section"><h3>Cadre de la réunion</h3>${facts}${editor}</section>`;
}

function calendarImportView() {
  const existing = new Set(workspace.meetings.map(meeting => meeting.context?.icsUid).filter(Boolean));
  return `<section class="calendar-import" aria-label="Importer un calendrier">
    <div class="section-heading"><h2>Rendez-vous du calendrier</h2><button class="button" id="calendar-file" ${calendarReading || !desktop?.readCalendar ? "disabled" : ""}>${calendarReading ? "Lecture en cours…" : "Choisir un fichier ICS…"}</button></div>
    <p class="form-note">Import ponctuel Outlook / iCalendar en lecture seule, sans connexion ni synchronisation. Les rappels et pièces jointes ne sont pas repris. Choisis ensuite les rendez-vous à ajouter comme brouillons ; aucun compte rendu n’est clôturé ni transmis.</p>
    <p id="calendar-error" class="meeting-error" role="alert" ${calendarFailure ? "" : "hidden"}>${escapeHtml(calendarFailure)}</p>
    ${!calendarImport ? "" : `<form id="calendar-import-form" class="local-record-form">
      <p class="wide">${escapeHtml(calendarImport.fileName)} · SHA-256 <code>${calendarImport.sha256}</code>. UTC et TZID reconnus sont convertis vers ${escapeHtml(deviceTimeZone())} ; les heures sans fuseau restent telles qu’indiquées.</p>
      <fieldset class="wide calendar-events"><legend>Rendez-vous à ajouter · aucun sélectionné par défaut</legend>${calendarImport.events.map((event, index) => {
        const duplicate = event.context.icsUid && existing.has(event.context.icsUid);
        return `<label><input type="checkbox" name="events" value="${index}" ${duplicate ? "disabled" : ""}><span><strong>${escapeHtml(event.title)}</strong><br>${escapeHtml(event.context.start)} → ${escapeHtml(event.context.end)}${event.allDay ? " · journée entière, fin exclusive" : ""}${duplicate ? " · identifiant déjà présent, existant conservé" : !event.context.icsUid ? " · sans UID : doublon non détectable automatiquement" : ""}</span></label>`;
      }).join("")}</fieldset>
      <p class="form-note wide">Les destinations de dossiers restent à choisir dans chaque réunion. Les identifiants déjà présents sont exclus, sans mettre à jour l’existant. La capacité du suivi reste de 100 réunions.</p>
      <div class="form-actions wide"><button class="button primary" type="submit">Confirmer l’ajout des rendez-vous sélectionnés</button><button class="text-link" type="button" id="calendar-cancel">Abandonner l’aperçu</button></div>
    </form>`}</section>`;
}

function bindCalendarControls() {
  const showError = code => {
    calendarFailure = calendarErrors[code] || `Import refusé (${code}). Aucune réunion ajoutée.`;
    const alert = document.querySelector("#calendar-error");
    if (alert) { alert.textContent = calendarFailure; alert.hidden = false; }
  };
  document.querySelector("#calendar-file")?.addEventListener("click", async () => {
    if (calendarReading || !desktop?.readCalendar) return;
    if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
    calendarReading = true; calendarFailure = "";
    const button = document.querySelector("#calendar-file"); button.disabled = true;
    try {
      const result = await desktop.readCalendar();
      if (!result.ok) { if (result.code !== "CANCELLED") showError(result.code); return; }
      const events = XLProCalendarWorkflow.parseCalendar(result.text, deviceTimeZone());
      calendarImport = { fileName: result.fileName, sha256: result.sha256, events,
        basis: JSON.stringify(snapshot().workspace) };
      if (route() === "meetings" || route() === "meeting-review") {
        if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
        render();
      }
    } catch (error) {
      if (error instanceof XLProCalendarWorkflow.CalendarError) showError(error.code);
      else { console.error("[XLPro calendar]", error.code || error.name); showError("CALENDAR_READ_FAILED"); }
    } finally {
      calendarReading = false;
      const current = document.querySelector("#calendar-file");
      if (current) { current.disabled = false; current.textContent = "Choisir un fichier ICS…"; }
    }
  });
  document.querySelector("#calendar-cancel")?.addEventListener("click", () => {
    const form = document.querySelector("#calendar-import-form");
    if (form) { form.reset(); delete form.dataset.unsaved; }
    calendarImport = null; calendarFailure = ""; render();
  });
  document.querySelector("#calendar-import-form")?.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const raw = snapshot();
      if (calendarImport.basis !== JSON.stringify(raw.workspace)) throw new XLProCalendarWorkflow.CalendarError("CALENDAR_STALE");
      const indexes = new FormData(event.currentTarget).getAll("events").map(Number);
      if (!indexes.length) { showError("INVALID_CALENDAR_SELECTION"); return; }
      const events = indexes.map(index => calendarImport.events[index]);
      const ids = events.map(() => crypto.randomUUID());
      raw.workspace = XLProCalendarWorkflow.addMeetings(raw.workspace, events, ids, new Date().toISOString(), XLProTrackingWorkflow);
      raw.navigation.meetingId = ids[0]; raw.navigation.route = "meetings";
      const valid = XLProEvaluationState.validateSnapshot(raw);
      delete event.currentTarget.dataset.unsaved;
      calendarImport = null; calendarFailure = "";
      applySnapshot(valid); render();
      announce(`${events.length} réunion(s) ajoutée(s). Aucun élément transmis aux dossiers.`);
    } catch (error) {
      if (error instanceof XLProCalendarWorkflow.CalendarError) showError(error.code);
      else if (error instanceof XLProTrackingWorkflow.TrackingError || error instanceof XLProEvaluationState.StateValidationError) {
        showError("INVALID_CALENDAR_SELECTION");
      } else throw error;
    }
  });
}

function meetingView(review = false) {
  const meeting = currentMeeting();
  if (!meeting) return `<header class="meeting-header"><div><h1>Réunions.</h1><p>Aucune réunion pour le moment. Crée un brouillon ou importe les rendez-vous d’un fichier ICS.</p></div><button class="button primary" id="new-meeting">+ Nouvelle réunion</button></header>
    ${calendarImportView()}
    <form id="new-meeting-form" class="inline-meeting-form" hidden><label>Titre de la réunion<input name="title" maxlength="160" required autocomplete="off"></label><button class="button primary" type="submit">Créer la réunion</button><button class="text-link" type="button" id="cancel-meeting">Annuler</button></form>`;
  const closed = Boolean(meeting.closedAt);
  const archived = Boolean(meeting.dashboardSource);
  const readOnly = closed || archived;
  const rows = meeting.outcomes.map((outcome, index) => {
    const target = projects.find(record => record.id === outcome.projectId);
    if (review || readOnly) {
      const effect = !target ? "Reste au compte rendu général" : outcome.kind === "action" ? "Ajout d’une étape à faire" : "Ajout d’un point au journal";
      return `<li class="meeting-review-row"><div class="meeting-row-heading"><span class="badge ${outcome.kind === "blocage" ? "amber" : ""}">${outcomeLabels[outcome.kind]}</span><span>${target ? target.reference : "Compte rendu général"}</span></div><p>${escapeHtml(outcome.text)}</p>${outcome.by?.trim() ? `<p class="entry-author">Auteur indiqué : ${escapeHtml(outcome.by)}</p>` : ""}<div class="meeting-effect">${archived ? outcome.pushedAt ? `Transmission indiquée dans la source : ${formatDate(outcome.pushedAt)}. Non rejouée.` : "Aucune transmission datée fournie. Aucun effet reconstruit." : closed ? "Consigné au compte rendu" : effect}${target ? `<button class="text-link" data-open-project="${target.id}" data-project-section="${outcome.kind === "action" ? "steps" : "journal"}">${closed && !archived ? "Voir dans" : "Consulter"} ${target.reference} ${icons.arrow}</button>` : ""}</div></li>`;
    }
    return `<li class="meeting-outcome" data-outcome="${outcome.id}"><div class="meeting-row-heading"><label>Type<select data-field="kind" aria-label="Type de l’élément ${index + 1}">${Object.entries(outcomeLabels).map(([kind, label]) => `<option value="${kind}" ${kind === outcome.kind ? "selected" : ""}>${label}</option>`).join("")}</select></label><label>Destination<select data-field="projectId" aria-label="Destination de l’élément ${index + 1}"><option value="">Compte rendu général</option>${projects.map(record => `<option value="${record.id}" ${record.id === outcome.projectId ? "selected" : ""}>${record.reference} · ${escapeHtml(record.family)}</option>`).join("")}</select></label><button class="meeting-remove" type="button" data-remove-outcome="${outcome.id}" aria-label="Retirer l’élément ${index + 1}">Retirer</button></div><label class="meeting-text-label">Ce qui a été convenu<textarea data-field="text" aria-label="Texte de l’élément ${index + 1}" maxlength="2000" required>${escapeHtml(outcome.text)}</textarea></label><label class="meeting-author-label">Auteur indiqué (facultatif)<input data-field="by" maxlength="160" value="${escapeHtml(outcome.by ?? "")}" aria-label="Auteur de l’élément ${index + 1}" autocomplete="off"></label></li>`;
  }).join("");
  return `<header class="meeting-header"><div><h1>${archived ? "Archive de réunion." : closed ? "Le point est consigné." : review ? "Relire avant de clôturer." : "Réunions."}</h1><p>${archived ? "Contenu source conservé en lecture seule. Aucune ancienne transmission n’est rejouée." : closed ? "Les éléments liés sont visibles dans leurs dossiers. Rien n’est sauvegardé sur disque." : review ? "Voici exactement ce qui sera ajouté aux dossiers sélectionnés." : "Transformer les échanges en prochaines actions, sans perdre les décisions."}</p></div><span class="badge ${closed ? "green" : ""}">${archived ? `Archive · source ${closed ? "clôturée" : "non clôturée"}` : closed ? meeting.id === "demo-integration-meeting" ? "Clôturée · aperçu" : "Clôturée" : review ? "Relecture" : "Préparation"}</span></header>
    <div class="meeting-picker"><label>Réunion affichée<select id="meeting-picker">${availableMeetings().map(entry => `<option value="${entry.id}" ${entry.id === meeting.id ? "selected" : ""}>${escapeHtml(entry.title)}${entry.closedAt ? " · clôturée" : ""}${entry.id === "demo-integration-meeting" ? " · historique" : ""}</option>`).join("")}</select></label><button class="button" type="button" id="new-meeting">+ Nouvelle réunion</button></div>
    ${calendarImportView()}
    <form id="new-meeting-form" class="inline-meeting-form" hidden><label>Titre de la réunion<input name="title" maxlength="160" required autocomplete="off"></label><button class="button primary" type="submit">Créer la réunion</button><button class="text-link" type="button" id="cancel-meeting">Annuler</button></form>
    <div class="meeting-layout"><section class="meeting-work"><div class="meeting-title"><h2>${escapeHtml(meeting.title)}</h2><span>${meeting.id === "demo-integration-meeting" ? examplesEnabled ? "Réunion fictive" : "Compte rendu historique" : "Réunion locale"} · sans connexion au calendrier</span></div>
    ${archived ? `<p class="form-note">Réunion reprise de l’ancien Dashboard · état source : ${closed ? "clôturée" : "non clôturée"} · archive en lecture seule. Les étapes et points existants sont conservés sans deviner de correspondance avec ses éléments. Pour poursuivre, crée une nouvelle réunion ; l’original reste intact.</p>` : ""}
    ${meetingToolsView(meeting)}
    ${meetingContextView(meeting, review || readOnly)}
    <form id="meeting-form">${removedOutcome && !review && !readOnly ? '<div class="meeting-undo" role="status">Élément retiré du brouillon.<button class="text-link" type="button" id="undo-outcome">Annuler le retrait</button></div>' : ""}<ol class="meeting-outcomes">${rows}</ol>${!rows ? `<p class="meeting-empty">${archived ? "Aucun élément fourni dans cette archive." : "Le compte rendu est vide. Ajoute une action, une décision, un blocage ou une note pour préparer la suite."}</p>` : ""}${!review && !readOnly ? '<button class="button" type="button" id="add-outcome">+ Ajouter un élément</button>' : ""}<p id="meeting-error" class="meeting-error" role="alert" hidden></p>
    <div class="meeting-actions">${readOnly ? '<a class="button primary" href="#dashboard">Revenir au travail du jour →</a>' : review ? `<a class="button" href="#meetings">Revenir au brouillon</a><button type="submit" class="button primary" id="close-meeting">${meeting.id === "demo-integration-meeting" ? "Clôturer dans l’aperçu" : "Clôturer la réunion"} →</button>` : '<button type="submit" class="button primary" id="review-meeting">Prévisualiser la clôture →</button>'}</div></form></section>
    <aside class="meeting-guide"><h2>${archived ? "Préserver sans rejouer" : review ? "Ce qui va changer" : closed ? "Le lien reste visible" : "Un échange. Une suite claire."}</h2><div id="meeting-summary">${meetingSummary(meeting)}</div>${archived ? "<p>Les destinations et dates de transmission fournies restent consultables. Aucun rapprochement par texte, aucune nouvelle étape ni aucun point de journal n’est généré depuis cette archive.</p>" : "<dl class='meeting-rules'><dt>Action liée</dt><dd>Devient une étape à faire. Elle n’est ni exécutée ni terminée.</dd><dt>Décision, blocage ou note liée</dt><dd>Rejoint le journal du dossier, avec sa réunion source.</dd><dt>Sans dossier</dt><dd>Reste au compte rendu général, sans créer d’étape ailleurs.</dd></dl>"}<p class="meeting-temporary">Tout reste temporaire. Recharger la page réinitialise la réunion et les ajouts aux dossiers. Aucune base, aucun cache et aucun fichier métier ne sont modifiés.</p></aside></div>`;
}

function meetingSummary(meeting) {
  const actions = meeting.outcomes.filter(outcome => outcome.projectId && outcome.kind === "action").length;
  const points = meeting.outcomes.filter(outcome => outcome.projectId && outcome.kind !== "action").length;
  const general = meeting.outcomes.filter(outcome => !outcome.projectId).length;
  return `<ul class="meeting-summary-list"><li><strong>${actions}</strong><span>étape${actions > 1 ? "s" : ""} liée${actions > 1 ? "s" : ""}</span></li><li><strong>${points}</strong><span>point${points > 1 ? "s" : ""} au journal</span></li><li><strong>${general}</strong><span>élément${general > 1 ? "s" : ""} au compte rendu général</span></li></ul>`;
}

function handleMeetingError(error) {
  if (error instanceof XLProTrackingWorkflow.TrackingError || error instanceof XLProEvaluationState.StateValidationError) {
    trackingError(error);
    return;
  }
  if (!(error instanceof XLProMeetingWorkflow.MeetingWorkflowError)) throw error;
  const message = workflowErrors[error.code];
  if (!message) throw error;
  const alert = document.querySelector("#meeting-error");
  alert.textContent = message;
  alert.hidden = false;
  alert.scrollIntoView({ block: "nearest", behavior: "instant" });
}

function bindMeetingControls() {
  const form = document.querySelector("#meeting-form");
  const newForm = document.querySelector("#new-meeting-form");
  if (!newForm) return;
  bindCalendarControls();
  document.querySelector("#meeting-picker")?.addEventListener("change", event => {
    if (pendingLocalForms().length) {
      event.target.value = activeMeetingId;
      warnUnsubmittedForm();
      return;
    }
    activeMeetingId = event.target.value;
    removedOutcome = null;
    if (route() === "meeting-review") location.hash = "meetings";
    else render();
  });
  let meetingSubmitted = false;
  document.querySelector("#new-meeting").addEventListener("click", () => {
    newForm.hidden = false;
    newForm.elements.title.focus();
  });
  document.querySelector("#cancel-meeting").addEventListener("click", () => {
    newForm.reset(); newForm.hidden = true;
    document.querySelector("#new-meeting").focus();
  });
  newForm.addEventListener("submit", event => {
    event.preventDefault();
    if (meetingSubmitted) return;
    try {
      const id = crypto.randomUUID();
      const next = XLProTrackingWorkflow.createMeeting(snapshot().workspace, newForm.elements.title.value.trim(), id, new Date().toISOString());
      const value = snapshot();
      value.workspace = next;
      value.navigation.meetingId = id;
      value.navigation.route = "meetings";
      const validated = XLProEvaluationState.validateSnapshot(value);
      meetingSubmitted = true;
      applySnapshot(validated);
      render();
      document.querySelector("#add-outcome").focus();
    } catch (error) { trackingError(error); }
  });
  if (!form) return;
  const updateOutcomes = update => {
    const current = currentMeeting();
    if (current.closedAt || current.dashboardSource) return false;
    const now = new Date().toISOString();
    if (current.id !== "demo-integration-meeting" && now < (current.updatedAt ?? current.createdAt)) {
      form.dataset.unsaved = "true";
      trackingError(new XLProTrackingWorkflow.TrackingError("INVALID_TIMESTAMP"));
      return false;
    }
    meetings = meetings.map(meeting => meeting.id !== activeMeetingId ? meeting : {
      ...meeting, outcomes: update(meeting.outcomes),
      ...(meeting.id !== "demo-integration-meeting" ? { updatedAt: now } : {})
    });
    delete form.dataset.unsaved;
    scheduleSave();
    return true;
  };
  const contextForm = document.querySelector("#meeting-context-form");
  if (contextForm) contextForm.addEventListener("submit", event => {
    event.preventDefault();
    const previous = currentMeeting().context;
    const readText = name => previous && contextForm.elements[name].value === contextForm.elements[name].defaultValue ?
      previous[name] : contextForm.elements[name].value;
    const attendees = contextForm.elements.attendees.value === contextForm.elements.attendees.defaultValue && previous ?
      previous.attendees : contextForm.elements.attendees.value.split(/\r?\n/).filter(value => value.trim());
    const selected = new FormData(contextForm).getAll("projectIds");
    const projectIds = previous && selected.length === previous.projectIds.length &&
      selected.every(id => previous.projectIds.includes(id)) ? previous.projectIds : selected;
    const context = { start: contextForm.elements.start.value, end: contextForm.elements.end.value,
      location: readText("location"), attendees, projectIds,
      agendaExtra: readText("agendaExtra"), notes: readText("notes") };
    try {
      const raw = snapshot();
      raw.workspace = XLProTrackingWorkflow.updateMeetingDetails(raw.workspace, activeMeetingId,
        contextForm.elements.title.value, context, new Date().toISOString());
      applySnapshot(XLProEvaluationState.validateSnapshot(raw));
      render();
      document.querySelector("#meeting-context-editor").open = true;
      document.querySelector("#meeting-context-form [name='title']").focus({ preventScroll: true });
      announce("Cadre de la réunion validé. Aucun élément n’a été transmis aux dossiers.");
    } catch (error) { trackingError(error); }
  });
  form.querySelectorAll("[data-field]").forEach(input => input.addEventListener("input", () => {
    const values = new Map([...form.querySelectorAll("[data-outcome]")].map(row => [row.dataset.outcome,
      Object.fromEntries([...row.querySelectorAll("[data-field]")].filter(field =>
        field.dataset.field !== "by" || field.value !== "" ||
        Object.hasOwn(currentMeeting().outcomes.find(outcome => outcome.id === row.dataset.outcome), "by"))
        .map(field => [field.dataset.field, field.value]))]));
    if (!updateOutcomes(outcomes => outcomes.map(outcome => ({ ...outcome, ...values.get(outcome.id) })))) return;
    input.setCustomValidity("");
    document.querySelector("#meeting-summary").innerHTML = meetingSummary(currentMeeting());
    document.querySelector("#meeting-error").hidden = true;
  }));
  form.querySelectorAll("[data-remove-outcome]").forEach(button => button.addEventListener("click", () => {
    const rowIndex = [...form.querySelectorAll("[data-outcome]")].indexOf(button.closest("[data-outcome]"));
    const removed = { outcome: currentMeeting().outcomes[rowIndex], index: rowIndex };
    if (!updateOutcomes(outcomes => outcomes.filter(outcome => outcome.id !== button.dataset.removeOutcome))) return;
    removedOutcome = removed;
    render();
    const remaining = sheet.querySelectorAll(".meeting-outcome textarea");
    (remaining[Math.min(rowIndex, remaining.length - 1)] || document.querySelector("#add-outcome")).focus({ preventScroll: true });
    announce("Élément retiré du brouillon temporaire. Aucun dossier modifié.");
  }));
  const undo = document.querySelector("#undo-outcome");
  if (undo) undo.addEventListener("click", () => {
    const restoredIndex = removedOutcome.index;
    if (!updateOutcomes(outcomes => {
      const restored = [...outcomes];
      restored.splice(restoredIndex, 0, removedOutcome.outcome);
      return restored;
    })) return;
    removedOutcome = null;
    render();
    sheet.querySelectorAll(".meeting-outcome textarea")[restoredIndex].focus();
    announce("Élément rétabli à sa place dans le brouillon.");
  });
  const add = document.querySelector("#add-outcome");
  if (add) add.addEventListener("click", () => {
    if (currentMeeting().outcomes.length >= 100) {
      trackingError(new XLProTrackingWorkflow.TrackingError());
      return;
    }
    if (!updateOutcomes(outcomes => [...outcomes, { id: crypto.randomUUID(), kind: "note", text: "", projectId: "" }])) return;
    render();
    const fields = sheet.querySelectorAll(".meeting-outcome textarea");
    fields[fields.length - 1].focus();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (currentMeeting().closedAt || currentMeeting().dashboardSource) return;
    try {
      if (route() === "meeting-review") {
        const next = XLProMeetingWorkflow.closeMeeting({ projects, meetings }, activeMeetingId, new Date().toISOString());
        const raw = snapshot();
        raw.meeting = storedMeeting(next.meetings[0]);
        raw.workspace.meetings = next.meetings.slice(1).map(meeting => storedMeeting(
          meeting.id === activeMeetingId ? { ...meeting, updatedAt: meeting.closedAt } : meeting, true));
        raw.workspace = XLProTrackingWorkflow.linkActions(raw.workspace, next.meetings);
        const valid = XLProEvaluationState.validateSnapshot(raw);
        workspace = valid.workspace;
        const materialized = XLProEvaluationState.materialize(valid, fixtureProjects, XLProMeetingWorkflow);
        projects = materialized.projects.filter(record => examplesEnabled || record.localRecord);
        meetings = materialized.meetings;
        removedOutcome = null;
        location.hash = "meetings";
        announce(desktop ? "Réunion clôturée. Vérifie la confirmation de sauvegarde locale." : "Réunion clôturée dans l’aperçu. Ajouts aux dossiers en mémoire seulement.");
      } else {
        XLProMeetingWorkflow.previewClose({ projects, meetings }, activeMeetingId);
        location.hash = "meeting-review";
      }
    } catch (error) {
      handleMeetingError(error);
    }
  });
}

function planningTimeline(rows) {
  const dated = rows.filter(row => row.start || row.due);
  if (!dated.length) return "";
  const dates = dated.flatMap(row => [row.start, row.due].filter(Boolean)).sort();
  const first = dates[0], last = dates.at(-1), instant = value => Date.parse(`${value}T00:00:00.000Z`);
  const length = Math.max(86400000, instant(last) - instant(first));
  return `<details class="planning-timeline"><summary>Frise des dates renseignées · ${formatDay(first)} → ${formatDay(last)}</summary>
    <p class="form-note">Lecture seule. Une date seule est un repère, pas une durée ; les dossiers sans date restent dans la liste ci-dessous.</p>
    <ol>${dated.map(row => {
      const record = workspace.projects.find(project => project.id === row.id);
      const start = row.start || row.due, end = row.due || row.start;
      const x = Math.min(996, (instant(start) - instant(first)) / length * 1000);
      const width = Math.max(4, (instant(end) - instant(start)) / length * 1000);
      return `<li><button class="text-link" data-open-project="${row.id}">PV-${String(record.num).padStart(4, "0")} · ${escapeHtml(record.title)}</button><svg viewBox="0 0 1000 18" preserveAspectRatio="none" role="img" aria-label="${start} → ${end}"><title>${start} → ${end}</title><line x1="0" y1="9" x2="1000" y2="9"></line><rect x="${x}" y="4" width="${width}" height="10" rx="3"></rect></svg><span>${formatDay(start)}${end !== start ? ` → ${formatDay(end)}` : ""}</span></li>`;
    }).join("")}</ol></details>`;
}

function dailySummary() {
  const monday = new Date(`${displayedDay}T00:00:00.000Z`);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const first = monday.toISOString().slice(0, 10);
  const completed = workspace.projects.flatMap(project => project.steps).filter(step => {
    if (step.state !== "ok") return false;
    const day = step.completedOn || (step.doneAt ? XLProTrackingWorkflow.calendarDay(step.doneAt, deviceTimeZone()) :
      /^\d{4}-\d\d-\d\d$/.test(step.dashboardSource?.doneAt || "") ? step.dashboardSource.doneAt : null);
    return day && day >= first && day <= displayedDay;
  }).length;
  const bugs = workspace.projects.flatMap(project => project.items).filter(item => item.type === "bug" && item.state !== "done").length;
  const upcoming = workspace.meetings.filter(meeting => !meeting.closedAt && !meeting.dashboardSource &&
    meeting.context?.start && meeting.context.start >= `${displayedDay}T00:00`).sort((a, b) => a.context.start.localeCompare(b.context.start)).slice(0, 3);
  return `<section class="daily-summary"><h2>Cette semaine et les prochains rendez-vous</h2><p>${completed} étape(s) réalisée(s) depuis le ${formatDay(first)} · ${bugs} anomalie(s) ouverte(s). Les réalisations sans date connue ne sont pas affectées à une semaine.</p>
    ${upcoming.length ? `<ul>${upcoming.map(meeting => `<li><button class="text-link" data-meeting-open="${meeting.id}">${escapeHtml(meeting.title)}</button> · ${escapeHtml(meeting.context.start.replace("T", " à "))}</li>`).join("")}</ul>` : '<p class="form-note">Aucune prochaine réunion datée dans le suivi. Crée une réunion ou importe un fichier ICS ; aucun agenda distant n’est interrogé.</p>'}</section>`;
}

function projectBoard() {
  if (!workspace.projects.length) return "";
  return `<details class="workspace-board" ${boardOpen ? "open" : ""}><summary>Tableau des dossiers · déplacer et ordonner</summary><p class="form-note">Glisse un dossier dans une colonne ou utilise les commandes. Changer de colonne choisit un statut manuel, sans terminer ses étapes. Réordonner dans la même colonne conserve son mode de suivi. L’ordre est conservé dans le registre.</p>
    <div class="board-columns">${Object.entries({ todo: "À faire", wip: "En cours", done: "Terminé" }).map(([status, title]) =>
    `<section data-board-column="${status}" aria-label="${title}"><h2>${title}</h2><ol>${workspace.projects.filter(project => project.status === status).map(project =>
      `<li draggable="true" data-board-project="${project.id}"><button class="text-link" data-open-project="${project.id}">PV-${String(project.num).padStart(4, "0")} · ${escapeHtml(project.title)}</button>
      <form class="local-record-form" data-board-form="${project.id}"><label>Statut<select name="status">${Object.entries({ todo: "À faire", wip: "En cours", done: "Terminé" }).map(([value, name]) =>
        `<option value="${value}" ${value === status ? "selected" : ""}>${name}</option>`).join("")}</select></label><div class="form-actions"><button class="button" type="submit">Déplacer</button><button class="text-link" type="reset">Annuler</button></div></form>
      <div class="form-actions"><button class="text-link" data-board-order="${project.id}" data-direction="-1" aria-label="Monter PV-${project.num}">Monter</button><button class="text-link" data-board-order="${project.id}" data-direction="1" aria-label="Descendre PV-${project.num}">Descendre</button></div></li>`).join("")}</ol></section>`).join("")}</div></details>`;
}

function removalView(projectId = null, meeting = null) {
  const record = workspace.projects.find(project => project.id === projectId);
  if (meeting && (meeting.closedAt || meeting.dashboardSource || meeting.id === "demo-integration-meeting")) return "";
  const options = meeting ? [["meeting", meeting.id, "Ce brouillon de réunion"]] : [
    ["project", record.id, "Ce dossier et son contenu"],
    ...record.steps.map(step => ["step", step.id, `Étape : ${step.text}`]),
    ...record.points.map(point => ["point", point.id, `Journal : ${point.text}`]),
    ...record.items.map(item => ["item", item.id, `Élément : ${item.title}`])
  ];
  return `<details class="record-removal"><summary>Retirer un élément du suivi</summary>
    <p class="form-note">Les comptes rendus clôturés, archives et liens de réunion sont protégés. Un dossier encore lié ne peut pas être retiré. Tu peux annuler le dernier retrait dans cette fenêtre. Exporte une sauvegarde pour le conserver au-delà.</p>
    <form class="local-record-form" data-record-removal="${projectId || ""}"><label class="wide">Élément à retirer<select name="entity">${options.map(([kind, id, label]) => `<option value="${kind}|${id}">${escapeHtml(label)}</option>`).join("")}</select></label>
      <label class="wide">Saisis RETIRER pour confirmer<input name="confirmation" required pattern="RETIRER" autocomplete="off"></label>
      <div class="form-actions wide"><button class="button" type="submit">Confirmer le retrait</button><button class="text-link" type="reset">Annuler</button></div></form></details>`;
}

function meetingToolsView(meeting) {
  if (meeting.id === "demo-integration-meeting") return "";
  const agenda = !meeting.closedAt && !meeting.dashboardSource ? XLProWorkspaceOperations.meetingText(workspace, meeting.id, "agenda", displayedDay) : null;
  const minutes = XLProWorkspaceOperations.meetingText(workspace, meeting.id, "minutes", displayedDay);
  return `<section class="meeting-tools"><h3>Préparer et partager le texte</h3>${agenda ? `<details><summary>Ordre du jour actualisé depuis les dossiers liés</summary><p class="form-note">Recalculé à l’affichage depuis les dossiers suivis, pas depuis les exemples. Ce n’est pas une preuve de l’état historique d’une réunion.</p><textarea readonly rows="8" aria-label="Ordre du jour à copier">${escapeHtml(agenda)}</textarea><button class="button" data-copy-meeting="agenda">Copier l’ordre du jour</button></details>` : ""}
    <details><summary>Compte rendu à copier</summary><textarea readonly rows="8" aria-label="Compte rendu à copier">${escapeHtml(minutes)}</textarea><button class="button" data-copy-meeting="minutes">Copier le compte rendu</button></details>
    <button class="text-link" id="meeting-follow-up">Préparer une réunion de suite</button><p class="form-note">Crée un nouveau brouillon sans date, sans ancien élément ni nouvelle transmission. Les minutes d’origine restent intactes.</p>${removalView(null, meeting)}</section>`;
}

function bindWorkspaceControls() {
  sheet.querySelector(".workspace-board")?.addEventListener("toggle", event => { boardOpen = event.target.open; });
  const ready = current => {
    if (pendingLocalForms().some(form => form !== current)) { warnUnsubmittedForm(); return false; }
    return true;
  };
  sheet.querySelectorAll("[data-board-form]").forEach(form => form.addEventListener("submit", event => {
    event.preventDefault();
    if (ready(form)) runTracking(() => XLProWorkspaceOperations.moveProject(workspace, form.dataset.boardForm,
      form.elements.status.value, null, new Date().toISOString()));
  }));
  sheet.querySelectorAll("[data-board-order]").forEach(button => button.addEventListener("click", () => {
    if (!ready()) return;
    const project = workspace.projects.find(project => project.id === button.dataset.boardOrder);
    const column = workspace.projects.filter(entry => entry.status === project.status), index = column.indexOf(project);
    const direction = Number(button.dataset.direction);
    if ((direction < 0 && index === 0) || (direction > 0 && index === column.length - 1)) return;
    runTracking(() => XLProWorkspaceOperations.moveProject(workspace, project.id, project.status,
      column[index + (direction < 0 ? -1 : 2)]?.id || null, new Date().toISOString()));
  }));
  sheet.querySelectorAll("[data-board-project]").forEach(item => {
    item.addEventListener("dragstart", event => {
      if (!ready()) { event.preventDefault(); return; }
      draggedProject = item.dataset.boardProject; event.dataTransfer.setData("text/plain", draggedProject);
      event.dataTransfer.effectAllowed = "move";
    });
    item.addEventListener("dragend", () => { draggedProject = null; });
  });
  sheet.querySelectorAll("[data-board-column]").forEach(column => {
    column.addEventListener("dragover", event => { if (draggedProject) event.preventDefault(); });
    column.addEventListener("drop", event => {
      if (!draggedProject) return;
      event.preventDefault();
      const id = draggedProject; draggedProject = null;
      if (!ready()) return;
      const before = event.target.closest("[data-board-project]")?.dataset.boardProject || null;
      runTracking(() => XLProWorkspaceOperations.moveProject(workspace, id, column.dataset.boardColumn, before, new Date().toISOString()));
    });
  });
  sheet.querySelectorAll("[data-meeting-open]").forEach(button => button.addEventListener("click", () => {
    if (!ready()) return;
    activeMeetingId = button.dataset.meetingOpen; location.hash = "meetings";
  }));
  sheet.querySelectorAll("[data-copy-meeting]").forEach(button => button.addEventListener("click", async () => {
    const text = XLProWorkspaceOperations.meetingText(workspace, activeMeetingId, button.dataset.copyMeeting, displayedDay);
    if (!desktop?.copyText) { button.closest("details").querySelector("textarea").select(); announce("Texte sélectionné. Copie-le avec Ctrl C."); return; }
    const result = await desktop.copyText(text);
    announce(result.ok ? "Texte copié dans le presse-papiers Windows. Aucun envoi." : "Copie impossible. Sélectionne le texte puis utilise Ctrl C.");
  }));
  sheet.querySelector("#meeting-follow-up")?.addEventListener("click", () => {
    if (!ready()) return;
    try {
      const raw = snapshot(), id = crypto.randomUUID();
      raw.workspace = XLProWorkspaceOperations.followUp(raw.workspace, activeMeetingId, id, new Date().toISOString());
      raw.navigation.meetingId = id; raw.navigation.route = "meetings";
      applySnapshot(XLProEvaluationState.validateSnapshot(raw)); render();
    } catch (error) { trackingError(error); }
  });
  sheet.querySelectorAll("[data-record-removal]").forEach(form => form.addEventListener("submit", event => {
    event.preventDefault();
    if (!ready(form) || form.elements.confirmation.value !== "RETIRER") return;
    try {
      const [kind, id] = form.elements.entity.value.split("|"), raw = snapshot();
      const result = XLProWorkspaceOperations.remove(raw.workspace, kind, form.dataset.recordRemoval, id, new Date().toISOString());
      raw.workspace = result.workspace;
      const returns = {};
      if (kind === "project") {
        raw.navigation.activeId = raw.workspace.projects[0]?.id || "demo-envelope"; raw.navigation.route = "dashboard";
        for (const collection of ["drafts", "reports"]) {
          returns[collection] = raw[collection].filter(pair => pair[0] === id);
          raw[collection] = raw[collection].filter(pair => pair[0] !== id);
        }
      }
      if (kind === "meeting") raw.navigation.meetingId = raw.workspace.meetings[0]?.id || "demo-integration-meeting";
      const valid = XLProEvaluationState.validateSnapshot(raw);
      removedRecord = { ...result.removed, returns }; applySnapshot(valid); render();
    } catch (error) { trackingError(error); }
  }));
  sheet.querySelector("#restore-record")?.addEventListener("click", () => {
    if (!ready()) return;
    try {
      const raw = snapshot();
      raw.workspace = XLProWorkspaceOperations.restore(raw.workspace, removedRecord, new Date().toISOString());
      for (const collection of ["drafts", "reports"]) raw[collection].push(...(removedRecord.returns?.[collection] || []));
      const valid = XLProEvaluationState.validateSnapshot(raw);
      removedRecord = null; applySnapshot(valid); render();
      announce("Retrait annulé sans remplacer les autres modifications.");
    } catch (error) { trackingError(error); }
  });
}

function overview() {
  const record = project();
  if (!record) return `<header class="today-header"><div><h1>Ton espace de travail.</h1><p>Uniquement tes dossiers. Aucun exemple n’est ajouté à ton suivi.</p></div></header>
    <section class="planning-empty"><h2>Par quoi commençons-nous ?</h2><p>Crée ton premier dossier ou utilise « Reprise de l’ancien Dashboard » dans la barre du profil pour analyser un export. L’aperçu ne transfère rien sans sauvegarde et confirmation.</p><button class="button primary" data-new-project>+ Nouveau dossier</button></section>${dailySummary()}${dailyPlanning()}`;
  const outstanding = workspace.projects.filter(entry => openItems(entry));
  return `<div class="today-overview"><header class="today-header"><div><h1>Aujourd’hui.</h1><p>Le travail à reprendre. Le contexte pour avancer.</p></div><div class="today-actions"><button class="button primary" data-new-project>+ Nouveau dossier</button><span class="today-demo">${workspace.projects.length} ${workspace.projects.length > 1 ? "dossiers suivis" : "dossier suivi"}${examplesEnabled ? " · 3 exemples" : ""}<br><strong>${workspace.projects.filter(project => project.dashboardSource).length} dossier(s) repris d’un export</strong></span></div></header>
    <div class="today-layout"><section class="today-register"><div class="section-heading"><h2>Les dossiers à reprendre</h2><span>Du suivi à la vérification</span></div><div class="register-columns" aria-hidden="true"><span>Dossier</span><span>Environnement</span><span>État</span></div><ul class="today-list">${projects.map(item => `<li class="today-row ${item.id === activeId ? "selected" : ""}"><button class="today-project" data-open-project="${item.id}"><span class="today-project-ref">${item.reference} <span>· ${escapeHtml(item.family)} · ${item.localRecord ? "suivi" : "exemple"}</span></span><strong>${escapeHtml(item.title)}</strong><span class="today-next">${escapeHtml(item.next)}</span></button><span class="environment-pill ${item.scope.startsWith("Base globale") ? "shared" : ""}">${icons.scope}${environmentLabel(item)}</span><span class="badge ${["À clarifier", "Bloqué"].includes(item.status) ? "amber" : item.status === "Terminé" ? "green" : ""}">${item.status}</span></li>`).join("")}</ul><div class="register-footnote"><span class="status-dot" aria-hidden="true"></span>La base locale et la base globale restent deux environnements distincts. Un environnement non renseigné n’est pas assimilé à une base locale.</div>
    </section>
    <aside class="resume-panel"><div class="resume-heading"><span class="resume-signal" aria-hidden="true"></span><h2>Reprendre le fil</h2></div><span class="reference-badge">${record.reference}</span><h3>${escapeHtml(record.title)}</h3><div class="resume-rule"></div><span class="resume-label">Prochaine vérification</span><p class="resume-next">${escapeHtml(record.next)}</p><p class="resume-description">${record.nextNote}</p><button class="button primary" data-open-project="${record.id}">Reprendre ce dossier ${icons.arrow}</button><a class="resume-assistant" href="#assistant">Ouvrir directement l’Assistant ${icons.arrow}</a><div class="resume-context"><span>${record.contour}</span><span>${environmentLabel(record)}</span></div></aside></div>
    ${dailySummary()}${dailyPlanning()}${projectBoard()}
    ${outstanding.length ? `<section class="daily-issues" aria-label="Éléments locaux à suivre"><h2>Anomalies et évolutions à suivre</h2>${outstanding.map(entry => `<button class="text-link" data-open-project="${entry.id}" data-project-section="items">${`PV-${String(entry.num).padStart(4, "0")}`} · ${openItems(entry)} élément(s) à suivre →</button>`).join("")}</section>` : ""}
    </div>`;
}

function comparison(record) {
  if (record.localRecord) {
    return '<section><h2>Comparer deux fichiers sélectionnés.</h2><p class="tracking-empty">Le bouton « Comparer deux fichiers… » ci-dessous ouvre la sélection Windows. La comparaison locale montre les empreintes et écarts de lignes, sans modification ni interprétation métier. Elle ne s’exécute pas automatiquement pour ce dossier.</p><button class="text-link" data-investigation-view="evidence">Revenir aux constats et aux hypothèses →</button></section>';
  }
  return `<section class="comparison-work"><div class="section-heading"><h2>Comparer sans modifier</h2><span>Illustration uniquement</span></div><p class="investigation-note">Le principe d’une comparaison utile : montrer les deux côtés, nommer l’écart et garder la source visible. Les valeurs ci-dessous sont fictives.</p><div class="comparison-headings"><span><span class="comparison-side expected">A</span>Résultat attendu</span><span><span class="comparison-side observed">B</span>Résultat observé</span></div><div class="comparison-table" role="region" aria-label="Comparaison fictive du cas attendu et observé" tabindex="0"><table><thead><tr><th>Élément du cas</th><th>Attendu · A</th><th>Observé · B</th></tr></thead><tbody><tr><th scope="row">Dossier</th><td>${record.reference}</td><td>${record.reference}</td></tr><tr><th scope="row">Contour</th><td>${record.contour}</td><td>${record.contour}</td></tr><tr class="comparison-difference"><th scope="row">État du cas fictif</th><td><span class="diff-symbol">−</span>Résultat de référence</td><td><span class="diff-symbol">+</span>Écart à examiner</td></tr></tbody></table></div><div class="comparison-meaning"><strong>Différence ne signifie pas cause identifiée.</strong><p>Cet aperçu ne lit pas de fichier ni de base. Une vraie comparaison devra établir les versions, les critères et les limites de lecture avant de conclure.</p></div><button class="text-link" data-investigation-view="evidence">Revenir aux constats et aux hypothèses ${icons.arrow}</button></section>`;
}

function assistant(record) {
  const badges = { observed: "green", hypothesis: "amber", proposal: "" };
  return `<section class="assistant-workspace">
    <header class="sheet-header assistant-heading">
      <div><h1>Assistant</h1><p class="assistant-dossier"><span class="reference-badge">${record.reference}</span><a href="#dossier" aria-label="Revenir au suivi">${escapeHtml(record.title)}</a></p></div>
      <nav class="assistant-panel-nav" aria-label="Panneaux de travail">
        <button class="button" data-assistant-panel="atelier" aria-controls="atelier-tools-panel" aria-expanded="false">Atelier</button>
        <button class="button" data-assistant-panel="evidence" aria-controls="assistant-evidence-panel" aria-expanded="false">Preuves</button>
        <button class="button jump-report" data-assistant-panel="return" aria-controls="assistant-return-panel" aria-expanded="false">Retour au suivi</button>
        <details class="panel-arrangement"><summary>Disposition</summary><div><button class="text-link" data-panel-resize="-40">Réduire le panneau</button><button class="text-link" data-panel-resize="40">Élargir le panneau</button><button class="text-link" id="assistant-panel-side">Placer le panneau à gauche</button><button class="text-link" id="assistant-panel-reset">Réinitialiser la disposition</button></div></details>
      </nav>
    </header>
    <div class="assistant-layout"><section class="evidence-work">
      <div id="operational-assistant"></div>
    </section><aside class="investigation-aside" aria-label="Panneau de travail" hidden>
      <div class="assistant-panel-heading"><h2 id="assistant-panel-title">Preuves</h2><button class="text-link" data-close-assistant-panel>Fermer le panneau</button></div>
      <section id="assistant-evidence-panel" hidden>
      <details class="dossier-context"><summary>Repères du dossier ${record.reference}</summary><p>${escapeHtml(record.description)}</p><p>${escapeHtml(record.scope)} · Contour ${escapeHtml(record.contour)}</p>${scheduleSummary(record)}</details>
      <div class="operational-actions"><button class="button" data-assistant-read="read">Lire un fichier texte…</button><button class="button" data-assistant-read="compare">Comparer deux fichiers…</button></div>
      <p class="form-note">Sélection locale explicite. Afficher une preuve ne l’envoie pas à Copilot.</p>
      <div id="assistant-evidence-readings"></div>
      <nav class="investigation-tabs" aria-label="Vues de l’investigation"><button data-investigation-view="evidence" aria-pressed="${investigationView === "evidence"}">Constats & pistes</button><button data-investigation-view="compare" aria-pressed="${investigationView === "compare"}">Comparer les deux côtés <span>A / B</span></button></nav>
      ${investigationView === "compare" ? comparison(record) : `
      <div class="section-heading"><h2>Constats & pistes</h2><span>${record.localRecord ? "Lecture sur action explicite" : "3 éléments d’exemple"}</span></div>
      <p class="investigation-note">Distingue les faits lus, les hypothèses et les opérations effectivement exécutées. Les exemples ci-dessous ne sont pas des preuves.</p>
      ${record.localRecord ? '<p class="tracking-empty">Aucun diagnostic n’est inventé pour ce dossier. Utilise les lectures et la connexion explicites ci-dessous, puis relis la synthèse avant de la transmettre.</p>' : '<details class="example-evidence"><summary>Consulter les exemples de raisonnement</summary>'}<ol class="evidence-list">${record.observations.map(entry => `<li class="evidence-entry ${entry[1]}"><div class="evidence-title"><span class="evidence-symbol" aria-hidden="true">${entry[1] === "observed" ? "✓" : entry[1] === "hypothesis" ? "?" : "↗"}</span><h3>${entry[0]}</h3><span class="badge ${badges[entry[1]]}">${entry[1] === "observed" ? "Dans l’exemple" : entry[1] === "hypothesis" ? "À vérifier" : "Non exécuté"}</span></div><p>${entry[2]}</p><div class="evidence-source"><span>${entry[3]}</span><code>${entry[4]}</code></div></li>`).join("")}</ol>${record.localRecord ? "" : "</details>"}`}
      </section>
      <section id="assistant-return-panel" hidden>
      <section class="report-block"><div class="report-heading"><span class="report-symbol" aria-hidden="true">${icons.arrow}</span><h2>Le retour au suivi</h2></div><p>Garde une synthèse utile et la prochaine vérification dans le même dossier.</p><label for="report" class="report-label">${record.localRecord ? "Synthèse manuelle et prochaine vérification" : "Synthèse d’exemple, modifiable pour essayer"}</label><textarea id="report" maxlength="4000">${escapeHtml(drafts.get(record.id) ?? record.report)}</textarea><span class="report-note">Brouillon temporaire · rien n’est enregistré.</span><button class="button primary" id="return-report">Voir ce retour dans le Dashboard ${icons.arrow}</button></section>
      <details class="permission-details"><summary><span class="permission-lock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>Les accords restent distincts<span class="permission-chevron" aria-hidden="true">⌄</span></summary><div class="permission-content"><div class="permission"><span>IA / envoi cloud</span><strong>Accord à chaque envoi</strong></div><div class="permission"><span>Fichiers et études</span><strong>Sélection Windows explicite</strong></div><div class="permission"><span>Sources et catalogue</span><strong>Accords par demande</strong></div><div class="permission"><span>Commandes locales</span><strong>Confirmation distincte</strong></div><p>Changer d’espace n’accorde aucun accès. L’Assistant intégré s’active ici ; son atelier de compilation est choisi séparément. La fermeture attend la fin de ses opérations et arrête uniquement son moteur. Déconnecter n’annule aucun travail accepté. Un ancien moteur relié reste indépendant.</p></div></details>
      </section>
    </aside><div class="assistant-splitter" role="separator" tabindex="0" aria-label="Largeur du panneau de travail" aria-orientation="vertical" aria-valuemin="280" aria-valuemax="520" aria-valuenow="${assistantPanelWidth}" hidden></div></div></section>`;
}

function resizeAssistantPanel(width) {
  const region = sheet.querySelector(".assistant-workspace");
  if (!region) return;
  const maximum = Math.max(280, Math.min(520, Math.floor(region.querySelector(".assistant-layout").clientWidth * .44)));
  assistantPanelWidth = Math.max(280, Math.min(maximum, width));
  region.style.setProperty("--panel-width", `${assistantPanelWidth}px`);
  region.dataset.panelSide = assistantPanelLeft ? "left" : "right";
  region.querySelector(".assistant-splitter").setAttribute("aria-valuenow", String(assistantPanelWidth));
  region.querySelector(".assistant-splitter").setAttribute("aria-valuemax", String(maximum));
  region.querySelector("#assistant-panel-side").textContent = `Placer le panneau à ${assistantPanelLeft ? "droite" : "gauche"}`;
}

function showAssistantPanel(panel, focus = false) {
  const region = sheet.querySelector(".assistant-workspace");
  if (!region) return;
  assistantPanel = panel;
  region.dataset.panel = panel;
  resizeAssistantPanel(assistantPanelWidth);
  region.querySelector(".assistant-splitter").hidden = !panel;
  region.querySelectorAll("[data-assistant-panel]").forEach(button => {
    button.setAttribute("aria-expanded", String(button.dataset.assistantPanel === panel));
  });
  region.querySelector(".investigation-aside").hidden = !["evidence", "return"].includes(panel);
  for (const [id, value] of [["atelier-tools-panel", "atelier"], ["assistant-evidence-panel", "evidence"], ["assistant-return-panel", "return"]]) {
    const element = region.querySelector(`#${id}`);
    if (element) element.hidden = panel !== value;
  }
  region.querySelector("#assistant-panel-title").textContent = panel === "return" ? "Retour au suivi" : "Preuves";
  if (focus && panel) {
    const target = panel === "return" ? region.querySelector("#report") :
      region.querySelector(panel === "atelier" ? "#atelier-tools-panel" : "#assistant-evidence-panel");
    target?.focus({ preventScroll: true });
  }
}

function about() {
  return `<section class="about"><h1>Un suivi local, deux espaces.</h1><p>${examplesEnabled ? "Le mode de démonstration utilise trois dossiers et une réunion fictifs. " : "Le suivi affiche uniquement tes dossiers et réunions. "}Tu peux créer tes propres dossiers et réunions. Le logiciel Windows permet aussi de préparer une fusion depuis un export pris en charge, après sauvegarde et confirmation ; les anciens outils ne sont pas modifiés. Dans un navigateur, les essais restent temporaires et aucun fichier n’est importé.</p>
    <h2>Ce que tu peux utiliser</h2><ul><li>Créer et modifier un dossier, rechercher et conserver sa référence.</li><li>Définir sa priorité, ses dates facultatives et retrouver les échéances dans le Planning.</li><li>Ajouter, ordonner, bloquer, terminer ou rouvrir ses étapes.</li><li>Suivre les réalisations annuelles, créer des familles et objectifs, puis classer les dossiers et les exceptions de leurs étapes.</li><li>Consigner des constats, décisions, blocages et notes datés dans le journal.</li><li>Suivre les anomalies et évolutions du dossier, leur référence et l’historique de leurs états.</li><li>Préparer une réunion nommée, prévisualiser ses effets et la clôturer explicitement.</li><li>Retrouver les actions dans les étapes et les décisions dans le journal, avec leur source.</li><li>Passer du Dashboard à l’Assistant et rédiger un retour manuel dans le même dossier.</li><li>Utiliser la recherche rapide et le mode concentration.</li></ul>
    <h2>Corriger une réalisation</h2><p>Depuis une étape terminée, active la correction de date et enregistre le jour réel de réalisation, même antérieur à la création du dossier. Le bilan annuel se recalcule sans changer l’heure de clôture enregistrée, l’année prévue ou le compte rendu source. Décoche pour revenir à la date enregistrée ; rouvrir l’étape retire la correction.</p>
    ${desktop ? '<h2>Conserver une copie externe</h2><p>Sauvegardes externes, dans la barre du profil, permet d’exporter tout le suivi et de restaurer un fichier vérifié après confirmation de remplacement. Le fichier est non chiffré et doit rester hors du profil. Ce n’est ni une migration des anciens outils ni une réparation de base SQLite structurellement endommagée.</p>' : ""}
    <h2>Assistant intégré et conditions d’utilisation</h2><p>Le moteur Python figé, le SDK et le CLI Copilot non modifié sont embarqués. Aucun ancien Assistant ni Python installé n’est requis. La connexion GitHub reste explicite. Pour compiler, choisis l’atelier Build\\LocalDev existant avec Sources, Data, ses scripts de sécurité et son outillage ; cela n’importe pas son historique. Les accords cloud, sources, catalogue, étude et commandes restent distincts. Les imports ICS créent des brouillons après aperçu ; ce n’est pas une synchronisation. Les minutes clôturées restent immuables et une réunion de suite ne rejoue aucun effet. La distribution est non signée ; les tâches cloud et le débogage réels exigent une qualification dans l’environnement autorisé.</p>
    <h2>Navigation et confort</h2><p>Le dossier garde son contexte et sa position de lecture dans la fenêtre. La liste se replie sur les fenêtres étroites. Le mouvement réduit du système est respecté. Ctrl K ouvre la recherche. Les formulaires non validés demandent une validation ou une annulation avant de changer de vue.</p><a class="button primary" href="#dashboard">Revenir au travail du jour ${icons.arrow}</a></section>`;
}

function render(focusMain = false) {
  if (desktop && !profileLoaded) return;
  XLProOperationalAssistant.unmount();
  if (visibleKey) positions.set(visibleKey, window.scrollY);
  const currentRoute = route();
  displayedDay = localDay();
  planningRows = XLProTrackingWorkflow.planWorkspace(workspace, displayedDay);
  const nextKey = `${currentRoute}:${activeId}`;
  document.querySelector("#dashboard-link").toggleAttribute("aria-current", !["assistant", "about"].includes(currentRoute));
  document.querySelector("#assistant-link").toggleAttribute("aria-current", currentRoute === "assistant");
  const currentLink = document.querySelector(currentRoute === "assistant" ? "#assistant-link" : "#dashboard-link");
  if (currentRoute !== "about") currentLink.setAttribute("aria-current", "page");
  document.querySelector("#product-name").textContent = currentRoute === "assistant" ? "XLPro ASSISTANT INTEGRATION" : currentRoute === "about" ? "À PROPOS DE CET APERÇU" : "XLPro DASHBOARD INTEGRATION";
  document.body.dataset.workspace = currentRoute;
  const tracking = document.querySelector("#tracking-nav");
  tracking.hidden = currentRoute === "assistant" || currentRoute === "about";
  tracking.querySelectorAll("a").forEach(link => {
    const selected = link.hash === "#meetings" ? ["meetings", "meeting-review"].includes(currentRoute) : link.hash === `#${currentRoute}`;
    if (selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelector("#mobile-dossiers").innerHTML = `${project()?.reference || "Aucun dossier"} · Changer de dossier <span aria-hidden="true">⌄</span>`;
  sheet.innerHTML = '<p id="tracking-error" class="meeting-error" role="alert" hidden></p>' +
    (removedRecord ? '<div class="meeting-undo" role="status">Élément retiré du suivi.<button class="text-link" id="restore-record">Annuler le retrait</button><span>Disponible dans cette fenêtre, sans écraser les autres modifications.</span></div>' : "") +
    (["assistant", "dossier"].includes(currentRoute) && !project() ? '<section class="planning-empty"><h1>Choisis un dossier pour continuer.</h1><p>Le suivi et l’Assistant travaillent dans le contexte d’un dossier. Aucun diagnostic ou rapport fictif n’est créé.</p><button class="button primary" data-new-project>+ Nouveau dossier</button></section>' : currentRoute === "assistant" ? assistant(project()) : currentRoute === "about" ? about() : currentRoute === "annual" ? annualView() : currentRoute === "planning" ? planningView() : currentRoute === "dashboard" ? overview() : currentRoute === "meetings" || currentRoute === "meeting-review" ? meetingView(currentRoute === "meeting-review") : dashboard(project()));
  sheet.classList.remove("workspace-change");
  if (visibleKey && nextKey !== visibleKey) {
    void sheet.offsetWidth;
    sheet.classList.add("workspace-change");
  }
  visibleKey = nextKey;
  renderIndex();
  sheet.querySelectorAll("[data-new-project]").forEach(button => button.addEventListener("click", () => openProjectEditor()));
  sheet.querySelector("#edit-project")?.addEventListener("click", () => openProjectEditor(activeId));
  sheet.querySelectorAll("[data-source-meeting], [data-fixture-source]").forEach(button => button.addEventListener("click", () => {
    activeMeetingId = button.dataset.sourceMeeting || "demo-integration-meeting";
    removedOutcome = null;
    location.hash = "meetings";
  }));
  const addStepForm = sheet.querySelector("#add-step-form");
  if (addStepForm) addStepForm.addEventListener("submit", event => {
    event.preventDefault();
    if (addStepForm.dataset.submitted) return;
    const text = addStepForm.elements.text.value;
    if (runTracking(() => XLProTrackingWorkflow.addStep(workspace, activeId, text, crypto.randomUUID(), new Date().toISOString()),
      () => document.querySelector("#new-step-text").focus({ preventScroll: true }))) {
      addStepForm.dataset.submitted = "true";
    }
  });
  sheet.querySelectorAll("[data-edit-step]").forEach(form => {
    const syncCompletion = (resetting = false) => {
      if (!form.elements.correctCompletion) return;
      const state = resetting ? [...form.elements.state.options].find(option => option.defaultSelected).value :
        form.elements.state.value;
      const checked = resetting ? form.elements.correctCompletion.defaultChecked : form.elements.correctCompletion.checked;
      form.elements.correctCompletion.disabled = state !== "ok";
      form.elements.completedOn.disabled = state !== "ok" || !checked;
    };
    form.elements.state.addEventListener("change", () => syncCompletion());
    form.elements.correctCompletion?.addEventListener("change", () => syncCompletion());
    form.addEventListener("reset", () => syncCompletion(true));
    form.addEventListener("submit", event => {
    event.preventDefault();
    const stepId = form.dataset.editStep;
    const value = form.elements.text.value;
    const state = form.elements.state.value;
    const now = new Date().toISOString();
    runTracking(() => {
      let next = XLProTrackingWorkflow.classifyStep(
        XLProTrackingWorkflow.updateStep(workspace, activeId, stepId, value, state, now), activeId, stepId,
        { year: Number(form.elements.year.value),
        familyId: form.elements.familyId.value === "__inherit" ? null : form.elements.familyId.value,
        goalId: form.elements.goalId.value === "__inherit" ? null : form.elements.goalId.value }, now);
      if (state === "ok" && form.elements.correctCompletion) {
        next = XLProTrackingWorkflow.correctStepCompletion(next, activeId, stepId,
          form.elements.correctCompletion.checked ? form.elements.completedOn.value : null, deviceTimeZone(), now);
      }
      return next;
    },
      () => {
        const next = [...sheet.querySelectorAll("[data-edit-step]")].find(entry => entry.dataset.editStep === stepId);
        next.closest("details").open = true;
        next.elements.state.focus({ preventScroll: true });
      });
    });
  });
  sheet.querySelectorAll("[data-move-step]").forEach(button => button.addEventListener("click", () => {
    const stepId = button.dataset.moveStep;
    runTracking(() => XLProTrackingWorkflow.moveStep(workspace, activeId, stepId, Number(button.dataset.direction), new Date().toISOString()),
      () => {
        const next = [...sheet.querySelectorAll("[data-edit-step]")].find(entry => entry.dataset.editStep === stepId);
        next.closest("details").open = true;
        next.elements.state.focus({ preventScroll: true });
      });
  }));
  bindDossierShortcuts();
  bindMeetingControls();
  bindJournalControls();
  bindAnnualControls();
  bindWorkspaceControls();
  const operational = sheet.querySelector("#operational-assistant");
  sheet.querySelector(".assistant-workspace")?.addEventListener("assistant-panel", event => {
    showAssistantPanel(event.detail);
  });
  if (operational) XLProOperationalAssistant.mount(operational, desktop, project(), text => {
    const report = sheet.querySelector("#report");
    if (!report || !operational.isConnected) return;
    report.value = text;
    report.dispatchEvent(new Event("input", { bubbles: true }));
    showAssistantPanel("return");
    report.focus({ preventScroll: true });
  });
  showAssistantPanel(assistantPanel);
  sheet.querySelectorAll("[data-assistant-panel]").forEach(button => button.addEventListener("click", () => {
    const next = assistantPanel === button.dataset.assistantPanel ? "" : button.dataset.assistantPanel;
    showAssistantPanel(next, next === "return");
  }));
  sheet.querySelectorAll("[data-close-assistant-panel]").forEach(button => button.addEventListener("click", () => {
    const current = assistantPanel;
    showAssistantPanel("");
    sheet.querySelector(`[data-assistant-panel="${current}"]`)?.focus({ preventScroll: true });
  }));
  sheet.querySelectorAll("[data-panel-resize]").forEach(button => button.addEventListener("click", () => {
    resizeAssistantPanel(assistantPanelWidth + Number(button.dataset.panelResize));
    announce(`Largeur du panneau : ${assistantPanelWidth} pixels.`);
  }));
  sheet.querySelector("#assistant-panel-side")?.addEventListener("click", () => {
    assistantPanelLeft = !assistantPanelLeft; resizeAssistantPanel(assistantPanelWidth);
  });
  sheet.querySelector("#assistant-panel-reset")?.addEventListener("click", () => {
    assistantPanelLeft = false; resizeAssistantPanel(340); showAssistantPanel("");
    sheet.querySelector("[data-assistant-panel='atelier']").focus({ preventScroll: true });
  });
  const splitter = sheet.querySelector(".assistant-splitter");
  if (splitter) {
    splitter.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const delta = (event.key === "ArrowLeft" ? 20 : -20) * (assistantPanelLeft ? -1 : 1);
      resizeAssistantPanel(event.key === "Home" ? 280 : event.key === "End" ? 520 : assistantPanelWidth + delta);
    });
    let dragStart;
    splitter.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      dragStart = { x: event.clientX, width: assistantPanelWidth };
      splitter.setPointerCapture(event.pointerId);
    });
    splitter.addEventListener("pointermove", event => {
      if (dragStart) resizeAssistantPanel(dragStart.width + (event.clientX - dragStart.x) * (assistantPanelLeft ? 1 : -1));
    });
    const endDrag = () => { dragStart = null; };
    splitter.addEventListener("pointerup", endDrag);
    splitter.addEventListener("pointercancel", endDrag);
    splitter.addEventListener("lostpointercapture", endDrag);
  }
  sheet.querySelectorAll("[data-assistant-read]").forEach(button => button.addEventListener("click", () => {
    operational?.querySelector(`[data-local="${button.dataset.assistantRead}"]`)?.click();
  }));
  sheet.querySelector("#planning-show-done")?.addEventListener("change", event => {
    showDonePlanning = event.target.checked;
    render();
    sheet.querySelector("#planning-show-done").focus({ preventScroll: true });
  });
  sheet.querySelectorAll("[data-investigation-view]").forEach(button => button.addEventListener("click", () => {
    investigationView = button.dataset.investigationView;
    assistantPanel = "evidence";
    render();
    sheet.querySelector(`.investigation-tabs [data-investigation-view="${investigationView}"]`).focus({ preventScroll: true });
  }));
  sheet.querySelectorAll("[data-section]").forEach(button => button.addEventListener("click", () => {
    const targetSection = button.dataset.section;
    section = targetSection;
    render();
    sheet.querySelector(`.sheet-tabs [data-section="${targetSection}"]`).focus({ preventScroll: true });
  }));
  const report = document.querySelector("#report");
  if (report) {
    report.addEventListener("input", () => {
      drafts.set(activeId, report.value);
      scheduleSave();
    });
    document.querySelector("#return-report").addEventListener("click", () => {
      if (!report.value.trim()) {
        report.setCustomValidity("Ajoute une synthèse pour essayer le retour vers le suivi.");
        report.reportValidity();
        return;
      }
      report.setCustomValidity("");
      reports.set(activeId, report.value.trim());
      location.hash = "dossier";
      announce(desktop ? "Retour affiché dans le suivi. Vérifie la confirmation de sauvegarde locale." : "Retour d’exemple affiché dans le suivi. Aucune sauvegarde effectuée.");
    });
    report.addEventListener("input", () => report.setCustomValidity(""));
  }
  if (focusMain) main.focus({ preventScroll: true });
  window.scrollTo({ top: positions.get(nextKey) ?? 0, behavior: "instant" });
  if (stepToReveal && currentRoute === "dossier") {
    const form = [...sheet.querySelectorAll("[data-edit-step]")].find(entry => entry.dataset.editStep === stepToReveal);
    stepToReveal = null;
    if (form) {
      form.closest("details").open = true;
      form.closest("details").querySelector("summary").focus({ preventScroll: true });
      form.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }
  syncDesktopCopy();
  scheduleSave();
}

const quickSwitch = document.querySelector("#quick-switch");
const quickQuery = document.querySelector("#quick-query");
const quickResults = document.querySelector("#quick-results");

function closeMobileIndex() {
  document.querySelector("#mobile-dossiers").setAttribute("aria-expanded", "false");
  document.querySelector(".dossier-index").classList.remove("mobile-open");
}

function renderQuickResults() {
  const query = quickQuery.value.toLocaleLowerCase("fr");
  const matches = projects.filter(record => searchableText(record).includes(query));
  const record = project();
  const actions = [
    ...(record ? [["assistant", `Investiguer ${record.reference}`, "Ouvrir l’Assistant avec ce dossier"],
    ["compare", "Comparer les deux côtés", "Illustration attendue / observée, sans accès aux données"],
    ["journal", "Consulter le journal", `Retrouver le suivi de ${record.reference}`]] : [["new-project", "Créer un dossier", "Commencer un suivi sans exemple"]]),
    ["meetings", "Préparer une réunion", "Relier actions, décisions et dossiers dans l’aperçu"],
    ["planning", "Consulter le planning", "Retrouver les échéances et priorités des dossiers locaux"],
    ["annual", "Consulter le bilan annuel", "Retrouver les étapes, familles et objectifs de l’année"]
  ].filter(action => `${action[1]} ${action[2]}`.toLocaleLowerCase("fr").includes(query));
  quickResults.innerHTML = `${actions.length ? `<p class="quick-group-label">${record ? `Actions du dossier ${record.reference}` : "Actions du suivi"}</p>${actions.map(action => `<button class="quick-result" data-quick-action="${action[0]}"><span class="quick-result-icon" aria-hidden="true">↗</span><span><strong>${action[1]}</strong><span>${action[2]}</span></span><span class="quick-result-arrow" aria-hidden="true">↵</span></button>`).join("")}` : ""}${matches.length ? '<p class="quick-group-label">Dossiers</p>' : ""}${matches.map(record => `<button class="quick-result" data-quick-project="${record.id}"><span class="quick-result-icon" aria-hidden="true">▤</span><span><strong>${escapeHtml(record.title)}</strong><span>${record.reference} · ${escapeHtml(record.family)}</span></span><span class="quick-result-arrow" aria-hidden="true">↵</span></button>`).join("")}${!actions.length && !matches.length ? '<p class="empty">Aucun dossier ou action trouvé. Essaie une autre recherche.</p>' : ""}`;
  quickResults.querySelectorAll("[data-quick-project]").forEach(button => button.addEventListener("click", () => {
    quickSwitch.close();
    activeId = button.dataset.quickProject;
    section = "steps";
    closeMobileIndex();
    if (route() !== "assistant" && route() !== "dossier") location.hash = "dossier";
    else render(true);
    announce(`Dossier ${project().reference} ouvert.`);
  }));
  quickResults.querySelectorAll("[data-quick-action]").forEach(button => button.addEventListener("click", () => {
    quickSwitch.close();
    const action = button.dataset.quickAction;
    if (action === "new-project") {
      openProjectEditor();
    } else if (action === "meetings" || action === "planning" || action === "annual") {
      location.hash = action;
    } else if (action === "journal") {
      section = "journal";
      if (route() === "dossier") render(true);
      else location.hash = "dossier";
    } else {
      investigationView = action === "compare" ? "compare" : "evidence";
      assistantPanel = action === "compare" ? "evidence" : assistantPanel;
      if (route() === "assistant") render(true);
      else location.hash = "assistant";
    }
    announce("Action de navigation uniquement. Aucun accès opérationnel accordé.");
  }));
}

function openQuickSwitch() {
  if (!document.querySelector("#record-editor").hidden) return;
  if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
  if (desktop && (!profileLoaded || document.querySelector(".app-layout").inert)) return;
  quickQuery.value = "";
  renderQuickResults();
  quickSwitch.showModal();
  quickQuery.focus();
}

quickQuery.addEventListener("input", renderQuickResults);
quickSwitch.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    quickSwitch.close();
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    if (event.key === "Enter" && event.target === quickQuery) {
      event.preventDefault();
      quickResults.querySelector("button")?.click();
    }
    return;
  }
  event.preventDefault();
  const buttons = [...quickResults.querySelectorAll("button")];
  if (!buttons.length) return;
  const index = buttons.indexOf(document.activeElement);
  const nextIndex = index < 0 ? (event.key === "ArrowDown" ? 0 : buttons.length - 1) : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[nextIndex].focus();
});
document.querySelector("#open-search").addEventListener("click", openQuickSwitch);
document.querySelector("#new-project").addEventListener("click", () => openProjectEditor());
document.addEventListener("input", event => {
  const form = event.target.closest("#add-step-form, [data-edit-step], #new-meeting-form, .local-record-form, .merge-decisions");
  if (form) form.dataset.unsaved = "true";
  if (form?.classList.contains("merge-decisions")) syncMergeControls();
});
document.addEventListener("reset", event => {
  delete event.target.dataset.unsaved;
  const alert = document.querySelector("#tracking-error");
  if (alert) alert.hidden = true;
}, true);
document.addEventListener("click", event => {
  if (event.target.closest(".skip")) return;
  if (!event.target.closest("a[href^='#'], [data-project], [data-open-project], [data-section], [data-investigation-view], [data-move-step], [data-source-meeting], [data-remove-classification], #undo-classification, #new-project, [data-new-project], #edit-project, #add-outcome, [data-remove-outcome], #undo-outcome")) return;
  if (!pendingLocalForms().length) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  warnUnsubmittedForm();
}, true);
document.addEventListener("submit", event => {
  if (!pendingLocalForms().some(form => form !== event.target)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  warnUnsubmittedForm();
}, true);
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  main.focus({ preventScroll: true });
  main.scrollIntoView({ block: "start", behavior: "instant" });
});
document.querySelector("#focus-mode").addEventListener("click", event => {
  const focused = document.body.classList.toggle("focus-mode");
  event.currentTarget.setAttribute("aria-pressed", String(focused));
  event.currentTarget.setAttribute("aria-label", focused ? "Quitter le mode concentration" : "Activer le mode concentration");
  announce(focused ? "Mode concentration activé. Les informations secondaires sont masquées." : "Mode concentration désactivé.");
});
document.querySelector("#mobile-dossiers").addEventListener("click", event => {
  const expanded = document.querySelector(".dossier-index").classList.toggle("mobile-open");
  event.currentTarget.setAttribute("aria-expanded", String(expanded));
});
search.addEventListener("input", renderIndex);
window.addEventListener("hashchange", () => {
  if (pendingLocalForms().length) {
    history.replaceState(null, "", `#${visibleKey.split(":")[0]}`);
    warnUnsubmittedForm();
    return;
  }
  if (!document.querySelector("#record-editor").hidden) return;
  render(true);
});
window.addEventListener("resize", () => resizeAssistantPanel(assistantPanelWidth));
window.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (!quickSwitch.open) openQuickSwitch();
  }
});
function refreshCalendarDay() {
  if (backupOperation || localDay() === displayedDay || pendingLocalForms().length ||
      !document.querySelector("#record-editor").hidden || (desktop && !profileLoaded)) return;
  render();
}
window.addEventListener("focus", refreshCalendarDay);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshCalendarDay(); });
function scheduleCalendarRefresh() {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  setTimeout(() => { refreshCalendarDay(); scheduleCalendarRefresh(); }, midnight.getTime() - now.getTime() + 100);
}
scheduleCalendarRefresh();
if (desktop) {
  document.title = "XLPro Integration — Évaluation locale";
  document.querySelector("#desktop-storage").hidden = false;
  syncDesktopCopy();
  setWorkInert(true);
  document.querySelector("#dashboard-import-toggle").addEventListener("click", event => {
    if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
    const panel = document.querySelector("#dashboard-import-panel");
    panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.querySelector("#inspect-dashboard").addEventListener("click", () => { void runDashboardInspection(); });
  document.querySelector("#prepare-dashboard-merge").addEventListener("click", () => { void runDashboardMerge("prepare"); });
  document.querySelector("#backup-toggle").addEventListener("click", event => {
    const panel = document.querySelector("#backup-panel");
    panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.querySelector("#export-backup").addEventListener("click", () => { void runBackup(false); });
  document.querySelector("#import-backup").addEventListener("click", () => { void runBackup(true); });
  document.querySelector("#retry-save").addEventListener("click", async () => {
    closingRequested = false;
    document.querySelector("#close-without-saving").hidden = true;
    saveBlocked = false;
    if (!profileLoaded) await loadProfile();
    else await flushSave();
  });
  document.querySelector("#restore-save").addEventListener("click", async () => {
    if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
    if (!document.querySelector("#record-editor").hidden) {
      document.querySelector("#editor-error").textContent = "Valide ou annule ce formulaire avant de restaurer un point précédent.";
      document.querySelector("#editor-error").hidden = false;
      return;
    }
    setWorkInert(true);
    clearTimeout(saveTimer);
    if (savePromise) await savePromise;
    let result;
    try { result = await desktop.restore(); }
    catch { showStorageError("STORAGE_ERROR"); setWorkInert(!profileLoaded); return; }
    if (!result.ok) {
      if (result.code !== "CANCELLED") showStorageError(result.code);
      setWorkInert(!profileLoaded);
      return;
    }
    applyRestoredProfile(result);
    setWorkInert(false);
    announce("Point précédent restauré dans le profil local.");
  });
  document.querySelector("#close-without-saving").addEventListener("click", () => desktop.confirmClose());
  window.addEventListener("xlpro-before-close", async () => {
    if (backupOperation) { announce("Termine la sauvegarde externe avant de fermer."); return; }
    if (pendingLocalForms().length) { warnUnsubmittedForm(); return; }
    if (editorDirty) {
      const error = document.querySelector("#editor-error");
      error.textContent = "Le formulaire n’est pas enregistré. Valide le dossier ou annule le formulaire avant de fermer.";
      error.hidden = false;
      error.scrollIntoView({ block: "nearest", behavior: "instant" });
      return;
    }
    closingRequested = true;
    scheduleSave();
    if (await flushSave()) desktop.confirmClose();
    else {
      showStorageError(lastStorageError);
      document.querySelector("#close-without-saving").hidden = false;
    }
  });
  void loadProfile();
} else {
  if (!examplesEnabled) applySnapshot(XLProEvaluationState.initialSnapshot({ examples: false }));
  render();
}
