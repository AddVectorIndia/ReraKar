"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const cfg = window.SITE_CONFIG || {};
  const PORTAL = "https://rera.karnataka.gov.in/viewAllProjects";
  let projects = [], map, you, last = null;        // last = the area searched most recently
  let inView = 0;
  const MAX_PINS_TO_SUBSCRIBE = 450;                // zoomed in to fewer pins than this = a small enough area to subscribe to
  const canSubscribe = () => inView > 0 && inView < MAX_PINS_TO_SUBSCRIBE;
  const ZOOM_HINT = `Zoom in until fewer than ${MAX_PINS_TO_SUBSCRIBE} projects are in view to subscribe.`;
  // the area to send updates for: the last search if it is still on screen, else the middle of what the visitor is looking at
  function chosenArea() {
    if (last && map.getBounds().contains([+last.lat, +last.lon])) return last;
    const c = map.getCenter();
    return { area: "the area you viewed", lat: c.lat.toFixed(2), lon: c.lng.toFixed(2) };
  }
  const say = (t) => { $("status").textContent = t; };
  const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  const popup = () => {
    const a = document.createElement("a");
    a.href = PORTAL; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.textContent = "Look it up on Karnataka RERA";
    return a;
  };

  // a map pin drawn on the canvas: thousands stay smooth, unlike thousands of image markers. The tip marks the spot.
  const pinClass = () => L.CircleMarker.extend({
    _updatePath() {
      const layer = this._renderer;
      if (!layer._drawing || this._empty()) return;
      const c = layer._ctx, { x, y } = this._point, r = this._radius, cy = y - 2 * r;
      c.beginPath(); c.moveTo(x, y); c.arc(x, cy, r, Math.PI * 5 / 6, Math.PI / 6); c.closePath();
      c.fillStyle = "#ea4335"; c.fill(); c.lineWidth = 1; c.strokeStyle = "#8c1d18"; c.stroke();
      c.beginPath(); c.arc(x, cy, r * .38, 0, 2 * Math.PI); c.fillStyle = "#fff"; c.fill();
    },
    _updateBounds() {
      const r = this._radius, t = this._clickTolerance();
      this._pxBounds = L.bounds(this._point.subtract([r + t, 3 * r + t]), this._point.add([r + t, t]));
    },
    _containsPoint(q) { return q.distanceTo(this._point.subtract([0, 2 * this._radius])) <= this._radius + this._clickTolerance() + 2; },
  });
  const sizeFor = (zoom) => (zoom <= 8 ? 4 : zoom <= 11 ? 6 : 9);

  function draw() {
    map = L.map("map", { preferCanvas: true, zoomControl: false }).setView([14.5, 76], 7);
    L.control.zoom({ position: "bottomleft" }).addTo(map);     // the top is taken by the floating panels
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
    const Pin = pinClass();
    const marks = projects.map((p) => new Pin([p.lat, p.lon], { radius: sizeFor(map.getZoom()) }).bindPopup(popup).addTo(map));
    let size = sizeFor(map.getZoom());
    map.on("zoomend", () => {
      const next = sizeFor(map.getZoom());
      if (next !== size) { size = next; marks.forEach((m) => m.setRadius(size)); }
    });
    // how many pins are inside the visible part of the map; follows every zoom and drag
    const count = () => {
      const view = map.getBounds();
      const n = projects.reduce((sum, p) => sum + (view.contains([p.lat, p.lon]) ? 1 : 0), 0);
      inView = n;
      $("open").setAttribute("aria-disabled", String(!canSubscribe()));
      $("open").title = canSubscribe() ? "" : ZOOM_HINT;
      $("count").textContent = `${n.toLocaleString()} project${n === 1 ? "" : "s"} in this view (of ${projects.length.toLocaleString()})`;
    };
    map.on("moveend resize", count);
    count();
    window.SITE_MAP = map;
    const at = /^#at=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(location.hash);     // links in the update emails
    if (at && +at[1] > 11 && +at[1] < 19 && +at[2] > 73 && +at[2] < 79) goTo(+at[1], +at[2], "the project in your update");
  }

  function goTo(lat, lon, what) {
    if (you) you.remove();
    you = L.circleMarker([lat, lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#1967d2", fillOpacity: 1, interactive: false }).addTo(map);
    map.closePopup();
    map.setView([lat, lon], 14);
    say(`Showing the area around ${what}. Drag or zoom to explore.`);
    // rounded to about 1 km: enough to choose updates, no more than needed
    last = { area: what, lat: lat.toFixed(2), lon: lon.toFixed(2) };
  }

  async function find(input) {
    const q = norm(input);
    if (q.length < 3) return say("Type at least 3 characters.");
    say("Looking up that place…");
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&viewbox=74,18.6,78.7,11.5&bounded=1&q=${encodeURIComponent(input)}`);
      const [place] = await r.json();
      if (!place) return say("Place not found in Karnataka. Try a town or PIN code.");
      goTo(Number(place.lat), Number(place.lon), input.trim());
    } catch { say("Could not look that up. Please try again."); }
  }

  $("search").addEventListener("submit", (e) => { e.preventDefault(); if (map) find($("q").value); });
  $("here").addEventListener("click", () => {
    if (!map) return;
    if (!navigator.geolocation) return say("This browser cannot share a location. Type it instead.");
    say("Waiting for your permission…");
    navigator.geolocation.getCurrentPosition((p) => goTo(p.coords.latitude, p.coords.longitude, "your location"),
      () => say("Location not shared. Type an area or PIN code instead."), { timeout: 15000 });
  });

  // the button and the form take turns: opening replaces the button, closing (x or Esc) brings it back
  function showForm(open) {
    $("sub").hidden = !open;
    $("open").hidden = open;
    $("open").setAttribute("aria-expanded", String(open));
    if (open) $("email").focus(); else { $("subStatus").textContent = ""; $("open").focus(); }
  }
  $("open").addEventListener("click", () => (canSubscribe() ? showForm(true) : say(ZOOM_HINT)));
  $("close").addEventListener("click", () => showForm(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sub").hidden) showForm(false); });
  $("sub").addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = (t) => { $("subStatus").textContent = t; };
    if ($("website").value) return;                                 // hidden field filled in = a bot
    const email = $("email").value.trim();
    if (!canSubscribe()) return out(ZOOM_HINT);
    const where = chosenArea();
    if (!cfg.sheetUrl) {
      const body = `Please send RERA Karnataka project updates to: ${email}\nArea: ${where.area} (${where.lat}, ${where.lon})`;
      window.SITE_CONFIG.lastMailto = `mailto:${cfg.subscribeTo}?subject=${encodeURIComponent("Subscribe: RERA updates")}&body=${encodeURIComponent(body)}`;
      window.location.href = window.SITE_CONFIG.lastMailto;
      return out(`Almost done: press Send in your mail app. If nothing opened, email ${cfg.subscribeTo} yourself.`);
    }
    out("Sending…");
    try {
      const r = await fetch(cfg.sheetUrl, { method: "POST", body: new URLSearchParams({ action: "subscribe", email, website: $("website").value, area: where.area, lat: where.lat, lon: where.lon }) });
      const res = await r.json();
      if (!res.ok) return out(res.error || "Could not subscribe.");
      $("sub").reset(); out(res.message || "Thank you. You are subscribed.");
    } catch { out("Could not reach the newsletter service. Please try again later."); }
  });

  (async () => {
    try {
      const r = await fetch("data/projects.json");
      if (r.status === 404) {
        say("The project map is not published yet. Please check back later.");
        document.querySelector("main").classList.add("pageonly");
        return;
      }
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      projects = d.projects.map(([lat, lon]) => ({ lat, lon }));
      $("asof").textContent = `Data as of ${d.generated_at.slice(0, 10)}.`;
      draw();
      say("Zoom or drag to explore. Tap a pin for the link.");
    } catch { say("Could not load the project data or the map."); }
  })();
})();
