(function (root, factory) {
  const data = factory();
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.DzudRisk = data;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const groups = [
    { risk: "Very high", provinces: [["MN-071", "Bayan-Olgii"]] },
    { risk: "High", provinces: [["MN-046", "Uvs"], ["MN-043", "Khovd"], ["MN-041", "Khovsgol"], ["MN-063", "Dornogovi"]] },
    { risk: "Medium", provinces: [["MN-065", "Govi-Altai"], ["MN-057", "Zavkhan"], ["MN-073", "Arkhangai"], ["MN-069", "Bayankhongor"], ["MN-055", "Ovorkhangai"], ["MN-064", "Govisumber"], ["MN-037", "Darkhan-Uul"], ["MN-059", "Dundgovi"], ["MN-053", "Omnogovi"], ["MN-049", "Selenge"], ["MN-047", "Tov"], ["MN-061", "Dornod"], ["MN-051", "Sukhbaatar"]] },
    { risk: "Low", provinces: [["MN-067", "Bulgan"], ["MN-035", "Orkhon"], ["MN-039", "Khentii"]] },
  ];
  const assessment = {
    metadata: {
      title: "Winter 2025-2026 Dzud Risk Assessment", season: "2025-2026",
      publication_date: "2025-11-20", publisher: "National Emergency Management Agency of Mongolia",
      source_url: "https://nema.gov.mn/post/169900", source_language: "mn", display_language: "en",
      translation: "English rendering of the Mongolian source categories.",
      note: "Seasonal assessment; independent of the 2023-2024 imagery timeline. No national overall rating, risk-area percentages, affected-person counts or livestock-loss figures are supplied.",
    },
    assessed_aimags: 21, assessed_soums: 330,
    soum_counts: { "Very high": 5, High: 59, Medium: 192, Low: 74 },
    provinces: groups.flatMap((group) => group.provinces.map(([iso, name]) => ({ iso, name, display_name: name, risk: group.risk }))),
    assessment_factors: "Weather, temperature and precipitation; pasture capacity, herder households, livestock and seasonal movement; health and social services, response readiness, livestock marketing, and hay and feed reserves.",
  };
  return { groups, assessment };
});
