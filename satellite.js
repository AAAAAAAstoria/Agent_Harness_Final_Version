(() => {
  "use strict";

  const firstDay = Date.UTC(2023, 11, 1);
  const dayLength = 86400000;
  const endpoint = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
  const controls = {
    map: document.querySelector("#snow-map"),
    date: document.querySelector("#imagery-date"),
    dateLabel: document.querySelector("#imagery-date-label"),
    snow: document.querySelector("#show-snow"),
    satellite: document.querySelector("#show-satellite"),
    risk: document.querySelector("#show-risk"),
    province: document.querySelector("#province-select"),
    observation: document.querySelector("#province-observation"),
    status: document.querySelector("#map-status"),
    retry: document.querySelector("#retry-map"),
    worldview: document.querySelector("#worldview-link"),
  };
  const englishNames = {
    "MN-041": "Khovsgol", "MN-051": "Sukhbaatar", "MN-053": "Omnogovi",
    "MN-055": "Ovorkhangai", "MN-047": "Tov", "MN-071": "Bayan-Olgii",
  };
  let map, boundaries, snowLayer, satelliteLayer;
  let selectedLayer = null;
  let popupLocation = null;
  let nsoData = null;
  let imageryDate = "2024-02-15";
  let imageRevision = 0;
  let dateTimer, pendingTimer;
  let geometryError = false;
  let snapshot = null;
  let snowStatus = "Loading", satelliteStatus = "Loading";
  const regions = new Map();
  const riskColors = {
    "Very high": "var(--risk-very-high)",
    High: "var(--risk-high)",
    Medium: "var(--risk-medium)",
    Low: "var(--risk-low)",
  };

  function normalizeName(name) {
    return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  }

  function getContext() {
    if (!selectedLayer) return null;
    const properties = selectedLayer.feature.properties;
    const name = properties.englishName;
    const assessment = snapshot.provinces?.find((province) => province.iso === properties.shapeISO);
    return {
      province: name,
      provinceISO: properties.shapeISO,
      imageryDate,
      imageryLayer: "MODIS_Terra_NDSI_Snow_Cover",
      seasonalRisk: assessment?.risk || null,
      riskSeason: snapshot.metadata.season,
      riskSource: snapshot.metadata.source_url,
    };
  }

  function publishContext() {
    const context = getContext();
    controls.observation.textContent = context
      ? `${context.province} / Satellite: ${context.imageryDate} / Winter ${context.riskSeason} risk: ${context.seasonalRisk || "Not available"}.`
      : "Satellite observations: 2023-2024. NEMA risk assessment: winter 2025-2026.";
    document.dispatchEvent(new CustomEvent("dzud-map-context", { detail: context }));
    document.querySelectorAll("#province-list .province-item").forEach((item) => {
      item.setAttribute("aria-pressed", String(context?.province === item.dataset.mapName));
    });
  }

  function regionStyle(layer) {
    const risk = snapshot?.provinces?.find((province) => province.iso === layer?.feature.properties.shapeISO)?.risk;
    if (controls.risk.checked) {
      return {
        color: layer === selectedLayer ? "#16211f" : "#ffffff",
        weight: layer === selectedLayer ? 3 : 1.5,
        fillColor: riskColors[risk] || "transparent",
        fillOpacity: risk ? 0.65 : 0,
      };
    }
    return layer && layer === selectedLayer
      ? { color: "#ed765c", weight: 3, fillColor: "#ed765c", fillOpacity: 0.06 }
      : { color: "#ffffff", weight: 1.5, fillColor: "#173b35", fillOpacity: 0.025 };
  }

  function refreshRiskOverlay() {
    if (!boundaries) return;
    boundaries.eachLayer((layer) => layer.setStyle(regionStyle(layer)));
    if (selectedLayer) selectedLayer.bringToFront();
  }

  function showProvincePopup(latlng) {
    if (!selectedLayer) return;
    const iso = selectedLayer.feature.properties.shapeISO;
    const content = document.createElement("div");
    content.className = "nso-province-popup";
    const heading = document.createElement("strong");
    heading.textContent = selectedLayer.feature.properties.englishName;
    content.append(heading);
    for (const [label, value] of [
      ["Total livestock", nsoData ? window.DzudNso.formatLivestock(nsoData.series.livestock.values[iso]) : "Loading..."],
      ["Herder households", nsoData ? window.DzudNso.formatHouseholds(nsoData.series.households.values[iso]) : "Loading..."],
      ["Poverty rate (2020)", window.DzudPoverty?.format(iso) || "Not available"],
    ]) {
      const row = document.createElement("p");
      const name = document.createElement("span");
      name.textContent = `${label}: `;
      row.append(name, document.createTextNode(value));
      content.append(row);
    }
    L.popup({ minWidth: 240, maxWidth: 300, autoPanPadding: [16, 16] })
      .setLatLng(latlng || selectedLayer.getBounds().getCenter())
      .setContent(content)
      .openOn(map);
  }

  function selectRegion(layer, latlng) {
    selectedLayer = layer || null;
    popupLocation = selectedLayer ? latlng || selectedLayer.getBounds().getCenter() : null;
    boundaries.eachLayer((region) => {
      region.setStyle(regionStyle(region));
      region.getElement()?.setAttribute("aria-pressed", String(region === selectedLayer));
    });
    if (selectedLayer) selectedLayer.bringToFront();
    controls.province.value = selectedLayer?.feature.properties.shapeISO || "";
    publishContext();
    if (selectedLayer) showProvincePopup(popupLocation);
    else {
      map.closePopup();
      map.fitBounds(boundaries.getBounds(), { padding: [12, 12], animate: false });
    }
  }

  async function loadNso() {
    try {
      const response = await fetch("./api/nso");
      if (!response.ok) throw new Error("Local NSO endpoint unavailable.");
      nsoData = await response.json();
      if (!nsoData.series?.livestock || !nsoData.series?.households) throw new Error("NSO response is incomplete.");
    } catch {
      try {
        nsoData = await window.DzudNso.load();
      } catch {
        try {
          const response = await fetch("./assets/nso-snapshot.json");
          if (!response.ok) throw new Error("NSO snapshot unavailable.");
          nsoData = await response.json();
        } catch { nsoData = { series: { livestock: { values: {} }, households: { values: {} } } }; }
      }
    }
    if (selectedLayer) showProvincePopup(popupLocation);
  }

  function setStatus(text, error = false) {
    controls.status.textContent = text;
    controls.status.dataset.state = error ? "error" : "ready";
    controls.retry.hidden = !error;
  }

  function reportImagery() {
    if (geometryError) return;
    const entries = [];
    if (controls.snow.checked) entries.push(`Snow: ${snowStatus.toLowerCase()}`);
    if (controls.satellite.checked) entries.push(`Satellite: ${satelliteStatus.toLowerCase()}`);
    const error = entries.some((entry) => /unavailable|partial|pending/.test(entry));
    setStatus(entries.length ? entries.join(" / ") : "Terrain background / snow layer hidden", error);
  }

  function addDatedLayer(layerName, matrix, extension, isSnow, revision) {
    const layer = L.tileLayer(`${endpoint}/${layerName}/default/${imageryDate}/${matrix}/{z}/{y}/{x}.${extension}`, {
      bounds: [[40, 86], [54, 121]],
      minZoom: 2,
      maxZoom: 10,
      maxNativeZoom: isSnow ? 8 : 9,
      noWrap: true,
      opacity: isSnow ? 0.9 : 1,
      zIndex: isSnow ? 3 : 2,
      attribution: '<a href="https://www.earthdata.nasa.gov/engage/open-data-services-and-software/api/gibs" target="_blank" rel="noopener noreferrer">NASA GIBS / MODIS Terra</a>',
    });
    let loaded = 0, failed = 0;
    const report = (value) => {
      if (revision !== imageRevision) return;
      if (isSnow) snowStatus = value;
      else satelliteStatus = value;
      reportImagery();
    };
    layer.on("loading", () => { loaded = 0; failed = 0; report("Loading"); });
    layer.on("tileload", () => { loaded += 1; });
    layer.on("tileerror", () => { failed += 1; report(loaded ? "Partial" : "Unavailable"); });
    layer.on("load", () => report(failed ? (loaded ? "Partial" : "Unavailable") : "Loaded"));
    layer.addTo(map);
    return layer;
  }

  function refreshImagery() {
    clearTimeout(dateTimer);
    clearTimeout(pendingTimer);
    const revision = ++imageRevision;
    if (snowLayer) map.removeLayer(snowLayer);
    if (satelliteLayer) map.removeLayer(satelliteLayer);
    snowLayer = null;
    satelliteLayer = null;
    snowStatus = "Loading";
    satelliteStatus = "Loading";
    if (controls.satellite.checked) satelliteLayer = addDatedLayer("MODIS_Terra_CorrectedReflectance_TrueColor", "GoogleMapsCompatible_Level9", "jpeg", false, revision);
    if (controls.snow.checked) snowLayer = addDatedLayer("MODIS_Terra_NDSI_Snow_Cover", "GoogleMapsCompatible_Level8", "png", true, revision);
    reportImagery();
    pendingTimer = setTimeout(() => {
      if (revision !== imageRevision) return;
      if (snowStatus === "Loading") snowStatus = "Pending";
      if (satelliteStatus === "Loading") satelliteStatus = "Pending";
      reportImagery();
    }, 20000);
  }

  function updateDate() {
    const date = new Date(firstDay + Number(controls.date.value) * dayLength);
    imageryDate = date.toISOString().slice(0, 10);
    controls.dateLabel.textContent = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
    controls.date.setAttribute("aria-valuetext", date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }));
    controls.worldview.href = `https://worldview.earthdata.nasa.gov/?t=${imageryDate}&v=87,40,120,54&l=MODIS_Terra_NDSI_Snow_Cover,MODIS_Terra_CorrectedReflectance_TrueColor`;
    publishContext();
    // Remove the old date immediately so a new label never describes old tiles.
    ++imageRevision;
    clearTimeout(dateTimer);
    clearTimeout(pendingTimer);
    if (snowLayer) map.removeLayer(snowLayer);
    if (satelliteLayer) map.removeLayer(satelliteLayer);
    snowLayer = null;
    satelliteLayer = null;
    snowStatus = "Loading";
    satelliteStatus = "Loading";
    reportImagery();
    dateTimer = setTimeout(refreshImagery, 250);
  }

  async function loadBoundaries() {
    try {
      const response = await fetch("./assets/mongolia-adm1.geojson");
      if (!response.ok) throw new Error("Province boundaries could not be loaded.");
      const data = await response.json();
      if (data.type !== "FeatureCollection" || data.features.length !== 22) throw new Error("Province boundary data is incomplete.");
      if (boundaries) map.removeLayer(boundaries);
      regions.clear();
      for (const feature of data.features) feature.properties.englishName = englishNames[feature.properties.shapeISO] || feature.properties.shapeName;
      boundaries = L.geoJSON(data, {
        style: (feature) => regionStyle({ feature }),
        onEachFeature: (feature, layer) => {
          const { englishName, shapeISO } = feature.properties;
          regions.set(shapeISO, layer);
          const tooltip = document.createElement("span");
          tooltip.textContent = englishName;
          layer.bindTooltip(tooltip, { sticky: true });
          layer.on("click", (event) => selectRegion(layer, event.latlng));
          layer.on("mouseover", () => layer.setStyle({ weight: 3 }));
          layer.on("mouseout", () => layer.setStyle(regionStyle(layer)));
        },
      }).addTo(map);
      boundaries.eachLayer((layer) => {
        const path = layer.getElement();
        if (!path) return;
        path.setAttribute("tabindex", "0");
        path.setAttribute("role", "button");
        path.setAttribute("aria-label", `${layer.feature.properties.englishName}: livestock, herder households and historical poverty rate`);
        path.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectRegion(layer); }
        });
      });
      controls.province.replaceChildren(new Option("All Mongolia", ""));
      data.features.sort((a, b) => a.properties.englishName.localeCompare(b.properties.englishName, "en")).forEach((feature) => {
        controls.province.add(new Option(feature.properties.englishName, feature.properties.shapeISO));
      });
      controls.province.disabled = false;
      geometryError = false;
      document.querySelectorAll("#province-list .province-item").forEach((item) => {
        const region = [...regions.values()].find((layer) => normalizeName(layer.feature.properties.englishName) === normalizeName(item.firstElementChild.textContent));
        if (!region) return;
        item.dataset.mapName = region.feature.properties.englishName;
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        item.setAttribute("aria-label", `${item.dataset.mapName}: livestock, herder households and historical poverty rate`);
        item.addEventListener("click", () => selectRegion(region));
        item.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectRegion(region); }
        });
      });
      selectRegion(null);
      refreshImagery();
    } catch {
      geometryError = true;
      controls.province.disabled = true;
      setStatus("Province boundaries unavailable. The original Action Desk remains available.", true);
    }
  }

  async function initialize() {
    if (!window.L) {
      controls.map.querySelector(".map-placeholder").textContent = "Map library unavailable. The original Action Desk remains available.";
      setStatus("Map library unavailable. Reload the page to retry.", true);
      controls.retry.addEventListener("click", () => location.reload());
      return;
    }
    controls.map.replaceChildren();
    map = L.map(controls.map, { scrollWheelZoom: false, minZoom: 2, maxZoom: 10, maxBounds: [[35, 75], [60, 135]], maxBoundsViscosity: 0.8 }).setView([46.8, 103], 4);
    L.tileLayer(`${endpoint}/BlueMarble_ShadedRelief/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`, {
      maxNativeZoom: 8, maxZoom: 10, noWrap: true,
      attribution: '<a href="https://visibleearth.nasa.gov/collection/1484/blue-marble" target="_blank" rel="noopener noreferrer">NASA Blue Marble</a>',
    }).addTo(map);
    map.attributionControl.addAttribution('<a href="https://www.geoboundaries.org/api/current/gbOpen/MNG/ADM1/" target="_blank" rel="noopener noreferrer">geoBoundaries / OSM (ODbL)</a>');
    controls.date.addEventListener("input", updateDate);
    controls.date.addEventListener("change", () => { updateDate(); refreshImagery(); });
    controls.snow.addEventListener("change", refreshImagery);
    controls.satellite.addEventListener("change", refreshImagery);
    controls.risk.addEventListener("change", refreshRiskOverlay);
    controls.province.addEventListener("change", () => selectRegion(regions.get(controls.province.value)));
    controls.retry.addEventListener("click", () => geometryError ? loadBoundaries() : refreshImagery());
    if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(controls.map);
    await window.dzudDesk.ready;
    snapshot = window.dzudDesk.getSnapshot();
    await loadBoundaries();
    loadNso();
  }

  initialize().catch(() => setStatus("Map unavailable. The original Action Desk remains available.", true));
})();
