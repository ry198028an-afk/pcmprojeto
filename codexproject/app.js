const draftStorageKey = "pcm-flow-mobile-draft-v1";
const historyStorageKey = "pcm-flow-mobile-history-v1";
const totalSteps = 4;

const form = document.querySelector("#osForm");
const panels = Array.from(document.querySelectorAll("[data-step-panel]"));
const tabs = Array.from(document.querySelectorAll("[data-step-target]"));
const issueChips = Array.from(document.querySelectorAll(".chip"));
const priorityButtons = Array.from(document.querySelectorAll(".priority-pill"));
const toast = document.querySelector("#toast");
const submitButton = document.querySelector("#submitBtn");
const nextButton = document.querySelector("#nextBtn");
const prevButton = document.querySelector("#prevBtn");
const saveDraftButton = document.querySelector("#saveDraftBtn");
const voiceButton = document.querySelector("#voiceBtn");
const summaryFields = Array.from(document.querySelectorAll("[data-summary-field]"));

let currentStep = 0;
let toastTimer = null;
let recognition = null;

function generateRsCode() {
  const now = new Date();
  const seed = Number(`${now.getHours()}${now.getMinutes()}${now.getSeconds()}`);
  return String(274000 + (seed % 999));
}

function formatDateTimeLocal(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function formatDateTimeDisplay(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function readFormData() {
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());
  data.dataHoraDisplay = formatDateTimeDisplay(data.dataHora);
  data.composicaoAtivo = [data.conjunto, data.subConjunto].filter(Boolean).join(" / ") || "-";
  data.localizacao = [data.setor, data.area].filter(Boolean).join(" / ") || "-";
  data.centroResumo = [data.centroCusto, data.subcentroCusto].filter(Boolean).join(" / ") || "-";
  data.classificacaoResumo = [data.tipoAtividade, data.modalidade].filter(Boolean).join(" / ") || "-";
  data.photoCount = document.querySelector("#photoInput").files.length;
  data.audioCount = document.querySelector("#audioInput").files.length;
  return data;
}

function serializeDraft() {
  const data = readFormData();
  data.activeStep = currentStep;
  localStorage.setItem(draftStorageKey, JSON.stringify(data));
}

function syncSelectedIssueChips(rawValue) {
  const activeLabels = rawValue
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);

  issueChips.forEach((chip) => {
    chip.classList.toggle("active", activeLabels.includes(chip.dataset.chipLabel));
  });

  document.querySelector("#atalhosFalha").value = activeLabels.join(" | ");
}

function syncSelectedPriority(value) {
  priorityButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.priority === value);
  });
  document.querySelector("#prioridadeTexto").value = value;
}

function restoreDraft() {
  const raw = localStorage.getItem(draftStorageKey);
  if (!raw) return false;

  try {
    const saved = JSON.parse(raw);
    Object.entries(saved).forEach(([name, value]) => {
      const field = form.elements.namedItem(name);
      if (!field || typeof value !== "string") return;
      field.value = value;
    });

    syncSelectedIssueChips(saved.atalhosFalha || "");
    syncSelectedPriority(saved.prioridadeTexto || "");

    const savedStep = Number(saved.activeStep);
    if (!Number.isNaN(savedStep)) {
      currentStep = Math.min(Math.max(savedStep, 0), totalSteps - 1);
    }

    showToast("Rascunho recuperado do aparelho.");
    return true;
  } catch (error) {
    console.error("Nao foi possivel restaurar o rascunho", error);
    return false;
  }
}

function updateReadiness() {
  const data = readFormData();
  const checkpoints = [
    data.solicitante,
    data.dataHora,
    data.servicoSolicitado,
    data.equipamento,
    data.setor,
    data.area,
    data.prioridadeTexto,
    data.tipoAtividade,
  ];
  const completed = checkpoints.filter(Boolean).length;
  const percentage = Math.round((completed / checkpoints.length) * 100);

  document.querySelector("#readinessScore").textContent = `${percentage}%`;
  document.querySelector("#draftState").textContent =
    percentage === 100
      ? "Tudo preenchido para envio ao PCM"
      : `Rascunho local ativo com ${percentage}% da OS pronta`;
}

function updateSummary() {
  const data = readFormData();
  const summaryTitle = document.querySelector("#summaryTitle");
  const summaryBody = document.querySelector("#summaryBody");
  const location = data.localizacao !== "-" ? data.localizacao : "local ainda nao definido";
  const priority = data.prioridadeTexto || "prioridade pendente";
  const equipment = data.equipamento || "equipamento nao informado";
  const type = data.tipoAtividade || "tipo nao selecionado";
  const quickLabels = data.atalhosFalha ? `Tags: ${data.atalhosFalha}. ` : "";

  summaryTitle.textContent = data.servicoSolicitado
    ? `${equipment} pronto para abertura`
    : "OS pronta para revisao final";

  summaryBody.textContent = data.servicoSolicitado
    ? `${quickLabels}Solicitacao em ${location}, classificada como ${type}, com prioridade ${priority}. ${data.servicoSolicitado}`
    : "Complete os campos principais para gerar um resumo automatico com local, impacto e prioridade.";

  summaryFields.forEach((node) => {
    const key = node.dataset.summaryField;
    const value = key === "dataHora" ? data.dataHoraDisplay : data[key];
    node.textContent = value && String(value).trim() ? String(value).trim() : "-";
  });

  document.querySelector("#osStatusLabel").textContent = data.statusOS || "Rascunho";
  document.querySelector("#rsCode").textContent = data.rs;
}

function renderHistory() {
  const list = document.querySelector("#recentList");
  const badge = document.querySelector("#historyCount");
  const history = JSON.parse(localStorage.getItem(historyStorageKey) || "[]");

  badge.textContent = `${history.length} registradas`;

  if (!history.length) {
    list.innerHTML = '<p class="history-empty">Nenhuma OS aberta ainda neste aparelho.</p>';
    return;
  }

  list.innerHTML = history
    .slice(0, 4)
    .map(
      (item) => `
        <article class="history-item">
          <strong>${item.rs} · ${item.equipamento || "Equipamento nao informado"}</strong>
          <p class="history-meta">${item.prioridadeTexto || "Sem prioridade"} · ${item.tipoAtividade || "Sem tipo"} · ${item.localizacao || "-"}</p>
          <p class="history-meta">${item.servicoSolicitado || "Sem descricao"}</p>
        </article>
      `
    )
    .join("");
}

function updateUploadCounters() {
  const photoCount = document.querySelector("#photoInput").files.length;
  const audioCount = document.querySelector("#audioInput").files.length;

  document.querySelector("#photoCount").textContent =
    photoCount > 0 ? `${photoCount} arquivo(s) selecionado(s)` : "Nenhuma foto selecionada";
  document.querySelector("#audioCount").textContent =
    audioCount > 0 ? `${audioCount} arquivo(s) selecionado(s)` : "Nenhum audio selecionado";
}

function setCurrentStep(step) {
  currentStep = Math.min(Math.max(step, 0), totalSteps - 1);
  panels.forEach((panel, index) => panel.classList.toggle("active", index === currentStep));
  tabs.forEach((tab, index) => tab.classList.toggle("active", index === currentStep));
  prevButton.disabled = currentStep === 0;
  nextButton.disabled = currentStep === totalSteps - 1;
  submitButton.disabled = currentStep !== totalSteps - 1;
  serializeDraft();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
}

function validateForm() {
  const requiredNames = ["solicitante", "dataHora", "servicoSolicitado", "equipamento", "setor", "area"];
  const missing = [];

  requiredNames.forEach((name) => {
    const field = form.elements.namedItem(name);
    const value = typeof field?.value === "string" ? field.value.trim() : "";
    const wrapper = field?.closest(".field");
    const invalid = !value;

    if (wrapper) wrapper.classList.toggle("invalid", invalid);
    if (invalid) missing.push({ name, field });
  });

  if (!document.querySelector("#prioridadeTexto").value) {
    missing.push({ name: "prioridadeTexto", field: document.querySelector("#priorityGroup") });
  }

  return missing;
}

function stepForField(fieldName) {
  const mapping = {
    solicitante: 0,
    dataHora: 0,
    servicoSolicitado: 0,
    equipamento: 1,
    setor: 1,
    area: 1,
    prioridadeTexto: 2,
  };

  return mapping[fieldName] ?? 0;
}

function resetForNextOrder() {
  form.reset();
  const freshRs = generateRsCode();
  const freshNow = new Date();

  document.querySelector("#rs").value = freshRs;
  document.querySelector("#statusOS").value = "Rascunho";
  document.querySelector("#dataHora").value = formatDateTimeLocal(freshNow);
  document.querySelector("#dtGeracao").value = formatDateTimeDisplay(freshNow);

  syncSelectedIssueChips("");
  syncSelectedPriority("");
  updateUploadCounters();
  setCurrentStep(0);
  updateReadiness();
  updateSummary();
  serializeDraft();
}

function submitOrder(event) {
  event.preventDefault();
  const missing = validateForm();

  if (missing.length) {
    const targetStep = stepForField(missing[0].name);
    setCurrentStep(targetStep);
    missing[0].field?.focus?.();
    showToast("Preencha os campos obrigatorios antes de abrir a OS.");
    return;
  }

  document.querySelector("#statusOS").value = "Aberta";
  const order = readFormData();
  const history = JSON.parse(localStorage.getItem(historyStorageKey) || "[]");
  history.unshift(order);
  localStorage.setItem(historyStorageKey, JSON.stringify(history.slice(0, 8)));
  localStorage.removeItem(draftStorageKey);
  renderHistory();
  updateSummary();
  updateReadiness();
  showToast(`OS ${order.rs} aberta e enviada para o fluxo do PCM.`);
  resetForNextOrder();
}

function handleIssueChipClick(event) {
  const button = event.currentTarget;
  const label = button.dataset.chipLabel;
  const template = button.dataset.chipTemplate;
  const serviceField = document.querySelector("#servicoSolicitado");
  const currentLabels = document
    .querySelector("#atalhosFalha")
    .value.split("|")
    .map((item) => item.trim())
    .filter(Boolean);

  if (button.classList.contains("active")) {
    const nextLabels = currentLabels.filter((item) => item !== label);
    syncSelectedIssueChips(nextLabels.join(" | "));
  } else {
    const nextLabels = [...new Set([...currentLabels, label])];
    syncSelectedIssueChips(nextLabels.join(" | "));
    if (!serviceField.value.includes(template)) {
      const spacer = serviceField.value.trim() ? " " : "";
      serviceField.value = `${serviceField.value.trim()}${spacer}${template}`.trim();
    }
  }

  updateReadiness();
  updateSummary();
  serializeDraft();
}

function handlePriorityClick(event) {
  syncSelectedPriority(event.currentTarget.dataset.priority);
  updateReadiness();
  updateSummary();
  serializeDraft();
}

function attachEventListeners() {
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => setCurrentStep(Number(tab.dataset.stepTarget)));
  });

  nextButton.addEventListener("click", () => setCurrentStep(currentStep + 1));
  prevButton.addEventListener("click", () => setCurrentStep(currentStep - 1));

  form.addEventListener("input", () => {
    updateReadiness();
    updateSummary();
    serializeDraft();
  });

  form.addEventListener("change", () => {
    updateUploadCounters();
    updateReadiness();
    updateSummary();
    serializeDraft();
  });

  form.addEventListener("submit", submitOrder);

  saveDraftButton.addEventListener("click", () => {
    serializeDraft();
    showToast("Rascunho salvo com sucesso neste aparelho.");
  });

  issueChips.forEach((chip) => chip.addEventListener("click", handleIssueChipClick));
  priorityButtons.forEach((button) => button.addEventListener("click", handlePriorityClick));

  document.querySelector("#photoInput").addEventListener("change", updateUploadCounters);
  document.querySelector("#audioInput").addEventListener("change", updateUploadCounters);

  if ("SpeechRecognition" in window || "webkitSpeechRecognition" in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.lang = "pt-BR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.addEventListener("result", (event) => {
      const transcript = event.results[0][0].transcript;
      const field = document.querySelector("#servicoSolicitado");
      field.value = `${field.value} ${transcript}`.trim();
      updateReadiness();
      updateSummary();
      serializeDraft();
      voiceButton.textContent = "Ditar relato";
      showToast("Relato por voz adicionado.");
    });

    recognition.addEventListener("end", () => {
      voiceButton.textContent = "Ditar relato";
    });

    voiceButton.addEventListener("click", () => {
      try {
        recognition.start();
        voiceButton.textContent = "Ouvindo...";
      } catch (error) {
        console.error("Falha ao iniciar voz", error);
      }
    });
  } else {
    voiceButton.addEventListener("click", () =>
      showToast("Ditado por voz depende do navegador do aparelho.")
    );
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.error("Falha ao registrar service worker", error);
  });
}

function init() {
  const now = new Date();
  const rsValue = generateRsCode();

  document.querySelector("#rs").value = rsValue;
  document.querySelector("#dataHora").value = formatDateTimeLocal(now);
  document.querySelector("#dtGeracao").value = formatDateTimeDisplay(now);

  const hasDraft = restoreDraft();
  if (!hasDraft) {
    serializeDraft();
  }

  attachEventListeners();
  setCurrentStep(currentStep);
  updateUploadCounters();
  updateReadiness();
  updateSummary();
  renderHistory();
  registerServiceWorker();
}

init();
