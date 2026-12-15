/* ==========================================================================
   LifeLink — Ghana demand map
   Rendering layer only. No blood-request data is stored or bundled here.
   The map starts empty. A real backend can later pass genuine records with:
     LifeLinkGhanaMap.setRequests(records)
     LifeLinkGhanaMap.connectSource(function () { return fetch(...).then(...); })
   Each record needs at least a valid lat and lon inside Ghana. Optional
   fields: id, bloodType / blood_type, urgency, hospital, region, city,
   units, createdAt.
   ========================================================================== */

(function () {
  "use strict";

  var GEO = window.LIFELINK_GHANA_GEO;
  var project = window.LIFELINK_GHANA_PROJECT;
  if (!GEO || !project) return;

  var SVG_NS = "http://www.w3.org/2000/svg";
  var instance = null;
  var currentRequests = [];
  var selectedId = null;
  var sourceLoader = null;
  var listeners = {};

  /* ---------------------------- helpers ---------------------------- */

  function svgEl(name, attrs) {
    var el = document.createElementNS(SVG_NS, name);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (attrs[key] != null) el.setAttribute(key, String(attrs[key]));
      });
    }
    return el;
  }

  function h(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function emit(name, detail) {
    if (!instance) return;
    instance.root.dispatchEvent(
      new CustomEvent("lifelink:map-" + name, { detail: detail, bubbles: true }),
    );
    (listeners[name] || []).forEach(function (fn) {
      try {
        fn(detail);
      } catch (err) {
        console.error(err);
      }
    });
  }

  /* ------------------------- data normalisation -------------------- */

  function normalizeUrgency(value) {
    var v = String(value || "normal").toLowerCase();
    if (v === "critical" || v === "emergency" || v === "high-demand")
      return v === "high-demand" ? "high" : "critical";
    if (v === "high" || v === "urgent") return "high";
    return "normal";
  }

  function normalizeRequest(raw) {
    if (!raw || typeof raw !== "object") return null;
    var lat = Number(raw.lat != null ? raw.lat : raw.latitude);
    var lon = Number(
      raw.lon != null
        ? raw.lon
        : raw.lng != null
          ? raw.lng
          : raw.longitude,
    );
    if (!isFinite(lat) || !isFinite(lon)) return null;

    // Only accept points inside or very near Ghana's bounding box.
    var b = GEO.bbox;
    var pad = 0.75;
    if (
      lat < b.minLat - pad ||
      lat > b.maxLat + pad ||
      lon < b.minLon - pad ||
      lon > b.maxLon + pad
    ) {
      return null;
    }

    return {
      id: raw.id != null ? String(raw.id) : null,
      lat: lat,
      lon: lon,
      bloodType:
        raw.bloodType || raw.blood_type || raw.bloodGroup || raw.blood_group || null,
      urgency: normalizeUrgency(raw.urgency || raw.priority),
      hospital:
        raw.hospital || raw.hospitalName || raw.hospital_name || raw.facility || null,
      region: raw.region || null,
      city: raw.city || raw.town || null,
      units: raw.units != null ? raw.units : raw.units_needed,
      createdAt: raw.createdAt || raw.created_at || null,
      raw: raw,
    };
  }

  function urgencyLabel(urgency) {
    if (urgency === "critical") return "Critical demand";
    if (urgency === "high") return "High demand";
    return "Blood request";
  }

  function urgencyBadgeLabel(urgency) {
    if (urgency === "critical") return "Critical";
    if (urgency === "high") return "High";
    return "Request";
  }

  function markerLabel(req) {
    var parts = [urgencyLabel(req.urgency)];
    if (req.bloodType) parts.push(req.bloodType);
    if (req.hospital) parts.push(req.hospital);
    return parts.join(" — ");
  }

  /* --------------------- reusable UI components -------------------- */

  // Blood request marker (SVG). Critical and high demand get extra rings.
  function createMarker(req, point) {
    var g = svgEl("g", {
      class: "ghana-marker ghana-marker--" + req.urgency,
      transform: "translate(" + point[0].toFixed(1) + " " + point[1].toFixed(1) + ")",
      tabindex: "0",
      role: "button",
      "aria-label": markerLabel(req),
    });
    if (req.id) g.setAttribute("data-request-id", req.id);

    if (req.urgency === "critical") {
      g.appendChild(svgEl("circle", { class: "ghana-marker-ring ghana-marker-ring--outer", r: "20" }));
    }
    if (req.urgency === "high" || req.urgency === "critical") {
      g.appendChild(svgEl("circle", { class: "ghana-marker-ring ghana-marker-ring--inner", r: "13" }));
    }
    g.appendChild(svgEl("circle", { class: "ghana-marker-halo", r: "10" }));
    g.appendChild(svgEl("circle", { class: "ghana-marker-core", r: "4.5" }));
    return g;
  }

  // Critical / high demand indicator chip.
  function createDemandIndicator(urgency) {
    var el = h("span", "ghana-demand-indicator ghana-demand-indicator--" + urgency);
    el.appendChild(h("i", "ghana-demand-dot"));
    el.appendChild(h("span", null, urgencyLabel(urgency)));
    return el;
  }

  // Urgency badge (small label used inside panels and tooltips).
  function createUrgencyBadge(req) {
    return h("span", "ghana-badge ghana-badge--" + req.urgency, urgencyBadgeLabel(req.urgency));
  }

  // Blood group information panel.
  function createBloodPanel(req) {
    var panel = h("article", "ghana-panel");
    panel.appendChild(h("span", "ghana-panel-label", "Blood group needed"));
    panel.appendChild(h("div", "ghana-panel-blood", req.bloodType || "Not provided"));
    if (req.units != null) {
      panel.appendChild(h("p", "ghana-panel-meta", req.units + " unit(s) requested"));
    }
    return panel;
  }

  // Hospital information panel.
  function createHospitalPanel(req) {
    var panel = h("article", "ghana-panel");
    panel.appendChild(h("span", "ghana-panel-label", "Hospital"));
    panel.appendChild(h("div", "ghana-panel-title", req.hospital || "Facility not named"));
    var place = [req.city, req.region].filter(Boolean).join(" · ");
    if (place) panel.appendChild(h("p", "ghana-panel-meta", place));
    return panel;
  }

  // Interactive location tooltip (DOM overlay over the SVG stage).
  function createTooltip(req, point) {
    var tip = h("div", "ghana-tooltip");
    tip.setAttribute("role", "status");
    tip.style.left = (point[0] / GEO.bbox.width) * 100 + "%";
    tip.style.top = (point[1] / GEO.bbox.height) * 100 + "%";

    tip.appendChild(createUrgencyBadge(req));
    var title = req.hospital || req.city || req.region || "Blood request";
    tip.appendChild(h("strong", "ghana-tooltip-title", title));
    var line = [req.bloodType, req.city].filter(Boolean).join(" · ");
    if (line) tip.appendChild(h("span", "ghana-tooltip-meta", line));
    return tip;
  }

  /* ------------------------------ mount ---------------------------- */

  function buildSvg() {
    var stage = h("div", "ghana-map-stage");
    var svg = svgEl("svg", {
      class: "ghana-svg",
      viewBox: GEO.viewBox,
      role: "img",
      "aria-label":
        "Map of Ghana with its 16 regional boundaries. No blood requests are shown yet.",
    });

    var regionsLayer = svgEl("g", { class: "ghana-regions" });
    GEO.regions.forEach(function (region) {
      var path = svgEl("path", {
        class: "ghana-region",
        d: region.d,
        "data-region": region.name,
      });
      var title = svgEl("title");
      title.textContent = region.name;
      path.appendChild(title);
      regionsLayer.appendChild(path);
    });
    svg.appendChild(regionsLayer);

    svg.appendChild(
      svgEl("path", { class: "ghana-outline", d: GEO.country }),
    );

    var citiesLayer = svgEl("g", { class: "ghana-cities", "aria-hidden": "true" });
    GEO.cities.forEach(function (city) {
      var g = svgEl("g", {
        class: "ghana-city",
        transform: "translate(" + city.x + " " + city.y + ")",
      });
      g.appendChild(svgEl("circle", { class: "ghana-city-dot", r: "3" }));
      var label = svgEl("text", {
        class: "ghana-city-name",
        x: "10",
        y: "4",
      });
      label.textContent = city.name;
      g.appendChild(label);
      citiesLayer.appendChild(g);
    });
    svg.appendChild(citiesLayer);

    var markersLayer = svgEl("g", { class: "ghana-markers" });
    svg.appendChild(markersLayer);

    var tooltip = h("div", "ghana-tooltip-layer");
    tooltip.setAttribute("aria-live", "polite");

    stage.appendChild(svg);
    stage.appendChild(tooltip);
    return { stage: stage, svg: svg, markersLayer: markersLayer, tooltipLayer: tooltip };
  }

  function mount(root) {
    var el =
      typeof root === "string" ? document.querySelector(root) : root;
    if (!el) el = document.querySelector("[data-ghana-map]");
    if (!el) return null;
    if (instance && instance.root === el) return api;

    var canvas = el.querySelector("[data-map-canvas]");
    if (!canvas) return null;
    canvas.innerHTML = "";

    var built = buildSvg();
    canvas.appendChild(built.stage);

    instance = {
      root: el,
      canvas: canvas,
      stage: built.stage,
      svg: built.svg,
      markersLayer: built.markersLayer,
      tooltipLayer: built.tooltipLayer,
      emptyState: el.querySelector("[data-map-empty]"),
      panels: el.querySelector("[data-map-panels]"),
    };

    render();
    return api;
  }

  /* ----------------------------- render ---------------------------- */

  function clearTooltip() {
    if (instance) instance.tooltipLayer.innerHTML = "";
  }

  function showTooltipFor(req) {
    if (!instance) return;
    clearTooltip();
    var point = project(req.lon, req.lat);
    instance.tooltipLayer.appendChild(createTooltip(req, point));
  }

  function showPanelsFor(req) {
    if (!instance || !instance.panels) return;
    instance.panels.innerHTML = "";
    if (!req) {
      instance.panels.hidden = true;
      return;
    }
    instance.panels.hidden = false;
    instance.panels.appendChild(createUrgencyBadge(req));
    instance.panels.appendChild(createDemandIndicator(req.urgency));
    instance.panels.appendChild(createBloodPanel(req));
    instance.panels.appendChild(createHospitalPanel(req));
  }

  function selectRequest(id) {
    var req = currentRequests.filter(function (r) {
      return r.id === id;
    })[0];
    if (!req) return;
    selectedId = id;
    showTooltipFor(req);
    showPanelsFor(req);
    if (instance) {
      instance.markersLayer.querySelectorAll(".ghana-marker").forEach(function (m) {
        m.classList.toggle("is-selected", m.getAttribute("data-request-id") === id);
      });
    }
    emit("select", req);
  }

  function render() {
    if (!instance) return;
    var root = instance.root;
    var hasRequests = currentRequests.length > 0;

    root.classList.toggle("is-empty", !hasRequests);
    instance.markersLayer.innerHTML = "";
    clearTooltip();

    if (instance.emptyState) instance.emptyState.hidden = hasRequests;

    if (!hasRequests) {
      showPanelsFor(null);
      if (instance.svg) {
        instance.svg.setAttribute(
          "aria-label",
          "Map of Ghana with its 16 regional boundaries. No blood requests are shown yet.",
        );
      }
      return;
    }

    if (instance.svg) {
      instance.svg.setAttribute(
        "aria-label",
        "Map of Ghana showing " + currentRequests.length + " blood request(s).",
      );
    }

    currentRequests.forEach(function (req) {
      var point = project(req.lon, req.lat);
      var marker = createMarker(req, point);
      marker.addEventListener("mouseenter", function () {
        showTooltipFor(req);
      });
      marker.addEventListener("mouseleave", function () {
        if (selectedId !== req.id) clearTooltip();
      });
      marker.addEventListener("focus", function () {
        showTooltipFor(req);
      });
      marker.addEventListener("blur", function () {
        if (selectedId !== req.id) clearTooltip();
      });
      marker.addEventListener("click", function () {
        if (req.id) selectRequest(req.id);
        else {
          showTooltipFor(req);
          showPanelsFor(req);
        }
      });
      marker.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          marker.click();
        }
      });
      instance.markersLayer.appendChild(marker);
    });

    var initial =
      currentRequests.filter(function (r) {
        return r.id === selectedId;
      })[0] || currentRequests[0];
    if (initial) {
      if (initial.id) selectRequest(initial.id);
      else {
        showTooltipFor(initial);
        showPanelsFor(initial);
      }
    }
  }

  /* --------------------------- public API -------------------------- */

  function setRequests(list) {
    var arr = Array.isArray(list) ? list : [];
    currentRequests = arr
      .map(normalizeRequest)
      .filter(function (req) {
        return req !== null;
      });
    if (
      selectedId &&
      !currentRequests.some(function (r) {
        return r.id === selectedId;
      })
    ) {
      selectedId = null;
    }
    render();
    emit("change", currentRequests);
    return currentRequests.length;
  }

  // Real backend hook. Pass a loader that resolves to genuine request records.
  // Nothing calls it until the live data source is connected.
  function connectSource(loader) {
    if (typeof loader !== "function") return Promise.resolve(0);
    sourceLoader = loader;
    return Promise.resolve()
      .then(function () {
        return loader();
      })
      .then(function (records) {
        if (sourceLoader !== loader) return currentRequests.length;
        var list = Array.isArray(records)
          ? records
          : records && Array.isArray(records.requests)
            ? records.requests
            : [];
        return setRequests(list);
      })
      .catch(function (err) {
        console.error("LifeLink map: could not load requests", err);
        return currentRequests.length;
      });
  }

  function disconnectSource() {
    sourceLoader = null;
  }

  function on(eventName, handler) {
    if (typeof handler !== "function") return;
    listeners[eventName] = listeners[eventName] || [];
    listeners[eventName].push(handler);
  }

  function off(eventName, handler) {
    if (!listeners[eventName]) return;
    listeners[eventName] = listeners[eventName].filter(function (fn) {
      return fn !== handler;
    });
  }

  var api = {
    mount: mount,
    setRequests: setRequests,
    connectSource: connectSource,
    disconnectSource: disconnectSource,
    selectRequest: selectRequest,
    on: on,
    off: off,
    project: project,
    createMarker: createMarker,
    createDemandIndicator: createDemandIndicator,
    createUrgencyBadge: createUrgencyBadge,
    createBloodPanel: createBloodPanel,
    createHospitalPanel: createHospitalPanel,
    createTooltip: createTooltip,
  };

  window.LifeLinkGhanaMap = api;

  document.addEventListener("DOMContentLoaded", function () {
    mount();
  });
})();
