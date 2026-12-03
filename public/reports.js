(() => {
  "use strict";
  const ui = Object.fromEntries([
    "reports-toggle", "reports-drawer", "close-reports", "refresh-reports", "reports-list",
    "reports-count", "reports-status", "reports-scope", "reports-scroll", "more-reports",
  ].map((id) => [id, document.getElementById(id)]));
  let dataset = null;
  let province = null;
  let selectedId = null;
  let visible = 6;
  let busy = false;

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function link(label, url) {
    const element = node("a", "", label);
    element.href = window.DzudReports.safeUrl(url) || "https://reliefweb.int/";
    element.target = "_blank";
    element.rel = "noopener noreferrer";
    return element;
  }

  function date(value) {
    return value && Number.isFinite(Date.parse(value))
      ? new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
      : "Date not provided";
  }

  function setOpen(open, restoreFocus = false) {
    ui["reports-drawer"].hidden = !open;
    ui["reports-toggle"].hidden = open;
    ui["reports-toggle"].setAttribute("aria-expanded", String(open));
    if (open) ui["close-reports"].focus({ preventScroll: true });
    else if (restoreFocus) ui["reports-toggle"].focus({ preventScroll: true });
  }

  function mentions(report) { return Boolean(province && report.places.some((place) => place.iso === province.provinceISO)); }

  function render() {
    const reports = dataset?.reports || [];
    const ordered = province ? [...reports.filter(mentions), ...reports.filter((report) => !mentions(report))] : reports;
    const matches = reports.filter(mentions).length;
    ui["reports-count"].textContent = dataset ? String(reports.length) : "...";
    ui["reports-scope"].textContent = province
      ? `${matches} of ${reports.length} loaded reports mention ${province.province}; matches appear first. Other Mongolia reports remain below. Place mentions do not establish province-level impacts. Satellite dates do not filter reports.`
      : "Latest available English publications mentioning dzud in Mongolia, newest publication first. Reports may describe past events. Figures retain each source's date and scope; totals must not be added together.";
    const fragment = document.createDocumentFragment();
    ordered.slice(0, visible).forEach((report) => {
      const article = node("article", "source-report");
      article.dataset.reportId = report.id;
      article.dataset.selected = String(report.id === selectedId);
      if (mentions(report)) article.append(node("p", "report-match", `Mentions ${province.province}`));
      const meta = node("div", "report-meta");
      const time = node("time", "", date(report.publishedAt));
      if (report.publishedAt) time.dateTime = report.publishedAt;
      time.title = report.dateBasis;
      meta.append(time, node("span", "", report.sources.join(" / ")));
      article.append(meta, node("h4", "", report.shortTitle));
      article.append(node("p", "report-places", report.places.length
        ? `Mongolia | Places mentioned: ${report.places.map((place) => place.name).join(", ")}`
        : "Mongolia | No province specified in searchable text"));
      const details = node("details");
      details.append(node("summary", "", report.evidence.length ? `Source excerpts (${report.evidence.map((item) => item.label).join(", ")})` : "Report details"));
      details.append(node("p", "report-full-title", `Original title: ${report.title}`));
      if (report.evidence.length) {
        const evidence = node("dl", "report-evidence");
        report.evidence.forEach((item) => evidence.append(node("dt", "", `${item.label} / source excerpt${item.clipped ? " (shortened)" : ""}`), node("dd", "", item.text)));
        details.append(evidence);
      } else {
        details.append(node("p", "report-body-note", report.hasBody
          ? "No matching livestock or vulnerable-group passage was found in the available text."
          : "No searchable body text is supplied. Open the original report or attachment for details."));
      }
      const actions = node("div", "report-actions");
      actions.append(link("Read report", report.url));
      if (report.attachmentUrl) actions.append(link("Original attachment", report.attachmentUrl));
      if (report.originalUrl) actions.append(link("Publisher", report.originalUrl));
      const use = node("button", "primary-button", report.id === selectedId ? "Use report again" : "Use in Action Desk");
      use.type = "button";
      use.addEventListener("click", () => {
        selectedId = report.id;
        document.dispatchEvent(new CustomEvent("dzud-report-select", { detail: { ...report, fetchedAt: dataset.fetchedAt, stale: Boolean(dataset.stale) } }));
        render();
        document.querySelector("#user-input").focus({ preventScroll: true });
        if (window.matchMedia("(max-width: 850px)").matches) document.querySelector(".chat-panel").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      actions.append(use);
      article.append(details, actions);
      fragment.append(article);
    });
    if (!reports.length) fragment.append(node("p", "reports-empty", dataset ? "No matching reports were returned. Refresh to check again." : "Reports are unavailable. Refresh to retry; the map and Action Desk remain available."));
    ui["reports-list"].replaceChildren(fragment);
    ui["more-reports"].hidden = ordered.length <= visible;
  }

  async function requestJson(url, timeout) {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeout), cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  async function loadReports() {
    if (busy) return;
    busy = true;
    ui["refresh-reports"].disabled = true;
    ui["reports-status"].textContent = "Checking ReliefWeb for source reports...";
    ui["reports-status"].dataset.state = "loading";
    let route = "Backend";
    try {
      let result;
      try {
        result = await requestJson("./api/reports", 22000);
        if (!Array.isArray(result.reports)) throw new Error("Invalid report response.");
      } catch {
        // Static hosting has no server functions; ReliefWeb explicitly supports browser CORS.
        route = "Direct API";
        result = window.DzudReports.normalizeResponse(await requestJson(window.DzudReports.buildUrl(), 20000));
      }
      dataset = result;
      visible = 6;
      const newest = result.reports[0]?.publishedAt;
      ui["reports-status"].textContent = `${route} | ${result.reports.length} of ${result.totalCount} matching reports | Retrieved ${date(result.fetchedAt)}${newest ? ` | Latest publication ${date(newest)}` : ""}${result.stale ? " | Live refresh failed; cached response" : ""}`;
      ui["reports-status"].dataset.state = result.stale ? "error" : "ready";
    } catch {
      if (dataset) {
        dataset = { ...dataset, stale: true };
        ui["reports-status"].textContent = `Refresh failed. Retaining reports retrieved ${date(dataset.fetchedAt)}. Retry when connected.`;
      } else {
        try {
          dataset = await requestJson("./assets/reliefweb-snapshot.json", 5000);
          dataset.stale = true;
          ui["reports-status"].textContent = `Live API unavailable | Saved source snapshot from ${date(dataset.fetchedAt)} | Refresh to retry.`;
        } catch { ui["reports-status"].textContent = "ReliefWeb unavailable. Refresh to retry."; }
      }
      ui["reports-status"].dataset.state = "error";
    } finally {
      busy = false;
      ui["refresh-reports"].disabled = false;
      if (dataset?.stale) document.dispatchEvent(new CustomEvent("dzud-report-feed-stale"));
      render();
    }
  }

  ui["reports-toggle"].addEventListener("click", () => setOpen(true));
  ui["close-reports"].addEventListener("click", () => setOpen(false, true));
  ui["reports-drawer"].addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); setOpen(false, true); }
  });
  ui["refresh-reports"].addEventListener("click", loadReports);
  ui["more-reports"].addEventListener("click", () => { visible += 6; render(); });
  document.addEventListener("dzud-map-context", (event) => {
    const next = event.detail;
    const changed = next?.provinceISO !== province?.provinceISO;
    province = next;
    if (changed) { visible = 6; ui["reports-scroll"].scrollTop = 0; render(); }
  });
  document.addEventListener("dzud-report-clear", () => { selectedId = null; render(); });
  window.lucide?.createIcons();
  loadReports();
})();
