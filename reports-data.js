(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DzudReports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const APPNAME = "WV-MongoliaAgentHarness-ri6eg";
  const regions = [
    ["MN-046", "Uvs", ["Uvs"]], ["MN-043", "Khovd", ["Khovd", "Hovd"]],
    ["MN-057", "Zavkhan", ["Zavkhan", "Dzavkhan"]], ["MN-067", "Bulgan", ["Bulgan"]],
    ["MN-063", "Dornogovi", ["Dornogovi", "Dornogobi"]], ["MN-1", "Ulaanbaatar", ["Ulaanbaatar", "Ulan Bator"]],
    ["MN-064", "Govisumber", ["Govisumber", "Govi-Sumber"]], ["MN-051", "Sukhbaatar", ["Sukhbaatar", "Suhbaatar"]],
    ["MN-065", "Govi-Altai", ["Govi-Altai", "Gobi-Altai"]], ["MN-035", "Orkhon", ["Orkhon", "Orhon"]],
    ["MN-073", "Arkhangai", ["Arkhangai", "Arhangai"]], ["MN-069", "Bayankhongor", ["Bayankhongor", "Bayanhongor"]],
    ["MN-059", "Dundgovi", ["Dundgovi", "Dundgobi"]], ["MN-053", "Omnogovi", ["Omnogovi", "Umnugovi", "South Gobi"]],
    ["MN-055", "Ovorkhangai", ["Ovorkhangai", "Uvurkhangai", "Uvorkhangai"]], ["MN-047", "Tov", ["Tov", "Tuv"]],
    ["MN-061", "Dornod", ["Dornod"]], ["MN-049", "Selenge", ["Selenge"]],
    ["MN-041", "Khovsgol", ["Khovsgol", "Khuvsgul", "Hovsgol", "Hovsgel"]], ["MN-071", "Bayan-Olgii", ["Bayan-Olgii", "Bayan-Ulgii"]],
    ["MN-037", "Darkhan-Uul", ["Darkhan-Uul", "Darhan-Uul"]], ["MN-039", "Khentii", ["Khentii", "Hentii", "Khentiy"]],
  ];
  const categories = [
    ["livestock", "Livestock", /\b(?:livestock|herds?|cattle|sheep|goats?|fodder)\b/i],
    ["children", "Children", /\b(?:children|child|infants?|adolescents?|girls|boys)\b/i],
    ["older", "Older people", /\b(?:older (?:people|persons|adults)|elderly|elders|(?:[6-9]\d|10\d)[ -]year[ -]old)\b/i],
    ["poverty", "Poverty / low income", /\b(?:poverty|poorest|poor (?:people|families|households)|low[ -]income|below the poverty line)\b/i],
  ];

  function buildUrl() {
    const url = new URL("https://api.reliefweb.int/v2/reports");
    const params = {
      appname: APPNAME, preset: "latest", profile: "list", limit: "30",
      "query[value]": "dzud", "filter[operator]": "AND",
      "filter[conditions][0][field]": "primary_country.iso3", "filter[conditions][0][value]": "mng",
      "filter[conditions][1][field]": "language.code", "filter[conditions][1][value]": "en",
    };
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
    ["title", "body"].forEach((field) => url.searchParams.append("query[fields][]", field));
    ["body", "date.original", "origin", "file.url"].forEach((field) => url.searchParams.append("fields[include][]", field));
    ["date.original:desc", "id:desc"].forEach((sort) => url.searchParams.append("sort[]", sort));
    return url.href;
  }

  function safeUrl(value) {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  }

  function plainText(value) {
    return String(value || "")
      .replace(/!\[[^\]]*\]\([^\n]*?\)/g, "")
      .replace(/\[([^\]]+)\]\([^\n]*?\)/g, "$1")
      .replace(/<[^>]*>/g, "")
      .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/\\([\[\]*_])/g, "$1")
      .replace(/[*_`]/g, "")
      .replace(/^[#> \t\u2022-]+/gm, "")
      .trim();
  }

  function shorten(text, limit) {
    if (text.length <= limit) return text;
    const clipped = text.slice(0, limit);
    return clipped.slice(0, clipped.lastIndexOf(" ") > limit / 2 ? clipped.lastIndexOf(" ") : limit) + "...";
  }

  function fold(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function extractPassage(paragraph, pattern) {
    if (paragraph.length <= 900) return { text: paragraph, clipped: false };
    const sentences = Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(paragraph), (part) => part.segment.trim());
    const index = sentences.findIndex((sentence) => pattern.test(sentence));
    let text = sentences[index] || paragraph;
    if (index > 0 && sentences[index - 1].length + text.length < 895) text = sentences[index - 1] + " " + text;
    if (index >= 0 && index + 1 < sentences.length && text.length + sentences[index + 1].length < 895) text += " " + sentences[index + 1];
    if (text.length > 900) {
      const hit = text.search(pattern);
      let start = Math.max(0, hit - 180);
      if (start > 0) start = text.indexOf(" ", start) + 1;
      text = (start ? "... " : "") + shorten(text.slice(start), 880);
    }
    return { text, clipped: true };
  }

  function normalizeReport(item) {
    const fields = item.fields || {};
    const title = plainText(fields.title);
    const body = plainText(fields.body);
    // Use complete source paragraphs when possible; long passages are visibly clipped.
    const paragraphs = body.split(/\n\s*\n/).map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
    const evidence = categories.flatMap(([key, label, pattern]) => {
      const matches = paragraphs.filter((paragraph) => pattern.test(paragraph) && paragraph.length > 35);
      const impact = /\b(?:died|dead|death|perish|loss|lost|affected|million|thousand|percent|per cent|poverty|income|need|\d[\d,]* children)\b/i;
      const paragraph = matches.find((text) => impact.test(text)) || matches[0];
      return paragraph ? [{ key, label, ...extractPassage(paragraph, pattern) }] : [];
    });
    const textForPlaces = fold(title + "\n" + body);
    const places = regions.filter(([, , aliases]) => aliases.some((alias) => {
      const escaped = fold(alias).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(textForPlaces);
    })).map(([iso, name]) => ({ iso, name }));
    return {
      id: String(item.id), title, shortTitle: shorten(title, 106),
      publishedAt: fields.date?.original || fields.date?.created || null,
      dateBasis: fields.date?.original ? "Source publication date" : "ReliefWeb posting date",
      postedAt: fields.date?.created || null,
      url: safeUrl(fields.url) || `https://reliefweb.int/node/${encodeURIComponent(item.id)}`,
      originalUrl: safeUrl(fields.origin),
      attachmentUrl: safeUrl(fields.file?.[0]?.url),
      sources: (fields.source || []).map((source) => source.shortname || source.name).filter(Boolean),
      places, evidence, hasBody: Boolean(body),
    };
  }

  function normalizeResponse(raw, fetchedAt = new Date().toISOString()) {
    if (!raw || !Array.isArray(raw.data) || raw.error) throw new Error("Invalid ReliefWeb response.");
    const reports = raw.data.filter((item) => {
      const fields = item.fields || {};
      return fields.language?.some((lang) => lang.code === "en" || lang.name === "English") !== false
        && /\bdzud\b/i.test(plainText(fields.title) + " " + plainText(fields.body));
    }).map(normalizeReport).sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    return { schemaVersion: "1.0", provider: "ReliefWeb / OCHA", appname: APPNAME, queryUrl: buildUrl(), fetchedAt, totalCount: raw.totalCount ?? reports.length, reports };
  }

  return { APPNAME, buildUrl, safeUrl, plainText, normalizeReport, normalizeResponse };
});
