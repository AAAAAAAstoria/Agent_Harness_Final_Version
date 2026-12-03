(function (root, factory) {
  const data = factory();
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.DzudPoverty = data;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Figure 1.22(a), printed page 25 (PDF viewer page 27). These are
  // provincial population headcount rates, not household or dzud impact rates.
  const values = Object.freeze({
    "MN-071": 22.8, "MN-046": 30.9, "MN-043": 39.7,
    "MN-065": 42.4, "MN-057": 29.2, "MN-041": 26.0,
    "MN-073": 32.7, "MN-069": 35.7, "MN-055": 36.2,
    "MN-067": 38.7, "MN-035": 23.7, "MN-049": 34.0,
    "MN-037": 26.7, "MN-1": 25.4, "MN-047": 19.3,
    "MN-064": 39.8, "MN-059": 30.7, "MN-053": 16.4,
    "MN-063": 19.8, "MN-039": 36.6, "MN-051": 24.3,
    "MN-061": 37.1,
  });
  const source = Object.freeze({
    title: "Mongolia 2020 Poverty Report: A Decade of Progress and Stagnation in Poverty Reduction",
    publisher: "National Statistics Office of Mongolia and World Bank",
    year: 2020,
    indicator: "Poverty headcount rate at the national poverty line",
    unit: "Percent of provincial population",
    locator: "Figure 1.22(a); printed page 25; PDF page 27",
    url: "https://www.worldbank.org/en/country/mongolia/publication/mongolia-2020-poverty-report-a-decade-of-progress-and-stagnation-in-poverty-reduction",
    figureUrl: "https://downloads.1212.mn/jVxOHxKpts-i_J93C4vLZtGWv1rCpsL2c_EmDg_U.pdf#page=27",
    note: "Historical poverty estimates; not current disaster impacts.",
    interpretation: "Survey-based estimates. Many differences between aimags are not statistically significant. Not a basis for individual household eligibility.",
  });

  function format(iso) {
    const value = values[iso];
    return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)}%` : "Not available";
  }
  return Object.freeze({ values, source, format });
});
