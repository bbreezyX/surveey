/* Year-rail mockups: builds the switcher strip, waits for the live map inside
   #app-frame, then adds one rail variant (A, B or C, from body[data-variant])
   and rail.css to it. The province thumbnail is drawn from the same
   /data/regions.json and /data/points.geojson the app loads, decoded the way
   src/public/data/load.ts decodes them.

   2027 has no units yet, so choosing it shows what that year would look like
   on the day the rail ships: the title says 2027, the list gives way to an
   empty state, and the map's pins go. The pins are hidden by typing a search
   that matches nothing, because the map object is not reachable from outside
   the app; the search row itself is hidden while 2027 is chosen. */
(function () {
  "use strict";

  var variant = document.body.dataset.variant;
  var PAGES = [["a", "a-rel-penuh.html", "A · Rel penuh"], ["b", "b-rel-panel.html", "B · Rel di panel"], ["c", "c-tab-indeks.html", "C · Tab indeks"]];
  // Newest first, so a 2028 later goes on top and the reader's eye meets the latest year first.
  var YEARS = [{ year: 2027, published: false }, { year: 2026, published: true }];
  var NO_MATCH = "⁠tahun-2027-belum-ada";

  var bar = document.createElement("nav");
  bar.className = "mock-bar";
  bar.setAttribute("aria-label", "Pilih mockup");
  bar.innerHTML = '<span class="mock-bar__label">Mockup rel tahun</span>' + PAGES.map(function (p) {
    return '<a href="' + p[1] + '"' + (p[0] === variant ? ' aria-current="page"' : "") + ">" + p[2] + "</a>";
  }).join("") + '<span class="mock-bar__note">Pilih 2027 untuk melihat tahun yang belum berisi titik</span>';
  document.body.prepend(bar);

  // ---- regions.json decoding (load.ts: decodeRing, assembleRuns, decodeCoordinates) ----
  function decodeRing(flat) { var ring = [], x = 0, y = 0; for (var i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; ring.push([x / 1e6, y / 1e6]); } return ring; }
  function assembleRuns(runs, regions) {
    var ring = [];
    runs.forEach(function (run) {
      var geometry = regions[run[0]].geometry;
      var source = (geometry.type === "Polygon" ? geometry.coordinates : [].concat.apply([], geometry.coordinates))[run[1]];
      for (var k = 0; k < run[3]; k++) ring.push(source[(run[2] + k) % (source.length - 1)]);
    });
    ring.push(ring[0].slice());
    return ring;
  }
  function decode(value, regions) {
    if (value && !Array.isArray(value) && Array.isArray(value.runs) && regions) return assembleRuns(value.runs, regions);
    if (Array.isArray(value)) return typeof value[0] === "number" ? decodeRing(value) : value.map(function (item) { return decode(item, regions); });
    return value;
  }
  function decodeCollection(collection, regions) {
    return collection.features.map(function (feature) { return { type: "Feature", properties: feature.properties, geometry: { type: feature.geometry.type, coordinates: decode(feature.geometry.coordinates, regions) } }; });
  }

  // ---- Province thumbnail: the dissolved outline, units as dots ----
  // Degrees x100 with latitude flipped, so the viewBox reads north up. A thumbnail 48px wide does not need
  // every vertex, so each ring keeps about 160.
  var U = 100;
  function ringsOf(feature) { return feature.geometry.type === "Polygon" ? feature.geometry.coordinates : [].concat.apply([], feature.geometry.coordinates); }
  function pathOf(features) {
    return features.map(function (feature) {
      return ringsOf(feature).map(function (ring) {
        var step = Math.max(1, Math.floor(ring.length / 160));
        return "M" + ring.filter(function (_, i) { return i % step === 0; }).map(function (p) { return (p[0] * U).toFixed(1) + " " + (-p[1] * U).toFixed(1); }).join("L") + "Z";
      }).join("");
    }).join("");
  }
  function boxOf(features) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    features.forEach(function (feature) { ringsOf(feature).forEach(function (ring) { ring.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); }); });
    var pad = 0.06;
    return [(b[0] - pad) * U, (-b[3] - pad) * U, (b[2] - b[0] + pad * 2) * U, (b[3] - b[1] + pad * 2) * U];
  }
  function thumb(geo, dots, cls) {
    var circles = dots ? geo.units.map(function (u) { return '<circle cx="' + (u[0] * U).toFixed(1) + '" cy="' + (-u[1] * U).toFixed(1) + '" r="7"/>'; }).join("") : "";
    return '<svg class="' + cls + '" viewBox="' + geo.box.join(" ") + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false"><path class="yr-shape" d="' + geo.path + '"/>' + (circles ? '<g class="yr-dots">' + circles + "</g>" : "") + "</svg>";
  }

  function waitFor(doc, selector) {
    return new Promise(function (resolve, reject) {
      var started = Date.now();
      (function poll() {
        var found = doc.querySelector(selector);
        if (found) resolve(found);
        else if (Date.now() - started > 20000) reject(new Error("Peta tidak termuat: " + selector));
        else setTimeout(poll, 60);
      })();
    });
  }

  var frame = document.getElementById("app-frame");
  frame.addEventListener("load", function () {
    var doc = frame.contentDocument;
    doc.documentElement.dataset.mock = variant;
    var link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = "/mockups/tahun/rail.css";
    doc.head.append(link);
    Promise.all([
      fetch("/data/regions.json").then(function (r) { return r.json(); }),
      fetch("/data/points.geojson").then(function (r) { return r.json(); }),
      waitFor(doc, "#sidebar .atlas-head"),
    ]).then(function (loaded) { build(doc, loaded[0], loaded[1]); });
  });

  function build(doc, regionFile, pointFile) {
    var kabupaten = decodeCollection(regionFile.kabupaten);
    var dissolved = decodeCollection(regionFile.dissolved, kabupaten);
    var official = pointFile.features.filter(function (f) { return f.geometry && f.properties.Status !== "Cadangan"; });
    var geo = { path: pathOf(dissolved), box: boxOf(dissolved), units: official.map(function (f) { return f.geometry.coordinates; }) };
    var counts = { 2026: official.length, 2027: 0 };
    var selected = 2026;
    var sidebar = doc.getElementById("sidebar");

    function item(entry) {
      var meta = entry.published ? counts[entry.year] + " titik" : "Belum ada";
      var label = entry.published ? "Sebaran " + entry.year + ", " + counts[entry.year] + " titik" : "Sebaran " + entry.year + ", belum ada titik";
      var tile = variant === "c" ? "" : '<span class="yr__tile">' + thumb(geo, entry.published, "yr__map") + "</span>";
      return '<button type="button" class="yr' + (entry.published ? "" : " yr--empty") + '" data-year="' + entry.year + '" aria-pressed="' + (entry.year === selected) + '" aria-label="' + label + '">' + tile + '<span class="yr__year">' + entry.year + '</span><span class="yr__meta">' + meta + "</span></button>";
    }

    var rail = doc.createElement("div");
    rail.className = "yr-rail yr-rail--" + variant;
    rail.setAttribute("role", "group");
    rail.setAttribute("aria-label", "Pilih tahun sebaran");
    var lambang = variant === "b" ? '<span class="yr-rail__mark">' + sidebar.querySelector(".atlas-head img").outerHTML + "</span>" : "";
    rail.innerHTML = lambang + YEARS.map(item).join("");
    // A and C sit outside the panel; B is the panel's own first column.
    if (variant === "b") sidebar.prepend(rail); else doc.body.append(rail);

    var empty = doc.createElement("div");
    empty.className = "yr-empty panel-empty";
    empty.innerHTML = thumb(geo, false, "yr-empty__map") + '<p class="panel-empty__title">Titik PUTS 2027 belum ditetapkan</p><p>Daftar dan peta tahun ini terisi setelah lokasi PUTS 2027 dipublikasikan.</p><div class="panel-empty__actions"><button type="button" data-year="2026">Lihat sebaran 2026</button></div>';
    sidebar.querySelector(".sidebar-scroll").append(empty);

    // The title is Svelte's text; it comes back as "2026" whenever the header re-renders (opening and closing a
    // kabupaten), so it is set again on every change to the header.
    function syncTitle() {
      var title = sidebar.querySelector(".atlas-head__title"), want = "Sebaran PUTS " + selected;
      if (title && title.textContent !== want) title.textContent = want;
    }
    new MutationObserver(syncTitle).observe(sidebar.querySelector("#panel-top"), { childList: true, subtree: true, characterData: true });

    function setQuery(value) {
      var input = sidebar.querySelector("#list-search");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function choose(year) {
      if (year === selected) return;
      var back = sidebar.querySelector(".atlas-back");
      if (back) back.click();
      selected = year;
      doc.documentElement.dataset.year = String(year);
      rail.querySelectorAll(".yr").forEach(function (button) { button.setAttribute("aria-pressed", String(Number(button.dataset.year) === year)); });
      setQuery(year === 2026 ? "" : NO_MATCH);
      syncTitle();
      sidebar.querySelector(".sidebar-scroll").scrollTop = 0;
    }

    doc.addEventListener("click", function (event) {
      var target = event.target.closest && event.target.closest("[data-year]");
      if (!target || !(rail.contains(target) || empty.contains(target))) return;
      var year = Number(target.dataset.year);
      choose(year);
      // From the empty state's button, focus goes to the year it chose, so the reader is not dropped on the page.
      if (empty.contains(target)) rail.querySelector('[data-year="' + year + '"]').focus({ preventScroll: true });
    });
  }
})();
