/* AeroBorder Observatory — Interactive US Pollen Airshed & Precision Screening Engine */
(function () {
  "use strict";

  const GEO = window.__GEO_BUNDLE__;
  const ATLAS = window.__ATLAS_BUNDLE__;
  const PLUME = window.__PLUME_BUNDLE__;

  const W = GEO.w;
  const H = GEO.h;

  // Pre-compile Path2D geometries once for silky 60 FPS canvas rendering
  const countyPaths2D = GEO.county_paths.map((d) => (d ? new Path2D(d) : null));
  const statePaths2D = GEO.state_paths.map((d) => (d ? new Path2D(d) : null));
  const zonePaths2D = {};
  Object.keys(GEO.zone_paths).forEach((z) => {
    zonePaths2D[z] = new Path2D(GEO.zone_paths[z]);
  });

  // Index counties & zones
  // County row indices:
  // 0:fips 1:name 2:state 3:region 4:zone 5:pop 6:svi 7:rx_code 8:tot_norm 9:imp50 10:cs
  // 11:cov_before 12:cov_after 13:wind_blind 14:travel_pae_pc 15:lat 16:lon
  // 17:cupr 18:quer 19:betu 20:aldr 21:frac 22:plat
  // 23:rx_pecan 24:rx_ash 25:rx_birch 26:stat_add 27:trav_add 28:swaps
  const counties = ATLAS.counties;
  const fipsToIdx = new Map();
  counties.forEach((c, i) => fipsToIdx.set(c[0], i));
  const zonesById = new Map();
  ATLAS.zones.forEach((z) => zonesById.set(z.zone, z));

  // Global App State
  const state = {
    mode: "plume", // "plume" | "atlas" | "forecast"
    plumeCase: "NE_spring", // "NE_spring" | "TXOK_winter" | "BLOOM_relay"
    windReversed: false,
    showStations: true,
    relayWeek: 15,
    relayPlaying: true,
    relayTaxon: "all",
    atlasLayer: "rx", // "rx" | "cross_state" | "blind_days" | "svi"
    showCorridors: true,
    showZones: true,
    selectedIdx: fipsToIdx.get("36061") ?? 0, // Default: New York County, NY
    selectedStation: null,
    hoverIdx: -1,
    origZone: 4, // South Florida
    destZone: 1, // Northeast
    travelMonth: 4,
    fcMode: "live", // "live" | "april"
    fcData: null,
    fcWind: { u: 2.5, v: -3.2, speed: 4.1, dir: 215 },
    view: { scale: 1, ox: 0, oy: 0, cw: 1000, ch: 620, dpr: 1 },
  };

  // DOM References
  const container = document.getElementById("canvasContainer");
  const baseCanvas = document.getElementById("baseCanvas");
  const fxCanvas = document.getElementById("fxCanvas");
  const baseCtx = baseCanvas.getContext("2d");
  const fxCtx = fxCanvas.getContext("2d");
  const tooltip = document.getElementById("mapTooltip");
  const searchInput = document.getElementById("countySearch");
  const searchDrop = document.getElementById("searchResults");

  // Color helpers (Soft Nordic x Luminous Coral dark-observatory ramps)
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpRGB(c1, c2, t) {
    const k = Math.max(0, Math.min(1, t));
    return `rgb(${Math.round(lerp(c1[0], c2[0], k))},${Math.round(lerp(c1[1], c2[1], k))},${Math.round(lerp(c1[2], c2[2], k))})`;
  }
  function rampPlume(v01) {
    if (v01 < 0.03) return "#0d1729";
    if (v01 < 0.35) return lerpRGB([17, 32, 58], [62, 108, 158], (v01 - 0.03) / 0.32);
    if (v01 < 0.7) return lerpRGB([62, 108, 158], [238, 132, 146], (v01 - 0.35) / 0.35);
    return lerpRGB([238, 132, 146], [255, 206, 178], (v01 - 0.7) / 0.3);
  }
  function rampTeal(v01) {
    if (v01 < 0.04) return "#0c1627";
    if (v01 < 0.5) return lerpRGB([16, 40, 62], [58, 166, 160], v01 / 0.5);
    return lerpRGB([58, 166, 160], [167, 243, 208], (v01 - 0.5) / 0.5);
  }
  function rampCoral(v01) {
    if (v01 < 0.05) return "#0e1a2e";
    if (v01 < 0.5) return lerpRGB([28, 49, 82], [220, 108, 124], v01 / 0.5);
    return lerpRGB([220, 108, 124], [253, 198, 168], (v01 - 0.5) / 0.5);
  }
  function rampSvi(v01) {
    if (v01 < 0.5) return lerpRGB([46, 86, 136], [106, 152, 190], v01 / 0.5);
    return lerpRGB([106, 152, 190], [236, 112, 128], (v01 - 0.5) / 0.5);
  }

  function countyFillColor(idx) {
    const c = counties[idx];
    if (state.mode === "plume") {
      if (state.plumeCase === "BLOOM_relay") {
        const lat = c[15];
        const band = lat < 33 ? 0 : lat < 38 ? 1 : lat < 42 ? 2 : 3;
        const wkIdx = Math.max(0, Math.min(27, state.relayWeek - 1));
        const tMap = { cupr: 17, quer: 18, betu: 19, aldr: 20, frac: 21, plat: 22 };
        let val = 0;
        if (state.relayTaxon === "all") {
          for (const [tk, ci] of Object.entries(tMap)) {
            const w = ATLAS.waves[tk][band][wkIdx] / 100.0;
            val += (c[ci] / 100.0) * w;
          }
          val = Math.min(1, val / 1.4);
        } else {
          const w = ATLAS.waves[state.relayTaxon][band][wkIdx] / 100.0;
          val = Math.min(1, (c[tMap[state.relayTaxon]] / 100.0) * w * 1.35);
        }
        return rampTeal(val);
      }
      const pArr = PLUME[state.plumeCase].plume;
      return rampPlume((pArr[idx] || 0) / 255.0);
    }

    if (state.mode === "atlas") {
      if (state.atlasLayer === "rx") {
        const rx = c[7];
        if (rx === 0) return "#365a87"; // Already covered
        if (rx === 1) return "#d96b79"; // Update panel (wind + travel)
        if (rx === 2) return "#dba47e"; // Travel-history add-on
        return "#2e3b52"; // Sparse low-exposure
      }
      if (state.atlasLayer === "cross_state") return rampCoral(Math.min(1, c[10] / 90.0));
      if (state.atlasLayer === "blind_days") return rampCoral(Math.min(1, c[13] / 260.0));
      return rampSvi(c[6]);
    }

    // Forecast mode: highlight overall tree pollen canopy + selected county beacon
    return rampTeal(Math.min(1, c[8] / 100.0) * 0.72);
  }

  // Fit map coordinates cleanly inside container
  function resizeCanvases() {
    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(320, rect.width);
    const ch = Math.max(300, rect.height);
    baseCanvas.width = Math.round(cw * dpr);
    baseCanvas.height = Math.round(ch * dpr);
    fxCanvas.width = Math.round(cw * dpr);
    fxCanvas.height = Math.round(ch * dpr);

    // Reserve top KPI strip & bottom HUD margins cleanly
    const padTop = 62;
    const padBot = 122;
    const padSide = 18;
    const availW = Math.max(200, cw - 2 * padSide);
    const availH = Math.max(180, ch - padTop - padBot);
    const sc = Math.min(availW / W, availH / H);
    const ox = (cw - W * sc) / 2;
    const oy = padTop + (availH - H * sc) / 2;
    state.view = { scale: sc, ox, oy, cw, ch, dpr };
    renderBaseMap();
  }

  function renderBaseMap() {
    const { scale, ox, oy, cw, ch, dpr } = state.view;
    baseCtx.save();
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseCtx.clearRect(0, 0, cw, ch);

    baseCtx.translate(ox, oy);
    baseCtx.scale(scale, scale);

    // Subtle continental backdrop glow
    baseCtx.shadowColor = "rgba(124, 196, 250, 0.14)";
    baseCtx.shadowBlur = 18;
    for (let i = 0; i < counties.length; i++) {
      const p = countyPaths2D[i];
      if (!p) continue;
      if (i > 0) baseCtx.shadowBlur = 0;
      baseCtx.fillStyle = countyFillColor(i);
      baseCtx.fill(p);
    }
    baseCtx.shadowBlur = 0;

    // Subtle state borders
    baseCtx.strokeStyle = "rgba(226, 238, 252, 0.22)";
    baseCtx.lineWidth = 0.65 / scale;
    for (const sp of statePaths2D) {
      if (sp) baseCtx.stroke(sp);
    }

    // 17 Commercial Laboratory Zone Borders (in Atlas mode or Forecast mode)
    if ((state.mode === "atlas" && state.showZones) || state.mode === "forecast") {
      baseCtx.strokeStyle = "rgba(124, 196, 250, 0.72)";
      baseCtx.lineWidth = 1.45 / scale;
      for (const zp of Object.values(zonePaths2D)) {
        baseCtx.stroke(zp);
      }
      // Crisp zone labels A1..A17
      baseCtx.font = `600 ${Math.max(8, 10.5 / scale)}px "JetBrains Mono", monospace`;
      baseCtx.textAlign = "center";
      baseCtx.textBaseline = "middle";
      for (const z of ATLAS.zones) {
        const xy = GEO.zone_xy[String(z.zone)];
        if (!xy) continue;
        baseCtx.fillStyle = "rgba(5, 10, 20, 0.75)";
        baseCtx.fillText(`A${z.zone}`, xy[0] + 0.8, xy[1] + 0.8);
        baseCtx.fillStyle = "rgba(235, 244, 255, 0.88)";
        baseCtx.fillText(`A${z.zone}`, xy[0], xy[1]);
      }
    }

    // Highlight selected county
    if (state.selectedIdx >= 0 && countyPaths2D[state.selectedIdx]) {
      baseCtx.strokeStyle = "#ffffff";
      baseCtx.lineWidth = 2.2 / scale;
      baseCtx.stroke(countyPaths2D[state.selectedIdx]);
    }
    // Highlight hovered county
    if (state.hoverIdx >= 0 && state.hoverIdx !== state.selectedIdx && countyPaths2D[state.hoverIdx]) {
      baseCtx.strokeStyle = "rgba(124, 196, 250, 0.9)";
      baseCtx.lineWidth = 1.5 / scale;
      baseCtx.stroke(countyPaths2D[state.hoverIdx]);
    }

    // 42 CDC/NAB rooftop monitoring stations in Plume mode
    if (state.mode === "plume" && state.showStations) {
      for (const st of GEO.stations) {
        const isSel = state.selectedStation && state.selectedStation.fips === st.fips;
        baseCtx.beginPath();
        baseCtx.arc(st.x, st.y, isSel ? 5.2 : 3.2, 0, Math.PI * 2);
        baseCtx.fillStyle = isSel ? "#ffffff" : "#6ee7b7";
        baseCtx.fill();
        baseCtx.strokeStyle = "#050a14";
        baseCtx.lineWidth = 1.1;
        baseCtx.stroke();
      }
    }

    baseCtx.restore();
  }

  // ---------- 60 FPS GPU-Smooth Particle & Arc Overlay Engine ----------
  const NUM_PARTICLES = 1350;
  const particles = [];
  function resetParticle(p) {
    p.x = Math.random() * W;
    p.y = Math.random() * H;
    p.age = Math.floor(Math.random() * 85);
    p.maxAge = 60 + Math.floor(Math.random() * 75);
  }
  for (let i = 0; i < NUM_PARTICLES; i++) {
    const p = { x: 0, y: 0, age: 0, maxAge: 80 };
    resetParticle(p);
    particles.push(p);
  }

  function sampleWind(x, y, caseObj, revSign) {
    const nx = caseObj.nx;
    const ny = caseObj.ny;
    const fx = (x / W) * (nx - 1);
    const fy = (y / H) * (ny - 1);
    const i0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
    const j0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
    const tx = fx - i0;
    const ty = fy - j0;
    const idx00 = j0 * nx + i0;
    const idx10 = idx00 + 1;
    const idx01 = idx00 + nx;
    const idx11 = idx01 + 1;
    const u0 = lerp(caseObj.u[idx00], caseObj.u[idx10], tx);
    const u1 = lerp(caseObj.u[idx01], caseObj.u[idx11], tx);
    const v0 = lerp(caseObj.v[idx00], caseObj.v[idx10], tx);
    const v1 = lerp(caseObj.v[idx01], caseObj.v[idx11], tx);
    return [revSign * lerp(u0, u1, ty) * 0.1, revSign * lerp(v0, v1, ty) * 0.1];
  }

  let animTick = 0;
  let lastRelayStep = 0;

  function drawCurvedArc(ctx, x0, y0, x1, y1, color, lw, phase, glow) {
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const cx = mx - dy * 0.22;
    const cy = my + dx * 0.22 - Math.min(48, dist * 0.12);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    ctx.stroke();

    // Moving glowing pulse dot along curve
    const t = phase % 1;
    const it = 1 - t;
    const px = it * it * x0 + 2 * it * t * cx + t * t * x1;
    const py = it * it * y0 + 2 * it * t * cy + t * t * y1;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2.6, lw * 1.45), 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  function animateFX(now) {
    animTick += 1;
    const { scale, ox, oy, cw, ch, dpr } = state.view;

    // Auto-advance bloom relay timeline smoothly
    if (state.mode === "plume" && state.plumeCase === "BLOOM_relay" && state.relayPlaying) {
      if (now - lastRelayStep > 520) {
        lastRelayStep = now;
        state.relayWeek = state.relayWeek >= 28 ? 1 : state.relayWeek + 1;
        document.getElementById("weekSlider").value = String(state.relayWeek);
        updateWeekLabel();
        renderBaseMap();
      }
    }

    fxCtx.save();
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (state.mode === "plume" && state.plumeCase !== "BLOOM_relay") {
      // Fade previous trails smoothly for silky earth.nullschool streamline look
      fxCtx.globalCompositeOperation = "destination-in";
      fxCtx.fillStyle = "rgba(0, 0, 0, 0.89)";
      fxCtx.fillRect(0, 0, cw, ch);
      fxCtx.globalCompositeOperation = "source-over";

      fxCtx.translate(ox, oy);
      fxCtx.scale(scale, scale);

      const caseObj = PLUME[state.plumeCase];
      const revSign = state.windReversed ? -1 : 1;
      const spdScale = 0.24;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const [u, v] = sampleWind(p.x, p.y, caseObj, revSign);
        const speed = Math.hypot(u, v);
        const nx = p.x + u * spdScale;
        const ny = p.y + v * spdScale;

        if (speed > 0.35 && nx > 15 && nx < W - 15 && ny > 15 && ny < H - 15) {
          fxCtx.beginPath();
          fxCtx.moveTo(p.x, p.y);
          fxCtx.lineTo(nx, ny);
          if (state.windReversed) {
            fxCtx.strokeStyle = speed > 10 ? "rgba(251, 191, 148, 0.85)" : "rgba(124, 196, 250, 0.55)";
          } else {
            fxCtx.strokeStyle = speed > 11 ? "rgba(255, 200, 174, 0.9)" : (speed > 6 ? "rgba(244, 114, 128, 0.78)" : "rgba(124, 196, 250, 0.52)");
          }
          fxCtx.lineWidth = speed > 10 ? 1.55 : 1.05;
          fxCtx.stroke();
        }
        p.x = nx;
        p.y = ny;
        p.age += 1;
        if (p.age > p.maxAge || p.x < 10 || p.x > W - 10 || p.y < 10 || p.y > H - 10) {
          resetParticle(p);
        }
      }
    } else if (state.mode === "atlas") {
      fxCtx.clearRect(0, 0, cw, ch);
      fxCtx.translate(ox, oy);
      fxCtx.scale(scale, scale);

      // Top active travel corridors
      if (state.showCorridors) {
        const topC = ATLAS.corridors.slice(0, 14);
        const maxP = topC[0]?.pae_m || 216;
        topC.forEach((cr, idx) => {
          const p0 = GEO.zone_xy[String(cr.o)];
          const p1 = GEO.zone_xy[String(cr.d)];
          if (!p0 || !p1) return;
          const lw = 0.85 + 2.2 * (cr.pae_m / maxP);
          drawCurvedArc(fxCtx, p0[0], p0[1], p1[0], p1[1], "rgba(244, 167, 174, 0.42)", lw, (animTick * 0.005 + idx * 0.13) % 1, false);
        });
      }

      // Highlight user-selected Spring Travel Simulator arc (Origin -> Destination)
      const oXY = GEO.zone_xy[String(state.origZone)];
      const dXY = GEO.zone_xy[String(state.destZone)];
      if (oXY && dXY && state.origZone !== state.destZone) {
        drawCurvedArc(fxCtx, oXY[0], oXY[1], dXY[0], dXY[1], "#6ee7b7", 2.8, (animTick * 0.011) % 1, true);
        fxCtx.fillStyle = "#6ee7b7";
        fxCtx.beginPath(); fxCtx.arc(oXY[0], oXY[1], 5.2, 0, Math.PI * 2); fxCtx.fill();
        fxCtx.fillStyle = "#f47280";
        fxCtx.beginPath(); fxCtx.arc(dXY[0], dXY[1], 5.8, 0, Math.PI * 2); fxCtx.fill();
      }
    } else if (state.mode === "forecast") {
      fxCtx.clearRect(0, 0, cw, ch);
      fxCtx.translate(ox, oy);
      fxCtx.scale(scale, scale);

      // Live expanding radar beacon + upwind airshed inflow cone around selected county
      const xy = GEO.county_xy[state.selectedIdx];
      if (xy) {
        const rad1 = 12 + ((animTick * 0.7) % 44);
        const alpha1 = Math.max(0, 1 - rad1 / 56);
        fxCtx.beginPath();
        fxCtx.arc(xy[0], xy[1], rad1, 0, Math.PI * 2);
        fxCtx.strokeStyle = `rgba(244, 114, 128, ${alpha1 * 0.85})`;
        fxCtx.lineWidth = 1.8;
        fxCtx.stroke();

        // Upwind 50–300 km advection corridor wedge aligned to live Open-Meteo wind direction
        const w = state.fcWind;
        const mag = Math.max(0.5, Math.hypot(w.u, w.v));
        const ux = -w.u / mag; // upwind direction
        const uy = -w.v / mag;
        const ang = Math.atan2(uy, ux);
        const coneR = 78;
        const grad = fxCtx.createRadialGradient(xy[0], xy[1], 4, xy[0], xy[1], coneR);
        grad.addColorStop(0, "rgba(244, 114, 128, 0.55)");
        grad.addColorStop(1, "rgba(124, 196, 250, 0.0)");
        fxCtx.beginPath();
        fxCtx.moveTo(xy[0], xy[1]);
        fxCtx.arc(xy[0], xy[1], coneR, ang - 0.34, ang + 0.34);
        fxCtx.closePath();
        fxCtx.fillStyle = grad;
        fxCtx.fill();

        // Animated inflow dots streaming from upwind into selected county
        for (let k = 0; k < 14; k++) {
          const frac = 1 - (((animTick * 0.012 + k / 14) % 1));
          const spread = ((k % 5) - 2) * 0.13;
          const r = frac * coneR;
          const px = xy[0] + Math.cos(ang + spread) * r;
          const py = xy[1] + Math.sin(ang + spread) * r;
          fxCtx.beginPath();
          fxCtx.arc(px, py, 2.2, 0, Math.PI * 2);
          fxCtx.fillStyle = `rgba(255, 224, 196, ${0.95 - frac * 0.7})`;
          fxCtx.fill();
        }

        // Core pin
        fxCtx.beginPath();
        fxCtx.arc(xy[0], xy[1], 4.8, 0, Math.PI * 2);
        fxCtx.fillStyle = "#ffffff";
        fxCtx.fill();
        fxCtx.strokeStyle = "#f47280";
        fxCtx.lineWidth = 2.0;
        fxCtx.stroke();
      }
    } else {
      fxCtx.clearRect(0, 0, cw, ch);
    }

    fxCtx.restore();
    requestAnimationFrame(animateFX);
  }

  // ---------- Pointer Hit-Testing (Nearest County & Station) ----------
  function clientToMap(clientX, clientY) {
    const rect = container.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const mx = (sx - state.view.ox) / state.view.scale;
    const my = (sy - state.view.oy) / state.view.scale;
    return { sx, sy, mx, my };
  }

  function hitTestCounty(mx, my) {
    if (mx < 0 || mx > W || my < 0 || my > H) return -1;
    // Exact Path2D hit-test via fast nearest-centroid candidate shortlist (top 18)
    const cands = [];
    for (let i = 0; i < GEO.county_xy.length; i++) {
      const xy = GEO.county_xy[i];
      const d2 = (xy[0] - mx) * (xy[0] - mx) + (xy[1] - my) * (xy[1] - my);
      if (d2 < 3200) cands.push([d2, i]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    baseCtx.save();
    baseCtx.setTransform(1, 0, 0, 1, 0, 0);
    for (let k = 0; k < Math.min(18, cands.length); k++) {
      const idx = cands[k][1];
      const p = countyPaths2D[idx];
      if (p && baseCtx.isPointInPath(p, mx, my)) {
        baseCtx.restore();
        return idx;
      }
    }
    baseCtx.restore();
    return cands.length && cands[0][0] < 160 ? cands[0][1] : -1;
  }

  function hitTestStation(mx, my) {
    if (state.mode !== "plume" || !state.showStations) return null;
    let best = null;
    let bestD2 = 85;
    for (const st of GEO.stations) {
      const d2 = (st.x - mx) * (st.x - mx) + (st.y - my) * (st.y - my);
      if (d2 < bestD2) { bestD2 = d2; best = st; }
    }
    return best;
  }

  container.addEventListener("mousemove", (e) => {
    const { sx, sy, mx, my } = clientToMap(e.clientX, e.clientY);
    const st = hitTestStation(mx, my);
    if (st) {
      tooltip.classList.remove("hidden");
      tooltip.style.left = `${Math.min(state.view.cw - 210, sx + 14)}px`;
      tooltip.style.top = `${Math.max(12, sy - 14)}px`;
      tooltip.innerHTML = `
        <div class="tt-title">NAB Station · ${st.name}</div>
        <div class="tt-row"><span>Transport ρ (vs Local)</span><strong>${st.rho_tr} (${st.rho_loc})</strong></div>
        <div class="tt-row"><span>Modeled &gt;50 km share</span><strong>${st.imp50}%</strong></div>
        ${st.rho22_true ? `<div class="tt-row"><span>2022 True vs 180° Rev</span><strong>${st.rho22_true} vs ${st.rho22_rev}</strong></div>` : ""}
      `;
      return;
    }

    const idx = hitTestCounty(mx, my);
    if (idx !== state.hoverIdx) {
      state.hoverIdx = idx;
      renderBaseMap();
    }
    if (idx >= 0) {
      const c = counties[idx];
      const rxLabels = ["Already covered (0 add)", "Update panel (wind+travel)", "Travel-history add-on", "Low-exposure (0 add)"];
      tooltip.classList.remove("hidden");
      tooltip.style.left = `${Math.min(state.view.cw - 220, sx + 14)}px`;
      tooltip.style.top = `${Math.max(12, sy - 16)}px`;
      tooltip.innerHTML = `
        <div class="tt-title">${c[1]}, ${c[2]}</div>
        <div class="tt-row"><span>Lab Zone</span><strong>A${c[4]} · ${zonesById.get(c[4]).name.split(" ").slice(1).join(" ")}</strong></div>
        <div class="tt-row"><span>Distant (&gt;50 km) / Cross-state</span><strong>${c[9]}% / ${c[10]}%</strong></div>
        <div class="tt-row"><span>Prescription</span><strong>${rxLabels[c[7]]}</strong></div>
      `;
    } else {
      tooltip.classList.add("hidden");
    }
  });

  container.addEventListener("mouseleave", () => {
    tooltip.classList.add("hidden");
    if (state.hoverIdx !== -1) {
      state.hoverIdx = -1;
      renderBaseMap();
    }
  });

  container.addEventListener("click", (e) => {
    const { mx, my } = clientToMap(e.clientX, e.clientY);
    const st = hitTestStation(mx, my);
    if (st) {
      state.selectedStation = st;
      const idx = fipsToIdx.get(st.fips);
      if (idx !== undefined) state.selectedIdx = idx;
      renderBaseMap();
      renderPlumeFocus();
      return;
    }
    const idx = hitTestCounty(mx, my);
    if (idx >= 0) {
      selectCounty(idx);
    }
  });

  function ordinal(n) {
    const k = Math.round(n);
    const j = k % 10;
    const h = k % 100;
    if (j === 1 && h !== 11) return `${k}st`;
    if (j === 2 && h !== 12) return `${k}nd`;
    if (j === 3 && h !== 13) return `${k}rd`;
    return `${k}th`;
  }

  function selectCounty(idx, keepSearchText) {
    state.selectedIdx = idx;
    state.selectedStation = null;
    if (!keepSearchText && searchInput) searchInput.value = "";
    renderBaseMap();
    if (state.mode === "plume") renderPlumeFocus();
    if (state.mode === "atlas") renderAtlasInspector();
    if (state.mode === "forecast") loadForecastForSelected();
  }

  // ---------- Mode 1 Renderers ----------
  function updateWeekLabel() {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul"];
    const w = state.relayWeek;
    const mIdx = Math.min(6, Math.floor((w - 1) / 4.3));
    const phase = ((w - 1) % 4) < 1.3 ? "Early" : (((w - 1) % 4) < 2.7 ? "Mid" : "Late");
    document.getElementById("weekLabel").textContent = `Wk ${w} · ${phase} ${months[mIdx]}`;
  }

  function renderFalsificationBars() {
    const rows = [
      { lbl: "True ERA5 winds", val: 0.771, col: "#f47280", hi: !state.windReversed },
      { lbl: "Low PBL (250 m)", val: 0.778, col: "#6ee7b7", hi: false },
      { lbl: "180° rev. winds", val: 0.725, col: "#fbbf94", hi: state.windReversed },
      { lbl: "Isotropic smooth", val: 0.707, col: "#7cc4fa", hi: false },
      { lbl: "Local-only", val: 0.717, col: "#647894", hi: false },
    ];
    document.getElementById("falsificationBars").innerHTML = rows.map((r) => `
      <div class="mbar-row" style="${r.hi ? "color:#fff;font-weight:700;" : "color:var(--text-dim);"}">
        <span>${r.lbl}</span>
        <div class="mbar-track"><div class="mbar-fill" style="width:${Math.round((r.val - 0.55) / 0.30 * 100)}%;background:${r.col};"></div></div>
        <span class="mbar-val" style="color:${r.col};">${r.val.toFixed(3)}</span>
      </div>
    `).join("");
  }

  function renderPlumeFocus() {
    const el = document.getElementById("plumeFocusBody");
    if (state.selectedStation) {
      const s = state.selectedStation;
      const gain = (s.rho_tr - s.rho_loc).toFixed(3);
      el.innerHTML = `
        <div style="font-family:var(--font-display);font-weight:700;font-size:13.5px;color:#fff;margin-bottom:5px;">CDC/NAB Station: ${s.name}</div>
        <div class="stat-grid-3">
          <div class="stat-box"><div class="sv" style="color:var(--mint)">${s.rho_tr}</div><div class="sl">Transport ρ (+${gain})</div></div>
          <div class="stat-box"><div class="sv" style="color:var(--coral)">${s.imp50}%</div><div class="sl">Modeled &gt;50 km</div></div>
          <div class="stat-box"><div class="sv">${s.cs}%</div><div class="sl">Cross-State Share</div></div>
        </div>
        ${s.rho22_true ? `<p class="tiny-note" style="margin-top:6px;">2022 wind-reversal check: True ERA5 ρ = <strong>${s.rho22_true}</strong> vs. 180° Reversed ρ = <strong>${s.rho22_rev}</strong> (N = ${s.n_days} active days).</p>` : ""}
      `;
      return;
    }
    const c = counties[state.selectedIdx];
    const loc = Math.max(0, 100 - c[9]).toFixed(1);
    const ins = Math.max(0, c[9] - c[10]).toFixed(1);
    el.innerHTML = `
      <div style="font-family:var(--font-display);font-weight:700;font-size:13.5px;color:#fff;margin-bottom:5px;">${c[1]}, ${c[2]} <span class="mono-dim">(${c[3]})</span></div>
      <div class="ring-stack" style="height:18px;">
        <div class="ring-seg" style="width:${loc}%;background:#6ee7b7;" title="Local <=50 km">${Number(loc) >= 14 ? loc + "%" : ""}</div>
        <div class="ring-seg" style="width:${ins}%;background:#7cc4fa;" title="In-state >50 km">${Number(ins) >= 14 ? ins + "%" : ""}</div>
        <div class="ring-seg" style="width:${c[10]}%;background:#f47280;" title="Cross-state">${c[10] >= 14 ? c[10] + "%" : ""}</div>
      </div>
      <div class="ring-legend">
        <span><i style="background:#6ee7b7"></i>Local ${loc}%</span>
        <span><i style="background:#7cc4fa"></i>In-state ${ins}%</span>
        <span><i style="background:#f47280"></i>Cross-state ${c[10]}%</span>
      </div>
      <p class="tiny-note">Population ${(c[5] / 1e3).toFixed(0)}k · Zone A${c[4]} · SVI ${ordinal(c[6] * 100)} percentile.</p>
    `;
  }

  // ---------- Mode 2 Renderers (3,108-County Precision Screening Atlas & Travel Simulator) ----------
  function renderAtlasInspector() {
    const c = counties[state.selectedIdx];
    const z = zonesById.get(c[4]);
    document.getElementById("atlasZoneTag").textContent = `ZONE ${z.name.toUpperCase()} · LABCORP ${z.lc_code} · QUEST ${z.qd_code}`;
    document.getElementById("atlasCountyName").textContent = `${c[1]}, ${c[2]}`;

    const badge = document.getElementById("atlasRxBadge");
    if (c[7] === 0 || c[7] === 3) {
      badge.className = "rx-badge covered";
      badge.textContent = "0 ADDITIONS";
    } else if (c[7] === 1) {
      badge.className = "rx-badge coral";
      badge.textContent = "UPDATE PANEL";
    } else {
      badge.className = "rx-badge peach";
      badge.textContent = "TRAVEL ADD-ON";
    }

    const popStr = c[5] >= 1e6 ? `${(c[5] / 1e6).toFixed(2)}M` : `${(c[5] / 1e3).toFixed(1)}k`;
    document.getElementById("atlasStats").innerHTML = `
      <div class="stat-box"><div class="sv">${popStr}</div><div class="sl">Population</div></div>
      <div class="stat-box"><div class="sv" style="color:var(--coral)">${c[10]}%</div><div class="sl">Cross-State Pollen</div></div>
      <div class="stat-box"><div class="sv" style="color:var(--cyan)">${c[13].toFixed(0)} d</div><div class="sl">Windborne Blind Days</div></div>
    `;

    document.getElementById("atlasCovJump").textContent = `${c[11]}% → ${c[12]}% cov.`;

    const statAdd = c[26] && c[26] !== "None" ? c[26] : "None required (local & upwind forest trees already covered)";
    const travAdd = c[27] && c[27] !== "None" ? c[27] : "None required for inter-regional spring travel";
    const swapStr = c[28] && c[28] !== "None in focal-14" ? `${c[28]} (${z.budget_path})` : z.budget_path;

    document.getElementById("atlasRxBody").innerHTML = `
      <div class="rx-item ${c[26] !== "None" ? "warn" : "mint"}">
        <div class="rxt">Stationary Windborne Resident Additions</div>
        <div class="rxv">${statAdd}</div>
      </div>
      <div class="rx-item ${c[27] !== "None" ? "peach" : "mint"}">
        <div class="rxt">Spring Eastward Traveler Additions</div>
        <div class="rxv">${travAdd}</div>
      </div>
      <div class="rx-item mint">
        <div class="rxt">Budget-Neutral Redundant Slot Swaps</div>
        <div class="rxv">${swapStr}</div>
      </div>
    `;

    // 14-Allergen 3-tier molecular homology grid
    const tierTags = ["GAP", "PR-10", "PROXY", "TESTED"];
    document.getElementById("homologyGrid").innerHTML = ATLAS.allergens.map((al, i) => {
      const t = z.tiers[i];
      return `<div class="hom-pill t${t}"><span>${al.name}</span><span class="htag">${tierTags[t]}</span></div>`;
    }).join("");
  }

  function populateTravelSelectors() {
    const selO = document.getElementById("selOrigZone");
    const selD = document.getElementById("selDestZone");
    const opts = ATLAS.zones.map((z) => `<option value="${z.zone}" title="${z.name} (${z.geo})">${z.name}</option>`).join("");
    selO.innerHTML = opts;
    selD.innerHTML = opts;
    selO.value = String(state.origZone);
    selD.value = String(state.destZone);
    updateTravelSim();
  }

  function updateTravelSim() {
    const oz = zonesById.get(state.origZone);
    const dz = zonesById.get(state.destZone);
    const mo = state.travelMonth;
    const monthNames = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul"];
    const wStart = Math.max(0, Math.floor((mo - 1) * 4.33));
    const wEnd = Math.min(27, Math.ceil(mo * 4.33) - 1);

    // Population-weighted destination latitude band & monthly peak blooming omitted tree families
    const destCounties = counties.filter((c) => c[4] === dz.zone);
    const popSum = destCounties.reduce((s, c) => s + Math.max(1, c[5]), 0);
    const meanLat = destCounties.reduce((s, c) => s + c[15] * Math.max(1, c[5]), 0) / Math.max(1, popSum);
    const band = meanLat < 33 ? 0 : meanLat < 38 ? 1 : meanLat < 42 ? 2 : 3;

    const checks = [
      { key: "betu", name: "Birch (t3)", tierIdx: 0, colIdx: 19 },
      { key: "aldr", name: "Alder (t2)", tierIdx: 1, colIdx: 20 },
      { key: "quer", name: "Oak (t7)", tierIdx: 2, colIdx: 18 },
      { key: "cupr", name: "Mtn Cedar / Cypress (t6)", tierIdx: 3, colIdx: 17 },
      { key: "frac", name: "White Ash / Elm (t15)", tierIdx: 5, colIdx: 21 },
      { key: "plat", name: "Pecan / Walnut (t22)", tierIdx: 6, colIdx: 22 },
    ];

    const omittedActive = [];
    for (const ch of checks) {
      const homeTier = oz.tiers[ch.tierIdx]; // 0 = non-homologous gap, 1 = Fagales PR-10 partial
      if (homeTier >= 2) continue;
      const destLoad = destCounties.reduce((s, c) => s + c[ch.colIdx] * Math.max(1, c[5]), 0) / Math.max(1, popSum);
      let bloomPct = 0;
      for (let wi = wStart; wi <= wEnd; wi++) {
        bloomPct = Math.max(bloomPct, ATLAS.waves[ch.key][band][wi]);
      }
      if (destLoad >= 8 && bloomPct >= 12) {
        omittedActive.push({
          name: ch.name,
          kind: homeTier === 0 ? "Non-homologous gap" : "PR-10 partial (14.9% missed)",
          score: Math.round(Math.min(100, (destLoad * bloomPct) / 45)),
        });
      }
    }

    const corrRec = ATLAS.corridors.find((r) => r.o === oz.zone && r.d === dz.zone);
    const corrNote = corrRec ? `<div class="tiny-note" style="margin-top:5px;">Observed 2019–2022 corridor burden: <strong style="color:var(--coral)">${corrRec.pae_m}M</strong> active exposures (${corrRec.nonhom_m}M non-homologous).</div>` : "";

    const el = document.getElementById("travelResult");
    if (oz.zone === dz.zone) {
      el.innerHTML = `<span style="color:var(--text-dim);">Select two distinct commercial territories to simulate cross-border travel blindspots.</span>`;
    } else if (omittedActive.length === 0) {
      el.innerHTML = `<strong style="color:var(--mint);">Zero Active Tree Blindspots</strong> for ${oz.name} residents visiting ${dz.name} in ${monthNames[mo] || ("Month " + mo)}. Home panel covers active destination tree families.${corrNote}`;
    } else {
      el.innerHTML = `
        <div style="color:#fecdd3;font-weight:700;margin-bottom:5px;">${omittedActive.length} Unscreened Active Tree Taxa (${oz.name} → ${dz.name}, ${monthNames[mo] || ("M" + mo)})</div>
        ${omittedActive.map((a) => `
          <div style="display:flex;justify-content:space-between;margin:3px 0;">
            <span>${a.name}</span>
            <span class="mono-dim" style="color:var(--peach);">${a.kind}</span>
          </div>
        `).join("")}
        ${corrNote}
      `;
    }
  }

  // ---------- Mode 3: Live 7-Day Open-Meteo + PECM2.0 Exposure & AQI Blindspot Engine ----------
  function computePecm2Daily(county, dates, tmaxArr, tminArr, precipArr, windArr, forceApril) {
    const lat = county[15];
    // Latitude-calibrated annual baseline temperature T_PYAAT (deg C) across CONUS
    const tPyaat = Math.max(4.0, Math.min(24.5, 36.2 - 0.68 * lat));
    const taxMeta = ATLAS.pecm2;
    const taxColIdx = { cupr: 17, quer: 18, betu: 19, aldr: 20, frac: 21, plat: 22 };
    const impBoost = 1.0 + 0.55 * (county[9] / 100.0);

    const days = [];
    for (let d = 0; d < dates.length; d++) {
      const dt = new Date(dates[d] + "T12:00:00Z");
      const startYr = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
      const doy = forceApril ? (105 + d) : Math.floor((dt - startYr) / 86400000) + 1;
      const tMean = forceApril ? Math.max(16.5, (tmaxArr[d] + tminArr[d]) / 2 + (tPyaat - 10) * 0.4) : (tmaxArr[d] + tminArr[d]) / 2;
      const precip = forceApril ? Math.min(0.4, precipArr[d]) : precipArr[d];
      const wind = Math.max(2.0, windArr[d]);

      // Meteorological release gate: mild temperature (>5C), low precipitation washout, moderate advective wind
      const tempGate = Math.max(0, Math.min(1, (tMean - 4.0) / 14.0));
      const rainGate = Math.exp(-precip / 3.5);
      const windGate = Math.min(1.25, 0.55 + wind / 14.0);
      const metGate = tempGate * rainGate * windGate;

      const perTax = {};
      let sumRisk = 0;
      for (const [tk, pm] of Object.entries(taxMeta)) {
        const sdoy = pm.sdoy_b + pm.sdoy_m * tPyaat;
        const edoy = Math.max(sdoy + 18, pm.edoy_b + pm.edoy_m * tPyaat);
        const mu = (sdoy + edoy) / 2.0;
        const sigma = Math.max(8.0, (edoy - sdoy) / 3.0);
        const gauss = Math.exp(-0.5 * Math.pow((doy - mu) / sigma, 2));
        const stock = Math.max(4, county[taxColIdx[tk]]) / 100.0;
        const r = Math.min(100, Math.round(100 * gauss * metGate * Math.pow(stock, 0.55) * impBoost));
        perTax[tk] = r;
        sumRisk += r * (tk === "quer" || tk === "cupr" ? 0.34 : 0.24);
      }
      days.push({
        date: forceApril ? `Apr ${15 + d}` : dates[d].slice(5),
        doy,
        tMean: Math.round(tMean),
        precip: Number(precip.toFixed(1)),
        wind: Number(wind.toFixed(1)),
        pollenIdx: Math.min(100, Math.round(sumRisk)),
        perTax,
      });
    }
    return days;
  }

  async function loadForecastForSelected() {
    const c = counties[state.selectedIdx];
    const z = zonesById.get(c[4]);
    const lat = c[15];
    const lon = c[16];
    document.getElementById("fcCountyName").textContent = `${c[1]}, ${c[2]}`;
    document.getElementById("fcMetaCoords").textContent = `${lat.toFixed(2)}°N, ${Math.abs(lon).toFixed(2)}°W`;
    document.getElementById("fcZoneBadge").textContent = `Zone ${z.name}`;

    const pill = document.getElementById("fcLivePill");
    if (state.fcMode === "april") {
      pill.textContent = "APR 15 STRESS";
      pill.className = "live-pill sim";
    } else {
      pill.textContent = "LIVE OPEN-METEO";
      pill.className = "live-pill";
    }

    const banner = document.getElementById("fcBlindspotBanner");
    banner.className = "status-banner calm";
    banner.textContent = "Fetching live 7-day meteorological & US EPA AQI fields from Open-Meteo...";

    try {
      const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant&current=temperature_2m,wind_speed_10m,wind_direction_10m&timezone=auto&forecast_days=7`;
      const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=us_aqi&timezone=auto&forecast_days=7`;
      const [wxRes, aqRes] = await Promise.all([fetch(wxUrl), fetch(aqUrl)]);
      if (!wxRes.ok || !aqRes.ok) throw new Error("API unavailable");
      const wx = await wxRes.json();
      const aq = await aqRes.json();

      // Daily max US EPA AQI across 7 days
      const hourlyAqi = aq.hourly?.us_aqi || [];
      const dailyAqi = [];
      for (let d = 0; d < 7; d++) {
        const sl = hourlyAqi.slice(d * 24, (d + 1) * 24).filter((v) => typeof v === "number");
        dailyAqi.push(sl.length ? Math.round(Math.max(...sl)) : 38);
      }

      // Update live wind vector on map radar
      const wDir = wx.current?.wind_direction_10m ?? 220;
      const wSpd = wx.current?.wind_speed_10m ?? 10;
      const rad = (wDir * Math.PI) / 180;
      state.fcWind = { u: -Math.sin(rad) * wSpd, v: Math.cos(rad) * wSpd, speed: wSpd, dir: wDir };

      const forceApr = state.fcMode === "april";
      const days = computePecm2Daily(
        c,
        wx.daily.time,
        wx.daily.temperature_2m_max,
        wx.daily.temperature_2m_min,
        wx.daily.precipitation_sum,
        wx.daily.wind_speed_10m_max,
        forceApr
      );
      days.forEach((d, i) => { d.aqi = forceApr ? Math.min(62, dailyAqi[i] || 42) : dailyAqi[i]; });
      renderForecastUI(c, z, days, forceApr, false);
    } catch (_err) {
      // Graceful offline fallback using realistic synthetic spring/current weather so UI never breaks
      const today = new Date();
      const dates = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(today.getTime() + i * 86400000);
        return d.toISOString().slice(0, 10);
      });
      const forceApr = state.fcMode === "april";
      const days = computePecm2Daily(c, dates, [19, 21, 22, 18, 20, 23, 21], [9, 10, 11, 8, 9, 12, 10], [0, 0.2, 0, 2.1, 0, 0, 0.1], [14, 18, 22, 11, 15, 20, 16], forceApr);
      days.forEach((d, i) => { d.aqi = [38, 44, 49, 34, 41, 52, 46][i]; });
      renderForecastUI(c, z, days, forceApr, true);
    }
  }

  function renderForecastUI(c, z, days, forceApr, isOffline) {
    const peakDay = days.reduce((a, b) => (b.pollenIdx > a.pollenIdx ? b : a), days[0]);
    const aqiCat = peakDay.aqi >= 101 ? "EPA Alert Active" : (peakDay.aqi >= 51 ? "Moderate (No Alert)" : "Good (No Alert)");
    const polCat = peakDay.pollenIdx >= 65 ? "Extreme Bloom" : (peakDay.pollenIdx >= 35 ? "High Tree Pollen" : (peakDay.pollenIdx >= 12 ? "Moderate" : "Dormant / Low"));

    const banner = document.getElementById("fcBlindspotBanner");
    if (peakDay.pollenIdx >= 35 && peakDay.aqi < 101) {
      banner.className = "status-banner alert";
      banner.innerHTML = `<strong>UNALERTED BIOLOGICAL BLINDSPOT DETECTED</strong> — AirNow chemical AQI stays below 101 (${peakDay.aqi}) while PECM2.0 tree pollen peaks at <strong>${peakDay.pollenIdx}/100</strong> (${peakDay.date}; ${c[9]}% from &gt;50 km).`;
    } else if (peakDay.pollenIdx < 12) {
      banner.className = "status-banner calm";
      banner.innerHTML = `<strong>Off-Peak / Dormant Tree Season</strong> — Live PECM2.0 tree pollen is currently low (${peakDay.pollenIdx}/100) for ${c[1]}. Click <em>Peak Spring Stress-Test (Apr 15)</em> on the HUD to preview spring bloom blindspots.`;
    } else {
      banner.className = "status-banner good";
      banner.innerHTML = `<strong>Active Dispersion Watch</strong> — 7-day PECM2.0 peak ${peakDay.pollenIdx}/100 (${polCat}) alongside US EPA AQI ${peakDay.aqi} on ${peakDay.date}.${isOffline ? " (Offline fallback meteorology)" : ""}`;
    }

    document.getElementById("fcDualGauge").innerHTML = `
      <div class="gauge-box">
        <div class="gl">PEAK-DAY US EPA AQI</div>
        <div class="gv" style="color:${peakDay.aqi >= 101 ? "var(--coral)" : "var(--mint)"}">${peakDay.aqi}</div>
        <div class="gs">${aqiCat} · ${peakDay.date}</div>
      </div>
      <div class="gauge-box">
        <div class="gl">PECM2.0 POLLEN PEAK</div>
        <div class="gv" style="color:${peakDay.pollenIdx >= 35 ? "var(--coral)" : "var(--cyan)"}">${peakDay.pollenIdx}<span style="font-size:12px;color:var(--text-dim)">/100</span></div>
        <div class="gs">${polCat} · ${c[10]}% cross-state</div>
      </div>
    `;

    // Crisp Inline SVG 7-Day True Dual-Axis Chart (Left: Pollen 0–100; Right: US EPA AQI 0–150)
    const cw = 356, ch = 152, pl = 28, pr = 30, pt = 16, pb = 26;
    const iw = cw - pl - pr, ih = ch - pt - pb;
    const bw = iw / 7;
    const yPol = (v) => pt + ih * (1 - Math.min(100, v) / 100);
    const yAqi = (v) => pt + ih * (1 - Math.min(150, v) / 150);

    const aqiPts = days.map((d, i) => `${(pl + (i + 0.5) * bw).toFixed(1)},${yAqi(d.aqi).toFixed(1)}`).join(" ");
    const svg = `
      <svg viewBox="0 0 ${cw} ${ch}" width="100%" height="154" style="display:block;">
        <line x1="${pl}" y1="${yPol(50)}" x2="${cw - pr}" y2="${yPol(50)}" stroke="rgba(148,163,184,0.12)" stroke-width="1" />
        <line x1="${pl}" y1="${yPol(100)}" x2="${cw - pr}" y2="${yPol(100)}" stroke="rgba(148,163,184,0.12)" stroke-width="1" />
        <line x1="${pl}" y1="${yAqi(101)}" x2="${cw - pr}" y2="${yAqi(101)}" stroke="rgba(251,191,36,0.55)" stroke-dasharray="4 3" stroke-width="1" />
        <text x="${cw - pr - 2}" y="${yAqi(101) - 3}" fill="#fbbf24" font-size="8" text-anchor="end" font-family="JetBrains Mono">EPA Alert (101)</text>
        ${days.map((d, i) => {
          const x = pl + i * bw + bw * 0.2;
          const barW = bw * 0.6;
          const y = yPol(d.pollenIdx);
          const h = Math.max(2, pt + ih - y);
          const col = d.pollenIdx >= 50 ? "#f47280" : (d.pollenIdx >= 20 ? "#fbbf94" : "#4e79a7");
          const aqiY = yAqi(d.aqi);
          let lblY = y - 4;
          let lblFill = "#edf3fb";
          if (Math.abs(lblY - aqiY) < 13) {
            if (h >= 16) {
              lblY = Math.abs((y + 11) - aqiY) < 12 ? (pt + ih - 5) : (y + 11);
              lblFill = "#050a14";
            } else {
              lblY = Math.min(pt + ih - 3, aqiY + 13);
            }
          }
          return `
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${col}" fill-opacity="0.82" />
            <text x="${(x + barW / 2).toFixed(1)}" y="${lblY.toFixed(1)}" fill="${lblFill}" font-size="8.2" font-weight="600" text-anchor="middle" font-family="JetBrains Mono">${d.pollenIdx}</text>
            <text x="${(x + barW / 2).toFixed(1)}" y="${ch - 6}" fill="#94a7c2" font-size="8.2" text-anchor="middle" font-family="JetBrains Mono">${d.date}</text>
          `;
        }).join("")}
        <polyline points="${aqiPts}" fill="none" stroke="#6ee7b7" stroke-width="2" />
        ${days.map((d, i) => `<circle cx="${(pl + (i + 0.5) * bw).toFixed(1)}" cy="${yAqi(d.aqi).toFixed(1)}" r="3" fill="#050a14" stroke="#6ee7b7" stroke-width="1.6" />`).join("")}
        <text x="${pl - 4}" y="${pt + 4}" fill="#94a7c2" font-size="7.8" text-anchor="end" font-family="JetBrains Mono">100</text>
        <text x="${pl - 4}" y="${yPol(50) + 3}" fill="#647894" font-size="7.8" text-anchor="end" font-family="JetBrains Mono">50</text>
        <text x="${pl - 4}" y="${pt + ih}" fill="#647894" font-size="7.8" text-anchor="end" font-family="JetBrains Mono">0</text>
        <text x="${cw - pr + 4}" y="${pt + 4}" fill="#6ee7b7" font-size="7.8" text-anchor="start" font-family="JetBrains Mono">150</text>
        <text x="${cw - pr + 4}" y="${yAqi(101) + 3}" fill="#fbbf24" font-size="7.8" text-anchor="start" font-family="JetBrains Mono">101</text>
        <text x="${cw - pr + 4}" y="${pt + ih}" fill="#6ee7b7" font-size="7.8" text-anchor="start" font-family="JetBrains Mono">0</text>
      </svg>
      <div class="ring-legend" style="margin-top:2px;">
        <span><i style="background:#f47280"></i>Pollen Risk (Left 0–100)</span>
        <span><i style="background:#6ee7b7"></i>US EPA AQI (Right 0–150)</span>
      </div>
    `;
    document.getElementById("fcChartWrap").innerHTML = svg;

    // 6-Taxon breakdown cross-linked with commercial panel homology!
    const taxRows = Object.entries(ATLAS.pecm2).map(([tk, pm]) => {
      const score = peakDay.perTax[tk] || 0;
      const tier = z.tiers[pm.tier_idx];
      let flagHtml = `<span class="gap-flag ok">TESTED</span>`;
      if (tier === 2) flagHtml = `<span class="gap-flag ok">PROXY</span>`;
      else if (tier === 1) flagHtml = `<span class="gap-flag pr10">PR-10 GAP</span>`;
      else if (tier === 0) flagHtml = `<span class="gap-flag miss">OMITTED</span>`;
      return `
        <div class="fc-tax-row">
          <span style="color:${tier === 0 && score >= 15 ? "#fecdd3" : "var(--text)"};">${pm.label}</span>
          <div class="mbar-track"><div class="mbar-fill" style="width:${score}%;background:${tier === 0 ? "#f47280" : "#7cc4fa"};"></div></div>
          ${flagHtml}
        </div>
      `;
    }).join("");
    document.getElementById("fcTaxonList").innerHTML = taxRows;
  }

  // ---------- Dynamic Legend Renderer ----------
  function renderLegend() {
    const leg = document.getElementById("mapLegend");
    if (state.mode === "plume") {
      if (state.plumeCase === "BLOOM_relay") {
        leg.innerHTML = `
          <div class="legend-items">
            <span>Normalized bloom intensity:</span>
            <span>0 <span class="grad-swatch" style="background:linear-gradient(90deg,#0c1627,#3aa6a0,#a7f3d0)"></span> Peak</span>
          </div>
          <span>Click any county to inspect its local vs. cross-state airshed</span>
        `;
      } else {
        leg.innerHTML = `
          <div class="legend-items">
            <span>Imported (&gt;50 km) plume:</span>
            <span>Low <span class="grad-swatch" style="background:linear-gradient(90deg,#11203a,#3e6c9e,#ee8492,#ffceb2)"></span> ≥P98</span>
            <span class="legend-item"><i style="background:#6ee7b7;border-radius:50%"></i>42 CDC/NAB stations</span>
          </div>
          <span>Real ERA5 100 m wind vectors · 60 FPS particle advection</span>
        `;
      }
    } else if (state.mode === "atlas") {
      if (state.atlasLayer === "rx") {
        leg.innerHTML = `
          <div class="legend-items">
            <span class="legend-item"><i style="background:#365a87"></i>Covered (1,052 cty · 150.7M)</span>
            <span class="legend-item"><i style="background:#d96b79"></i>Update panel (1,448 cty · 123.0M)</span>
            <span class="legend-item"><i style="background:#dba47e"></i>Travel add-on (582 cty · 55.6M)</span>
            <span class="legend-item"><i style="background:#2e3b52"></i>Low exp. (26)</span>
          </div>
          <span>Click any of 3,108 counties</span>
        `;
      } else if (state.atlasLayer === "cross_state") {
        leg.innerHTML = `
          <div class="legend-items">
            <span>Cross-state pollen share:</span>
            <span>0% <span class="grad-swatch" style="background:linear-gradient(90deg,#1c3152,#dc6c7c,#fdc6a8)"></span> ≥90%</span>
          </div>
          <span>Northeast 63.7% · Midwest 57.2% · South 36.5% · West 15.3%</span>
        `;
      } else if (state.atlasLayer === "blind_days") {
        leg.innerHTML = `
          <div class="legend-items">
            <span>Windborne unscreened days (2019–2022):</span>
            <span>0 d <span class="grad-swatch" style="background:linear-gradient(90deg,#1c3152,#dc6c7c,#fdc6a8)"></span> ≥260 d</span>
          </div>
          <span>Crossing lab borders jumps blind days 17.5-fold (P &lt; 10⁻¹⁶⁴)</span>
        `;
      } else {
        leg.innerHTML = `
          <div class="legend-items">
            <span>CDC Social Vulnerability Index (SVI):</span>
            <span>Affluent Q1 <span class="grad-swatch" style="background:linear-gradient(90deg,#2e5688,#6a98be,#ec7080)"></span> Vulnerable Q4</span>
          </div>
          <span>Medicare serum billing tracks SVI (P = 0.0001), not pollen (P = 0.91)</span>
        `;
      }
    } else {
      leg.innerHTML = `
        <div class="legend-items">
          <span>Canopy pollen stock:</span>
          <span>Low <span class="grad-swatch" style="background:linear-gradient(90deg,#0c1627,#3aa6a0,#a7f3d0)"></span> High</span>
          <span class="legend-item"><i style="background:#f47280;border-radius:50%"></i>Live upwind inflow cone</span>
        </div>
        <span>Click any US county to query live Open-Meteo 7-day forecast</span>
      `;
    }
  }

  // ---------- Mode Switching & Event Wiring ----------
  function setMode(mode) {
    state.mode = mode;
    if (searchInput) searchInput.value = "";
    if (searchDrop) searchDrop.classList.add("hidden");
    document.querySelectorAll(".mode-btn").forEach((b) => {
      const act = b.dataset.mode === mode;
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", String(act));
    });
    document.getElementById("hudPlume").classList.toggle("hidden", mode !== "plume");
    document.getElementById("hudAtlas").classList.toggle("hidden", mode !== "atlas");
    document.getElementById("hudForecast").classList.toggle("hidden", mode !== "forecast");
    document.getElementById("panelPlume").classList.toggle("hidden", mode !== "plume");
    document.getElementById("panelAtlas").classList.toggle("hidden", mode !== "atlas");
    document.getElementById("panelForecast").classList.toggle("hidden", mode !== "forecast");

    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    renderBaseMap();
    renderLegend();
    if (mode === "plume") { renderFalsificationBars(); renderPlumeFocus(); }
    if (mode === "atlas") { renderAtlasInspector(); updateTravelSim(); }
    if (mode === "forecast") { loadForecastForSelected(); }
  }

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });

  // Plume Theater controls
  document.querySelectorAll("[data-plume-case]").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.blur();
      state.plumeCase = btn.dataset.plumeCase;
      document.querySelectorAll("[data-plume-case]").forEach((b) => b.classList.toggle("active", b === btn));
      const isRelay = state.plumeCase === "BLOOM_relay";
      document.getElementById("windToggleRow").classList.toggle("hidden", isRelay);
      document.getElementById("relayControls").classList.toggle("hidden", !isRelay);
      if (isRelay) {
        document.getElementById("plumeTitle").textContent = "Six-Taxon Continental Spring Bloom Relay";
        document.getElementById("plumeDesc").textContent = "Sequential winter-to-late-spring pollen wave sweeping northward across CONUS (+2.3 to +3.6 days per degree latitude), converging during April peak travel.";
      } else {
        const cObj = PLUME[state.plumeCase];
        document.getElementById("plumeTitle").textContent = cObj.label;
        document.getElementById("plumeDesc").textContent = cObj.desc;
      }
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      renderBaseMap();
      renderLegend();
    });
  });

  document.querySelectorAll("[data-wind-dir]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.windReversed = btn.dataset.windDir === "rev";
      document.querySelectorAll("[data-wind-dir]").forEach((b) => b.classList.toggle("active", b === btn));
      const bEl = document.getElementById("windStatusBanner");
      if (state.windReversed) {
        bEl.className = "status-banner alert";
        bEl.innerHTML = "<strong>180° Reversed Wind Falsification Active</strong> — Reversing (−u, −v) collapses median daily skill from 0.771 down to 0.725 (local-only level; joint FE reversed P = 0.20 NS).";
      } else {
        bEl.className = "status-banner good";
        bEl.innerHTML = "<strong>True ERA5 100 m Winds Active</strong> — Median daily ρ = 0.771 across 35 active 2022 sites (31/35 beat 180° reversed winds, Wilcoxon P = 1.4 × 10<sup>−6</sup>).";
      }
      renderFalsificationBars();
    });
  });

  document.getElementById("chkStations").addEventListener("change", (e) => {
    state.showStations = e.target.checked;
    renderBaseMap();
  });

  document.getElementById("btnPlayRelay").addEventListener("click", (e) => {
    state.relayPlaying = !state.relayPlaying;
    e.target.textContent = state.relayPlaying ? "❚❚ Pause" : "▶ Play";
  });

  document.getElementById("weekSlider").addEventListener("input", (e) => {
    state.relayWeek = Number(e.target.value);
    updateWeekLabel();
    renderBaseMap();
  });

  document.getElementById("relayTaxonSelect").addEventListener("change", (e) => {
    state.relayTaxon = e.target.value;
    renderBaseMap();
  });

  // Atlas Mode controls
  document.querySelectorAll("[data-atlas-layer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.atlasLayer = btn.dataset.atlasLayer;
      document.querySelectorAll("[data-atlas-layer]").forEach((b) => b.classList.toggle("active", b === btn));
      renderBaseMap();
      renderLegend();
    });
  });

  document.getElementById("chkCorridors").addEventListener("change", (e) => { state.showCorridors = e.target.checked; });
  document.getElementById("chkZones").addEventListener("change", (e) => { state.showZones = e.target.checked; renderBaseMap(); });

  document.getElementById("selOrigZone").addEventListener("change", (e) => { state.origZone = Number(e.target.value); updateTravelSim(); });
  document.getElementById("selDestZone").addEventListener("change", (e) => { state.destZone = Number(e.target.value); updateTravelSim(); });
  document.getElementById("selTravelMonth").addEventListener("change", (e) => { state.travelMonth = Number(e.target.value); updateTravelSim(); });

  document.querySelectorAll(".preset-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const oIdx = fipsToIdx.get(btn.dataset.orig);
      const dIdx = fipsToIdx.get(btn.dataset.dest);
      if (oIdx !== undefined && dIdx !== undefined) {
        state.origZone = counties[oIdx][4];
        state.destZone = counties[dIdx][4];
        state.travelMonth = Number(btn.dataset.mo);
        document.getElementById("selOrigZone").value = String(state.origZone);
        document.getElementById("selDestZone").value = String(state.destZone);
        document.getElementById("selTravelMonth").value = String(state.travelMonth);
        selectCounty(oIdx);
        updateTravelSim();
      }
    });
  });

  // Forecast Mode controls
  document.querySelectorAll("[data-fc-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.fcMode = btn.dataset.fcMode;
      document.querySelectorAll("[data-fc-mode]").forEach((b) => b.classList.toggle("active", b === btn));
      loadForecastForSelected();
    });
  });

  document.querySelectorAll(".quick-city").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = fipsToIdx.get(btn.dataset.fips);
      if (idx !== undefined) selectCounty(idx);
    });
  });

  // Global County Autocomplete Search (3,108 US counties)
  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    if (q.length < 2) {
      searchDrop.classList.add("hidden");
      return;
    }
    const matches = [];
    for (let i = 0; i < counties.length; i++) {
      const c = counties[i];
      const full = `${c[1]}, ${c[2]}`.toLowerCase();
      if (full.includes(q) || c[0].startsWith(q)) {
        const starts = full.startsWith(q) ? 1 : 0;
        matches.push({ idx: i, c, starts });
      }
    }
    matches.sort((a, b) => (b.starts - a.starts) || (b.c[5] - a.c[5]));
    const topMatches = matches.slice(0, 12);
    if (!topMatches.length) {
      searchDrop.innerHTML = `<div class="search-item"><span class="sub">No matching county found</span></div>`;
    } else {
      searchDrop.innerHTML = topMatches.map((m) => `
        <div class="search-item" data-idx="${m.idx}">
          <span>${m.c[1]}, ${m.c[2]}</span>
          <span class="sub">Zone A${m.c[4]} · ${(m.c[5] / 1e3).toFixed(0)}k</span>
        </div>
      `).join("");
      searchDrop.querySelectorAll(".search-item[data-idx]").forEach((el) => {
        el.addEventListener("click", () => {
          const idx = Number(el.dataset.idx);
          selectCounty(idx, true);
          searchInput.value = `${counties[idx][1]}, ${counties[idx][2]}`;
          searchDrop.classList.add("hidden");
        });
      });
    }
    searchDrop.classList.remove("hidden");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) searchDrop.classList.add("hidden");
  });

  // Boot Observatory
  populateTravelSelectors();
  updateWeekLabel();
  window.addEventListener("resize", resizeCanvases);
  resizeCanvases();
  setMode("plume");
  requestAnimationFrame(animateFX);
})();
