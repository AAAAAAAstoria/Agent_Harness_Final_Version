const state = {
  history: [],
  busy: false,
  documentCount: 15,
  disasterData: null,
  selectedReport: null,
};

const elements = {
  messages: document.querySelector("#messages"),
  form: document.querySelector("#chat-form"),
  input: document.querySelector("#user-input"),
  sendButton: document.querySelector(".send-button"),
};

// Remove credentials saved by older browser-only versions.
sessionStorage.removeItem("dzud_api_key");
sessionStorage.removeItem("dzud_model");

async function loadData() {
  state.disasterData = window.DzudRisk.assessment;
  renderStatus();
}

function renderStatus() {
  document.querySelector("#document-count").textContent = state.documentCount;
  document.querySelector("#province-list").innerHTML = window.DzudRisk.groups.map((group) => {
    if (group.risk === "Very high") return `
      <h3>${group.risk} risk</h3>
      ${group.provinces.map(([iso, name]) => `<div class="province-item" data-province-iso="${iso}"><strong>${name}</strong><span>${group.risk}</span></div>`).join("")}
    `;
    return `
      <details class="risk-group">
        <summary><h3>${group.risk} risk</h3></summary>
        <div class="risk-province-grid">
          ${group.provinces.map(([iso, name]) => `<div class="province-item" data-province-iso="${iso}"><strong>${name}</strong></div>`).join("")}
        </div>
      </details>
    `;
  }).join("");
}

function addMessage(role, content, isHtml = false) {
  const article = document.createElement("article");
  article.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;
  article.innerHTML = `
    <div class="avatar ${role === "user" ? "user-avatar" : "assistant-avatar"}">${role === "user" ? "You" : "AI"}</div>
    <div class="message-body">
      <div class="message-meta"><strong>${role === "user" ? "Field question" : "Response Desk"}</strong><span>Now</span></div>
      ${isHtml ? content : `<p>${escapeHtml(content)}</p>`}
    </div>`;
  elements.messages.appendChild(article);
  elements.messages.scrollTop = elements.messages.scrollHeight;
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]));
}

async function askModel(question, report = null) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(115000),
    body: JSON.stringify({ question, history: state.history, reportId: report?.id ? String(report.id) : null }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Chat request failed (HTTP ${response.status}).`);
  if (typeof result.answer !== "string" || !Array.isArray(result.sources)) throw new Error("Invalid chat response. Please retry.");
  state.history.push({ role: "user", content: question }, { role: "assistant", content: result.answer });
  // Bound follow-up context without sending prior tool results or browser system prompts.
  while (state.history.length > 8 || state.history.reduce((size, m) => size + m.content.length, 0) > 20000) state.history.splice(0, 2);
  const sources = result.sources.map((source) => {
    const url = /^https?:\/\//i.test(source.url) ? source.url : "";
    const label = `${source.id}: ${source.title}`;
    const pages = source.pages?.length ? ` / PDF pages ${source.pages.join(", ")}` : "";
    return `<li>${url ? `<a class="report-evidence-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>` : escapeHtml(label)} / ${escapeHtml(source.section || "")}${escapeHtml(pages)}${source.publication_date ? ` / ${escapeHtml(source.publication_date)}` : ""}${source.review_status ? `<br />${escapeHtml(source.review_status)}` : ""}${source.stale ? " / Saved report evidence" : ""}</li>`;
  }).join("");
  return markdownToHtml(result.answer, result.sources) + (sources ? `<section class="response-section citation"><h3>Retrieved evidence</h3><ul>${sources}</ul></section>` : "");
}

function markdownToHtml(markdown, sources = []) {
  function inline(value) {
    const cited = value.replace(/\[(S\d+)\](?!\()/g, (marker, id) => {
      const source = sources.find((item) => item.id === id);
      return source && /^https?:\/\//i.test(source.url) ? `[${id}](${source.url})` : marker;
    });
    return escapeHtml(cited).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a class="report-evidence-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }
  const sections = [];
  let lines = [];
  let heading = "Response";
  function flush() {
    if (!lines.length) return;
    sections.push(`<section class="response-section"><h3>${inline(heading)}</h3>${lines.join("")}</section>`);
    lines = [];
  }
  for (const line of String(markdown).split("\n")) {
    if (/^###? /.test(line)) { flush(); heading = line.replace(/^###? /, ""); }
    else if (/^[-*] /.test(line)) lines.push(`<ul><li>${inline(line.slice(2))}</li></ul>`);
    else if (line.trim()) lines.push(`<p>${inline(line)}</p>`);
  }
  flush();
  return `<div class="response-block">${sections.join("")}</div>`;
}

async function handleQuestion(question, options = {}) {
  await dataReady;
  const cleanQuestion = question.trim();
  if (!cleanQuestion || state.busy) return;
  if (cleanQuestion.length > 4000) {
    addMessage("assistant", "Please keep your question within 4000 characters.");
    return;
  }
  state.busy = true;
  elements.sendButton.disabled = true;
  elements.form.setAttribute("aria-busy", "true");
  const report = options.report === undefined ? state.selectedReport : options.report;
  elements.input.value = "";
  addMessage("user", cleanQuestion);
  const loadingId = `loading-${Date.now()}`;
  const loading = document.createElement("article");
  loading.className = "message assistant-message";
  loading.id = loadingId;
  loading.innerHTML = '<div class="avatar assistant-avatar">AI</div><div class="message-body"><div class="message-meta"><strong>Response Desk</strong><span>Working</span></div><p>Checking the disaster snapshot and SOP library...</p></div>';
  elements.messages.appendChild(loading);
  elements.messages.scrollTop = elements.messages.scrollHeight;
  try {
    const html = await askModel(cleanQuestion, report);
    loading.remove();
    addMessage("assistant", html, true);
  } catch (error) {
    loading.remove();
    addMessage("assistant", `Unable to generate an LLM answer: ${error.name === "TimeoutError" ? "The request timed out. Please retry." : error.message}`);
  } finally {
    state.busy = false;
    elements.sendButton.disabled = false;
    elements.form.removeAttribute("aria-busy");
  }
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  handleQuestion(elements.input.value);
});

elements.input.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    elements.form.requestSubmit();
  }
  if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
    elements.form.requestSubmit();
  }
});

elements.input.addEventListener("input", () => {
  elements.input.style.height = "auto";
  elements.input.style.height = `${Math.min(elements.input.scrollHeight, 120)}px`;
});

document.querySelectorAll(".prompt-chip").forEach((button) => {
  button.addEventListener("click", () => handleQuestion(button.dataset.prompt));
});

document.addEventListener("dzud-report-select", (event) => {
  state.selectedReport = event.detail;
  const report = state.selectedReport;
  document.querySelector("#report-context").hidden = false;
  document.querySelector("#report-context-title").textContent = `${report.shortTitle} / Published ${report.publishedAt?.slice(0, 10) || "date not provided"}`;
  document.querySelector("#report-context-link").href = report.url;
  handleQuestion(`Using the evidence in "${report.title}", what should we verify and prioritize under the SOP? Keep historical impacts separate from the current situation.`, { report });
});

document.querySelector("#clear-report").addEventListener("click", () => {
  state.selectedReport = null;
  document.querySelector("#report-context").hidden = true;
  document.dispatchEvent(new CustomEvent("dzud-report-clear"));
});

document.addEventListener("dzud-report-feed-stale", () => {
  if (state.selectedReport) state.selectedReport = { ...state.selectedReport, stale: true };
});

const dataReady = loadData();
window.dzudDesk = { ready: dataReady, getSnapshot: () => state.disasterData };
