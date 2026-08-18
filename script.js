const CONFIG = window.BRIGADE_CONFIG || {};

const CATEGORIES = [
  "laboratoire-principal",
  "développement-de-toxines",
  "analyses",
  "études-des-démons",
  "dossier-de-mission",
  "recherche-sur-les-lames",
  "équipements"
];
const PRIORITIES = ["Faible", "Normale", "Élevée", "Critique"];
const CONFIDENTIALITIES = ["Interne", "Restreint", "Sensible", "Très sensible"];
const STATUSES = ["En attente", "En étude", "Validé", "À réviser", "Classé"];
const ARCHIVE_SECTIONS = [
  ["objective", "Objectif de l'étude", false],
  ["context", "Contexte & origine", false],
  ["hypothesis", "Hypothèse / problématique", false],
  ["protocol", "Protocole / méthode", true],
  ["observations", "Observations", true],
  ["results", "Résultats", true],
  ["conclusion", "Conclusion scientifique", true],
  ["risks", "Risques & anomalies", false],
  ["recommendations", "Recommandations & suites", false]
];

let session = { role: null, name: "", password: "" };
let archives = [];
let selectedArchiveId = null;
let selectedLoginRole = "member";
let editingArchiveId = null;
let autoRefreshTimer = null;

const $ = s => document.querySelector(s);
const els = {
  loginView: $("#loginView"), appView: $("#appView"), loginForm: $("#loginForm"),
  displayName: $("#displayName"), password: $("#password"), loginError: $("#loginError"),
  roleBadge: $("#roleBadge"), currentUserName: $("#currentUserName"),
  archiveList: $("#archiveList"), archiveCount: $("#archiveCount"), searchInput: $("#searchInput"),
  categoryFilter: $("#categoryFilter"), statusFilter: $("#statusFilter"),
  archiveView: $("#archiveView"), emptyState: $("#emptyState"), sectionsGrid: $("#sectionsGrid"),
  responsableControls: $("#responsableControls"), reviewForm: $("#reviewForm"),
  memberReviewNotice: $("#memberReviewNotice"), reviewsList: $("#reviewsList"), averageScore: $("#averageScore"),
  archiveDialog: $("#archiveDialog"), archiveForm: $("#archiveForm"), archiveFormError: $("#archiveFormError"),
  dialogTitle: $("#dialogTitle"), archiveIdField: $("#archiveIdField"), archiveSectionFields: $("#archiveSectionFields"),
  titleField: $("#titleField"), categoryField: $("#categoryField"), priorityField: $("#priorityField"),
  confidentialityField: $("#confidentialityField"), statusField: $("#statusField"), statusFieldWrap: $("#statusFieldWrap"),
  initialStatusNotice: $("#initialStatusNotice"), sharedModeBanner: $("#sharedModeBanner"),
  subjectField: $("#subjectField"), locationField: $("#locationField"), toast: $("#toast")
};

init();

function init(){
  fillSelect(els.categoryFilter, CATEGORIES, true);
  fillSelect(els.statusFilter, STATUSES, true);
  fillSelect(els.categoryField, CATEGORIES);
  fillSelect(els.priorityField, PRIORITIES);
  fillSelect(els.confidentialityField, CONFIDENTIALITIES);
  fillSelect(els.statusField, STATUSES);
  buildArchiveSectionFields();
  buildParticles();
  const shared = isSharedMode();
  $("#connectionLabel").textContent = shared ? "Registre partagé • synchronisation active" : "Mode local • non partagé";
  if(els.sharedModeBanner){
    els.sharedModeBanner.classList.toggle("hidden", shared);
    if(!shared){
      els.sharedModeBanner.innerHTML = `<strong>Mode local — rapports non partagés.</strong> Les rapports créés ici restent dans ce navigateur. Pour qu'un autre utilisateur les voie, renseignez <code>apiUrl</code> dans <code>config.js</code> avec l'URL Supabase fournie dans le dossier <code>supabase/</code>.`;
    }
  }
  bindEvents();
}

function bindEvents(){
  document.querySelectorAll(".role-tab").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll(".role-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedLoginRole = btn.dataset.role;
    els.password.value = "";
    els.loginError.textContent = "";
    $("#permissionNote").innerHTML = selectedLoginRole === "responsable"
      ? "<strong>Responsable :</strong> création, modification et suppression de toutes les archives, changement de statut, notation et commentaires."
      : "<strong>Membre :</strong> création d'archives et consultation de l'ensemble des dossiers. Aucune notation ni gestion des archives d'autrui.";
  }));

  $("#togglePassword").addEventListener("click", () => {
    els.password.type = els.password.type === "password" ? "text" : "password";
  });

  els.loginForm.addEventListener("submit", handleLogin);
  $("#logoutBtn").addEventListener("click", () => location.reload());
  $("#newArchiveBtn").addEventListener("click", () => openArchiveDialog());
  $("#closeDialogBtn").addEventListener("click", closeArchiveDialog);
  $("#cancelArchiveBtn").addEventListener("click", closeArchiveDialog);
  els.archiveForm.addEventListener("submit", handleArchiveSubmit);
  $("#editArchiveBtn").addEventListener("click", () => {
    const archive = getSelectedArchive();
    if (archive && session.role === "responsable") openArchiveDialog(archive);
  });
  $("#deleteArchiveBtn").addEventListener("click", handleDeleteArchive);
  els.reviewForm.addEventListener("submit", handleReviewSubmit);
  $("#refreshBtn").addEventListener("click", refreshArchives);
  els.searchInput.addEventListener("input", renderArchiveList);
  els.categoryFilter.addEventListener("change", renderArchiveList);
  els.statusFilter.addEventListener("change", renderArchiveList);
}

async function handleLogin(event){
  event.preventDefault();
  const name = els.displayName.value.trim();
  const password = els.password.value;
  if(!name || !password) return;
  els.loginError.textContent = "";
  try{
    const ok = await api("login", { role: selectedLoginRole, password, actorName: name });
    if(!ok?.ok) throw new Error("Accès refusé.");
    session = { role: selectedLoginRole, name, password };
    els.currentUserName.textContent = name;
    els.roleBadge.textContent = session.role === "responsable" ? "Responsable" : "Membre";
    els.loginView.classList.add("hidden");
    els.appView.classList.remove("hidden");
    els.responsableControls.classList.toggle("hidden", session.role !== "responsable");
    els.reviewForm.classList.toggle("hidden", session.role !== "responsable");
    els.memberReviewNotice.classList.toggle("hidden", session.role === "responsable");
    await refreshArchives();
    startAutoRefresh();
    if(!isSharedMode()) showToast("Mode local : les autres utilisateurs ne verront pas ces rapports.", true);
  }catch(err){
    els.loginError.textContent = err.message || "Connexion impossible.";
  }
}

async function refreshArchives({silent=false}={}){
  if(!session.role) return;
  try{
    const response = await api("list", authPayload());
    archives = response.archives || [];
    archives.sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
    if(!archives.some(a => a.id === selectedArchiveId)) selectedArchiveId = archives[0]?.id || null;
    renderAll();
    if(!silent) showToast("Registre actualisé.");
  }catch(err){ if(!silent) showToast(err.message || "Impossible d'actualiser.", true); }
}

function startAutoRefresh(){
  if(autoRefreshTimer) clearInterval(autoRefreshTimer);
  autoRefreshTimer = setInterval(() => refreshArchives({silent:true}), Number(CONFIG.refreshIntervalMs) || 2500);
}

document.addEventListener("visibilitychange", () => {
  if(document.visibilityState === "visible" && session.role) refreshArchives({silent:true});
});
window.addEventListener("focus", () => { if(session.role) refreshArchives({silent:true}); });
window.addEventListener("storage", event => {
  if(!isSharedMode() && event.key === CONFIG.localStorageKey && session.role) refreshArchives({silent:true});
});

function renderAll(){
  renderArchiveList();
  renderSelectedArchive();
}

function getFilteredArchives(){
  const q = normalize(els.searchInput.value);
  const category = els.categoryFilter.value;
  const status = els.statusFilter.value;
  return archives.filter(a => {
    const haystack = normalize([a.code,a.title,a.author_name,roleLabel(a.author_role),a.subject,a.location,a.category].join(" "));
    return (!q || haystack.includes(q)) && (!category || a.category === category) && (!status || a.status === status);
  });
}

function renderArchiveList(){
  const list = getFilteredArchives();
  els.archiveCount.textContent = archives.length;
  els.archiveList.innerHTML = "";
  if(!list.length){
    els.archiveList.innerHTML = '<div class="no-results">Aucun dossier ne correspond aux filtres.</div>';
    return;
  }
  list.forEach(archive => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "archive-item" + (archive.id === selectedArchiveId ? " active" : "");
    btn.innerHTML = `
      <div class="archive-item-top"><span class="archive-item-code">${escapeHtml(archive.code)}</span><span class="archive-item-status">${escapeHtml(archive.status)}</span></div>
      <strong>${escapeHtml(archive.title)}</strong>
      <div class="archive-author-line">
        <span class="author-name">${escapeHtml(archive.author_name)}</span>
        <span class="author-role-tag ${archive.author_role === "responsable" ? "responsable" : "member"}">${escapeHtml(roleLabel(archive.author_role))}</span>
      </div>
      <small>${formatDate(archive.created_at)}</small>`;
    btn.addEventListener("click", () => { selectedArchiveId = archive.id; renderAll(); if(innerWidth < 981) scrollTo({top:0,behavior:"smooth"}); });
    els.archiveList.appendChild(btn);
  });
}

function renderSelectedArchive(){
  const archive = getSelectedArchive();
  els.archiveView.classList.toggle("hidden", !archive);
  els.emptyState.classList.toggle("hidden", !!archive);
  if(!archive) return;

  $("#archiveCode").textContent = archive.code;
  $("#archiveConfidentiality").textContent = archive.confidentiality;
  $("#archiveTitle").textContent = archive.title;
  $("#archiveSubject").textContent = archive.subject;
  $("#archiveMeta").innerHTML = `
    <span class="archive-author-meta">Auteur : <strong>${escapeHtml(archive.author_name)}</strong> <em class="author-role-tag ${archive.author_role === "responsable" ? "responsable" : "member"}">${escapeHtml(roleLabel(archive.author_role))}</em></span>
    <span>Créé le ${formatDateTime(archive.created_at)}</span>
    <span>Mis à jour le ${formatDateTime(archive.updated_at || archive.created_at)}</span>`;
  const statusPill = $("#archiveStatus");
  statusPill.textContent = archive.status;
  statusPill.className = "status-pill" + (["En attente","À réviser","En étude"].includes(archive.status) ? " warning" : archive.status === "Classé" ? " sensitive" : "");

  $("#intelCategory").textContent = archive.category || "—";
  $("#intelPriority").textContent = archive.priority || "—";
  $("#intelLocation").textContent = archive.location || "Non renseigné";

  renderSections(archive);
  renderReviews(archive);
}

function renderSections(archive){
  els.sectionsGrid.innerHTML = "";
  ARCHIVE_SECTIONS.forEach(([key,label,wide], index) => {
    const card = document.createElement("article");
    card.className = "section-card glass" + (wide ? " wide" : "");
    const text = archive.sections?.[key]?.trim() || "Aucune information enregistrée dans cette section.";
    card.innerHTML = `
      <div class="section-card-head"><span class="section-index">${String(index+1).padStart(2,"0")}</span><h3>${escapeHtml(label)}</h3></div>
      <p class="${archive.sections?.[key]?.trim() ? "" : "empty"}">${escapeHtml(text)}</p>`;
    els.sectionsGrid.appendChild(card);
  });
}

function renderReviews(archive){
  const reviews = [...(archive.reviews || [])].sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
  els.reviewsList.innerHTML = "";
  const avg = average(reviews.map(r => Number(r.score)));
  els.averageScore.textContent = Number.isFinite(avg) ? `${avg.toFixed(1)}/10` : "—/10";
  $("#intelScore").textContent = Number.isFinite(avg) ? `${avg.toFixed(1)}/10` : "Non évalué";

  if(!reviews.length){
    els.reviewsList.innerHTML = '<div class="no-results">Aucune évaluation de responsable pour cette archive.</div>';
    return;
  }
  reviews.forEach(review => {
    const card = document.createElement("article");
    card.className = "review-card";
    card.innerHTML = `
      <header>
        <div class="review-author"><strong>${escapeHtml(review.responsible_name)}</strong><span>${formatDateTime(review.created_at)}</span></div>
        <span class="review-score">${Number(review.score).toFixed(1)}/10</span>
      </header>
      <span class="review-verdict">${escapeHtml(review.verdict)}</span>
      <p>${escapeHtml(review.comment)}</p>`;
    if(session.role === "responsable"){
      const actions = document.createElement("div");
      actions.className = "review-actions";
      const del = document.createElement("button");
      del.type = "button"; del.className = "danger-btn"; del.textContent = "Supprimer l'évaluation";
      del.addEventListener("click", async () => {
        if(!confirm("Supprimer cette évaluation ?")) return;
        try{ await api("delete_review", {...authPayload(), reviewId: review.id}); await refreshArchives(); }
        catch(err){ showToast(err.message, true); }
      });
      actions.appendChild(del); card.appendChild(actions);
    }
    els.reviewsList.appendChild(card);
  });
}

function openArchiveDialog(archive=null){
  editingArchiveId = archive?.id || null;
  els.archiveForm.reset();
  els.archiveFormError.textContent = "";
  els.dialogTitle.textContent = archive ? "Modifier l'archive" : "Nouveau rapport d'archive";
  els.archiveIdField.value = archive?.id || "";
  const canEditStatus = session.role === "responsable" && !!archive;
  els.statusFieldWrap.classList.toggle("hidden", !canEditStatus);
  els.statusField.disabled = !canEditStatus;
  if(els.initialStatusNotice) els.initialStatusNotice.classList.toggle("hidden", !!archive);

  if(archive){
    els.titleField.value = archive.title || "";
    els.categoryField.value = archive.category || CATEGORIES[0];
    els.priorityField.value = archive.priority || "Normale";
    els.confidentialityField.value = archive.confidentiality || "Interne";
    els.statusField.value = archive.status || "En attente";
    els.subjectField.value = archive.subject || "";
    els.locationField.value = archive.location || "";
    ARCHIVE_SECTIONS.forEach(([key]) => { const field = document.querySelector(`[data-section-field="${key}"]`); if(field) field.value = archive.sections?.[key] || ""; });
  }else{
    els.priorityField.value = "Normale";
    els.confidentialityField.value = "Interne";
    els.statusField.value = "En attente";
  }
  els.archiveDialog.showModal();
}
function closeArchiveDialog(){ els.archiveDialog.close(); editingArchiveId = null; }

async function handleArchiveSubmit(event){
  event.preventDefault();
  const archiveData = collectArchiveForm();
  els.archiveFormError.textContent = "";
  try{
    if(editingArchiveId){
      if(session.role !== "responsable") throw new Error("Seuls les responsables peuvent modifier une archive enregistrée.");
      await api("update", {...authPayload(), archiveId: editingArchiveId, archive: archiveData});
      showToast("Archive modifiée.");
    }else{
      const response = await api("create", {...authPayload(), archive: archiveData});
      selectedArchiveId = response.archive?.id || selectedArchiveId;
      showToast("Rapport d'archive enregistré.");
    }
    closeArchiveDialog();
    await refreshArchives({silent:true});
  }catch(err){ els.archiveFormError.textContent = err.message || "Enregistrement impossible."; }
}

async function handleDeleteArchive(){
  const archive = getSelectedArchive();
  if(!archive || session.role !== "responsable") return;
  if(!confirm(`Supprimer définitivement « ${archive.title} » ?`)) return;
  try{
    await api("delete", {...authPayload(), archiveId: archive.id});
    selectedArchiveId = null;
    await refreshArchives({silent:true});
    showToast("Archive supprimée.");
  }catch(err){ showToast(err.message, true); }
}

async function handleReviewSubmit(event){
  event.preventDefault();
  const archive = getSelectedArchive();
  if(!archive || session.role !== "responsable") return;
  const score = Number($("#reviewScore").value);
  const verdict = $("#reviewVerdict").value;
  const comment = $("#reviewComment").value.trim();
  if(!Number.isFinite(score) || score < 0 || score > 10 || !comment) return;
  try{
    await api("add_review", {...authPayload(), archiveId: archive.id, score, verdict, comment});
    els.reviewForm.reset();
    await refreshArchives({silent:true});
    showToast("Évaluation enregistrée.");
  }catch(err){ showToast(err.message, true); }
}

function collectArchiveForm(){
  const sections = {};
  ARCHIVE_SECTIONS.forEach(([key]) => { sections[key] = document.querySelector(`[data-section-field="${key}"]`).value.trim(); });
  return {
    title: els.titleField.value.trim(),
    category: els.categoryField.value,
    priority: els.priorityField.value,
    confidentiality: els.confidentialityField.value,
    status: editingArchiveId && session.role === "responsable" ? els.statusField.value : "En attente",
    subject: els.subjectField.value.trim(),
    location: els.locationField.value.trim(),
    sections
  };
}

function buildArchiveSectionFields(){
  els.archiveSectionFields.innerHTML = "";
  ARCHIVE_SECTIONS.forEach(([key,label,wide]) => {
    const wrap = document.createElement("div");
    wrap.className = "archive-section-field" + (wide ? " wide" : "");
    wrap.innerHTML = `<label for="section_${key}">${escapeHtml(label)}</label><textarea id="section_${key}" data-section-field="${key}" rows="5" maxlength="5000" placeholder="Renseignez cette section..."></textarea>`;
    els.archiveSectionFields.appendChild(wrap);
  });
}

function getSelectedArchive(){ return archives.find(a => a.id === selectedArchiveId) || null; }
function authPayload(){ return { role: session.role, password: session.password, actorName: session.name }; }

function isSharedMode(){ return typeof CONFIG.apiUrl === "string" && /^https?:\/\//i.test(CONFIG.apiUrl.trim()); }

async function api(action, payload={}){
  if(isSharedMode()){
    const response = await fetch(CONFIG.apiUrl.trim(), {
      method:"POST",
      cache:"no-store",
      headers:{"Content-Type":"application/json", "Cache-Control":"no-cache"},
      body:JSON.stringify({ action, ...payload, requestId: crypto.randomUUID() })
    });
    let json = {};
    try{ json = await response.json(); }catch{}
    if(!response.ok) throw new Error(json.error || `Erreur serveur (${response.status})`);
    return json;
  }
  return localApi(action, payload);
}

function localApi(action, payload){
  const passwords = CONFIG.localModePasswords || {};
  const valid = payload.role === "responsable"
    ? payload.password === passwords.responsable
    : payload.role === "member" && payload.password === passwords.member;
  if(!valid) throw new Error("Mot de passe incorrect.");
  if(action === "login") return Promise.resolve({ok:true});

  const store = loadLocalStore();
  if(action === "list") return Promise.resolve({archives:attachLocalReviews(store)});

  if(action === "create"){
    const now = new Date().toISOString();
    const archive = {
      id: crypto.randomUUID(), code: generateCode(store.archives), author_name: payload.actorName, author_role: payload.role,
      ...sanitizeArchive(payload.archive), status:"En attente", created_at: now, updated_at: now
    };
    store.archives.push(archive); saveLocalStore(store); return Promise.resolve({archive});
  }
  if(payload.role !== "responsable") throw new Error("Action réservée aux responsables.");

  if(action === "update"){
    const idx = store.archives.findIndex(a => a.id === payload.archiveId);
    if(idx < 0) throw new Error("Archive introuvable.");
    store.archives[idx] = {...store.archives[idx], ...sanitizeArchive(payload.archive), updated_at:new Date().toISOString()};
    saveLocalStore(store); return Promise.resolve({archive:store.archives[idx]});
  }
  if(action === "delete"){
    store.archives = store.archives.filter(a => a.id !== payload.archiveId);
    store.reviews = store.reviews.filter(r => r.archive_id !== payload.archiveId);
    saveLocalStore(store); return Promise.resolve({ok:true});
  }
  if(action === "add_review"){
    store.reviews.push({
      id:crypto.randomUUID(), archive_id:payload.archiveId, responsible_name:payload.actorName,
      score:Number(payload.score), verdict:String(payload.verdict||""), comment:String(payload.comment||""), created_at:new Date().toISOString()
    });
    saveLocalStore(store); return Promise.resolve({ok:true});
  }
  if(action === "delete_review"){
    store.reviews = store.reviews.filter(r => r.id !== payload.reviewId); saveLocalStore(store); return Promise.resolve({ok:true});
  }
  throw new Error("Action inconnue.");
}

function loadLocalStore(){
  try{
    const parsed = JSON.parse(localStorage.getItem(CONFIG.localStorageKey));
    if(parsed?.archives && parsed?.reviews){
      let changed = false;
      parsed.archives = parsed.archives.map(a => {
        const next = {...a};
        if(!CATEGORIES.includes(next.category)){ next.category = CATEGORIES[0]; changed = true; }
        if(next.status === "Soumis" || !STATUSES.includes(next.status)){ next.status = "En attente"; changed = true; }
        if(!["member","responsable"].includes(next.author_role)){ next.author_role = "member"; changed = true; }
        return next;
      });
      if(changed) saveLocalStore(parsed);
      return parsed;
    }
  }catch{}
  const now = new Date().toISOString();
  const initial = {
    archives:[{
      id:crypto.randomUUID(), code:"SCI-DEMO-001", title:"Dossier témoin — Archive de démonstration", author_name:"Brigade Scientifique", author_role:"responsable",
      category:"laboratoire-principal", priority:"Normale", confidentiality:"Interne", status:"En attente",
      subject:"Structure modèle destinée à présenter le registre scientifique", location:"Laboratoire central",
      sections:{
        objective:"Présenter la structure d'un dossier scientifique et vérifier le bon fonctionnement du registre.",
        context:"Cette archive est générée uniquement en mode démonstration local.",
        hypothesis:"Un registre unique améliore la traçabilité des recherches et la transmission entre membres.",
        protocol:"1. Créer un dossier.\n2. Renseigner les sections.\n3. Le soumettre.\n4. Le faire évaluer par un responsable.",
        observations:"Les membres disposent d'un accès en lecture à l'ensemble des archives et peuvent en créer de nouvelles.",
        results:"Les responsables disposent des outils de modification, suppression, notation et commentaire.",
        conclusion:"Le modèle peut être connecté à Supabase pour partager les archives entre tous les utilisateurs.",
        risks:"En mode local, les données restent uniquement sur le navigateur utilisé.",
        recommendations:"Configurer Supabase avant la mise en ligne publique."
      }, created_at:now, updated_at:now
    }], reviews:[]
  };
  saveLocalStore(initial); return initial;
}
function saveLocalStore(store){ localStorage.setItem(CONFIG.localStorageKey, JSON.stringify(store)); }
function attachLocalReviews(store){ return store.archives.map(a => ({...a,reviews:store.reviews.filter(r => r.archive_id === a.id)})); }
function generateCode(existing){
  const y = new Date().getFullYear();
  const serial = String(existing.filter(a => String(a.code||"").includes(`SCI-${y}`)).length + 1).padStart(4,"0");
  return `SCI-${y}-${serial}`;
}
function roleLabel(role){ return role === "responsable" ? "Responsable" : "Membre"; }

function sanitizeArchive(a={}){
  const sections = {}; ARCHIVE_SECTIONS.forEach(([key]) => sections[key] = String(a.sections?.[key] || "").slice(0,5000));
  return {
    title:String(a.title||"").slice(0,120), category:CATEGORIES.includes(a.category)?a.category:CATEGORIES[0],
    priority:PRIORITIES.includes(a.priority)?a.priority:"Normale",
    confidentiality:CONFIDENTIALITIES.includes(a.confidentiality)?a.confidentiality:"Interne",
    status:STATUSES.includes(a.status)?a.status:"En attente", subject:String(a.subject||"").slice(0,180),
    location:String(a.location||"").slice(0,140), sections
  };
}

function fillSelect(select, values, keepFirst=false){
  const first = keepFirst ? select.querySelector("option")?.outerHTML || "" : "";
  select.innerHTML = first + values.map(v => `<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join("");
}
function normalize(v=""){ return String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(); }
function average(values){ return values.length ? values.reduce((a,b)=>a+Number(b),0)/values.length : NaN; }
function formatDate(v){ return new Date(v).toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"}); }
function formatDateTime(v){ return new Date(v).toLocaleString("fr-FR",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}); }
function escapeHtml(str=""){ return String(str).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c])); }
function escapeAttr(str=""){ return escapeHtml(str); }
function showToast(message,isError=false){
  els.toast.textContent = message; els.toast.className = "toast show" + (isError ? " error" : "");
  clearTimeout(showToast.t); showToast.t = setTimeout(()=>els.toast.className="toast",2600);
}
function buildParticles(){
  const wrap = document.querySelector(".particles");
  for(let i=0;i<22;i++){
    const p=document.createElement("span"); p.style.left=Math.random()*100+"vw"; p.style.animationDuration=(10+Math.random()*16)+"s";
    p.style.animationDelay=(-Math.random()*20)+"s"; p.style.opacity=(.08+Math.random()*.25).toFixed(2); wrap.appendChild(p);
  }
}
