(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DzudNso = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BASE = "https://data.1212.mn/api/v1/en/NSO/Regional%20development/Livestock/";
  const TABLES = {
    livestock: "DT_NSO_1001_109V1.px",
    households: "DT_NSO_1001_120V2.px",
  };
  // NSO's region codes are shared by both selected tables. Values 0-7 are totals.
  const REGION_TO_ISO = {
    "165": "MN-073", "164": "MN-069", "162": "MN-055",
    "283": "MN-071", "282": "MN-065", "281": "MN-057", "285": "MN-046", "284": "MN-043",
    "363": "MN-067", "361": "MN-035", "367": "MN-041",
    "445": "MN-037", "443": "MN-049", "441": "MN-047",
    "521": "MN-061", "522": "MN-051", "523": "MN-039",
    "642": "MN-064", "644": "MN-063", "648": "MN-059", "646": "MN-053", "711": "MN-1",
  };
  const REGION_CODES = Object.keys(REGION_TO_ISO);
  const URLS = Object.fromEntries(Object.entries(TABLES).map(([key, table]) => [key, BASE + table]));

  function queryFor(metadata, kind) {
    if (!metadata || !Array.isArray(metadata.variables)) throw new Error("NSO table metadata is unavailable.");
    const year = metadata.variables.find((variable) => variable.text === "Year");
    const region = metadata.variables.find((variable) => variable.text === "Region");
    const livestock = metadata.variables.find((variable) => variable.text === "Type of livestock");
    if (!year || !region || (kind === "livestock" && !livestock)) throw new Error("NSO table dimensions changed.");
    const years = year.valueTexts.map((label, index) => ({ label: String(label).trim(), code: year.values[index] }))
      .filter((item) => /^\d{4}$/.test(item.label));
    years.sort((a, b) => Number(b.label) - Number(a.label));
    const latest = years[0];
    if (!latest) throw new Error("NSO table has no annual data.");
    const covered = REGION_CODES.filter((code) => region.values.includes(code));
    if (covered.length !== REGION_CODES.length) throw new Error("NSO province codes changed.");
    const selection = (code, values) => ({ code, selection: { filter: "item", values } });
    const query = [];
    if (kind === "livestock") {
      const totalIndex = livestock.valueTexts.findIndex((label) => String(label).trim().toLowerCase() === "total");
      if (totalIndex < 0) throw new Error("NSO livestock total is unavailable.");
      query.push(selection(livestock.code, [livestock.values[totalIndex]]));
    }
    query.push(selection(region.code, covered), selection(year.code, [latest.code]));
    return { year: latest.label, query: { query, response: { format: "json-stat2" } } };
  }

  function parseSeries(result, expectedYear, kind) {
    if (!result || !Array.isArray(result.id) || !Array.isArray(result.value)) throw new Error("NSO response is not JSON-stat2.");
    const dimensions = result.id;
    const regionIndex = dimensions.findIndex((code) => result.dimension?.[code]?.label === "Region");
    const yearIndex = dimensions.findIndex((code) => result.dimension?.[code]?.label === "Year");
    if (regionIndex < 0 || yearIndex < 0 || result.size[yearIndex] !== 1) throw new Error("NSO response dimensions changed.");
    const yearCode = Object.keys(result.dimension[dimensions[yearIndex]].category.index)[0];
    const year = String(result.dimension[dimensions[yearIndex]].category.label[yearCode]).trim();
    if (year !== expectedYear) throw new Error("NSO returned a different year.");
    const unit = Object.values(result.dimension.ContentsCode?.category.unit || {})[0]?.base || "";
    if (!/thou(?:sand)?[ .-]*(?:heads?|persons?|households?)/i.test(unit)) throw new Error("NSO unit needs review.");
    const regionDimension = result.dimension[dimensions[regionIndex]].category;
    const entries = {};
    for (const [code, index] of Object.entries(regionDimension.index)) {
      const iso = REGION_TO_ISO[code];
      if (!iso) continue;
      let offset = 0;
      for (let dimension = 0; dimension < dimensions.length; dimension++) {
        const coordinate = dimension === regionIndex ? index : 0;
        offset = offset * result.size[dimension] + coordinate;
      }
      const raw = result.value[offset];
      if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) entries[iso] = raw;
    }
    return {
      year,
      sourceUrl: URLS[kind],
      sourceUnit: unit,
      unit: kind === "households" ? "thousand households" : "thousand heads",
      unitReferenceUrl: kind === "households"
        ? "https://data.1212.mn/pxweb/mn/NSO/NSO__Regional%20development__Livestock/DT_NSO_1001_120V2.px/"
        : URLS[kind],
      values: entries,
    };
  }

  async function load(fetcher = fetch) {
    const series = {};
    let lastRequest = 0;
    async function request(url, options) {
      const elapsed = Date.now() - lastRequest;
      if (lastRequest && elapsed < 1200) await new Promise((resolve) => setTimeout(resolve, 1200 - elapsed));
      lastRequest = Date.now();
      const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(18000) });
      if (!response.ok) throw new Error(`NSO returned HTTP ${response.status}.`);
      return response.json();
    }
    for (const kind of ["livestock", "households"]) {
      const metadata = await request(URLS[kind]);
      const selection = queryFor(metadata, kind);
      const result = await request(URLS[kind], {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(selection.query),
      });
      series[kind] = parseSeries(result, selection.year, kind);
    }
    return { provider: "National Statistics Office of Mongolia", retrievedAt: new Date().toISOString(), series };
  }

  function formatLivestock(thousandHeads) {
    return Number.isFinite(thousandHeads) ? `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(thousandHeads * 1000))} heads` : "Not available";
  }

  function formatHouseholds(thousandHouseholds) {
    return Number.isFinite(thousandHouseholds) ? `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(thousandHouseholds)}K` : "Not available";
  }

  return { REGION_TO_ISO, URLS, queryFor, parseSeries, load, formatLivestock, formatHouseholds };
});
