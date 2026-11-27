(() => {
  const COLORI = [[0.5, '#eef2f6', '#4a5a6e'], [5, '#cfe6fb', '#0c4f8f'], [15, '#8cc6f5', '#08345f'], [30, '#3d93e6', '#ffffff'], [50, '#1b56c4', '#ffffff'], [Infinity, '#3b1d8f', '#ffffff']];
  const colore = (v) => COLORI.find((c) => v < c[0]);
  const fmt = (v, u) => v === null || v === undefined ? 'na' : String(Math.round(v * 10) / 10).replace('.', ',') + (u || '');
  const segno = (v) => v === null || v === undefined ? 'na' : (v > 0 ? '+' : '') + fmt(v, ' cm');
  const dataIt = (d) => d ? String(d).split('-').reverse().join('/') : '';

  dash.draw('mappa', {
    mount: (box) => {
      const svg = d3.select(box).append('svg').attr('width', '100%');
      const base = svg.append('g');
      const lbl = svg.append('g').attr('pointer-events', 'none');
      const pts = svg.append('g');
      const tip = d3.select(box).append('div').attr('class', 'mt-tip').style('display', 'none');
      const zoomBox = d3.select(box).append('div').attr('class', 'mt-zoom');
      const made = { svg, base, lbl, pts, tip, t: d3.zoomIdentity, fisso: null };
      made.chiudi = () => { made.fisso = null; tip.classed('mt-fisso', false).style('display', 'none'); };
      const zoom = d3.zoom().scaleExtent([1, 14]).on('zoom', (ev) => { made.t = ev.transform; if (made.place) made.place(); made.chiudi(); });
      made.zoom = zoom;
      svg.call(zoom).on('dblclick.zoom', null);
      zoomBox.append('button').attr('type', 'button').attr('aria-label', 'Ingrandisci').text('+').on('click', () => svg.transition().duration(250).call(zoom.scaleBy, 1.8));
      zoomBox.append('button').attr('type', 'button').attr('aria-label', 'Riduci').text('−').on('click', () => svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.8));
      zoomBox.append('button').attr('type', 'button').attr('aria-label', 'Vista intera').text('⤢').on('click', () => svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity));
      svg.on('click.tip', (ev) => { if (!ev.target.closest || !ev.target.closest('g.mt-st')) made.chiudi(); });
      return made;
    },
    update: (box, m) => {
      const g = dash.data('mappa_stazioni');
      const b = dash.data('basemap');
      box.querySelectorAll('.mt-failed').forEach((e) => e.remove());
      if (g.status === 'error' || b.status === 'error') {
        m.base.selectAll('*').remove(); m.pts.selectAll('*').remove(); m.lbl.selectAll('*').remove();
        const f = document.createElement('div'); f.className = 'mt-failed'; f.textContent = 'Failed to load'; box.append(f);
        return;
      }
      const W = Math.max(280, box.clientWidth);
      const H = Math.round(Math.min(Math.max(W * 0.86, 380), 860));
      m.svg.attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
      m.zoom.extent([[0, 0], [W, H]]).translateExtent([[-W * 0.1, -H * 0.1], [W * 1.1, H * 1.1]]);
      const proj = d3.geoMercator().fitExtent([[18, 18], [W - 18, H - 18]], { type: 'MultiPoint', coordinates: [[6.6, 43.98], [10.65, 46.62]] });
      const path = d3.geoPath(proj);

      const giro = (g) => {
        if (!g || !/Polygon/.test(g.type) || d3.geoArea(g) <= 2 * Math.PI) return g;
        const rev = (poly) => poly.map((ring) => ring.slice().reverse());
        return g.type === 'Polygon' ? { ...g, coordinates: rev(g.coordinates) } : { ...g, coordinates: g.coordinates.map(rev) };
      };
      const geo = b.status === 'ok' ? b.data.map((r) => ({ ...r, g: giro(typeof r.geom === 'string' ? JSON.parse(r.geom) : r.geom) })) : [];
      const strato = (s) => geo.filter((r) => r.strato === s);
      const STILI = {
        stato: { fill: '#f6f4ef', stroke: '#9aa3ad', sw: 1 },
        alpi: { fill: 'rgba(120,135,150,.14)', stroke: 'none', sw: 0 },
        lago: { fill: '#b8d3ea', stroke: '#8fb6d9', sw: 0.5 },
        fiume: { fill: 'none', stroke: '#9cc0e0', sw: 0.8 },
        confine_regione: { fill: 'none', stroke: '#a7adb5', sw: 0.8, dash: '3 3' },
      };
      const layers = ['stato', 'alpi', 'lago', 'fiume', 'confine_regione'].flatMap((s) => strato(s).map((r) => ({ ...r, st: STILI[s] })));
      m.base.selectAll('path').data(layers).join('path')
        .attr('d', (r) => path(r.g)).attr('fill', (r) => r.st.fill).attr('stroke', (r) => r.st.stroke)
        .attr('stroke-width', (r) => r.st.sw).attr('stroke-dasharray', (r) => r.st.dash || null)
        .attr('vector-effect', 'non-scaling-stroke').attr('stroke-linejoin', 'round');

      const rif = [...strato('citta'), ...strato('vetta')].map((r) => ({ ...r, xy: proj(r.g.coordinates) }));
      const lg = m.lbl.selectAll('g.mt-rif').data(rif, (r) => r.strato + r.nome).join((e) => {
        const gg = e.append('g').attr('class', 'mt-rif');
        gg.append('path');
        gg.append('text').attr('font-size', 11).attr('dy', '0.35em').attr('x', 7)
          .attr('paint-order', 'stroke').attr('stroke', '#f6f4ef').attr('stroke-width', 3).attr('stroke-linejoin', 'round');
        return gg;
      });
      lg.select('path').attr('d', (r) => r.strato === 'vetta' ? 'M0,-5L4.5,3.5L-4.5,3.5Z' : d3.symbol(d3.symbolSquare, 22)())
        .attr('fill', (r) => r.strato === 'vetta' ? '#7a6a58' : '#5b6470');
      lg.select('text').text((r) => r.nome).attr('fill', (r) => r.strato === 'vetta' ? '#7a6a58' : '#3f4752')
        .attr('font-style', (r) => r.strato === 'vetta' ? 'italic' : null);

      const rows = g.status === 'ok' ? window.mtFiltra(g.data).filter((r) => r.lat !== null) : [];
      const conV = rows.filter((r) => r.h72_mappa !== null).sort((a, z) => a.h72_mappa - z.h72_mappa);
      const senza = window.mtVuote ? rows.filter((r) => r.h72_mappa === null) : [];
      const dati = [...senza.map((r) => ({ ...r, vuota: true })), ...conV].map((r) => ({ ...r, xy0: proj([r.lon, r.lat]) }));

      const showTip = (ev, r, fisso) => {
        if (m.fisso && !fisso) return;
        const t = m.tip; t.style('display', null).classed('mt-fisso', !!fisso).html('');
        m.fisso = fisso ? r.chiave : null;
        if (fisso) t.append('button').attr('type', 'button').attr('class', 'mt-chiudi').attr('aria-label', 'Chiudi').text('×').on('click', (e) => { e.stopPropagation(); m.chiudi(); });
        t.append('div').attr('class', 'mt-t1').text(r.localita);
        t.append('div').attr('class', 'mt-t2').text(r.regione + ' · ' + fmt(r.quota, ' m') + (r.data ? ' · ' + dataIt(r.data) : ''));
        const riga = (a, v) => { const d = t.append('div').attr('class', 'mt-row'); d.append('span').text(a); d.append('b').text(v); };
        riga('Neve ultime 72h', segno(r.h72));
        riga('Neve ultime 24h', segno(r.h24));
        riga('Neve al suolo', fmt(r.hs, ' cm'));
        if (r.h72 !== null && r.h72 < 0) t.append('div').attr('class', 'mt-t2').text('Neve al suolo in calo: sulla mappa 0.');
        if (r.sospetto) t.append('div').attr('class', 'mt-warn').text('Sospetto: ' + r.sospetto);
        if (fisso) {
          const cam = window.mtLinkCam ? window.mtLinkCam(r) : null;
          if (cam) t.node().append(cam);
          else t.append('div').attr('class', 'mt-t2').style('margin', '6px 0 0').text('Nessuna webcam inserita');
        } else if (r.webcam) {
          t.append('div').attr('class', 'mt-t2').style('margin', '4px 0 0').text('Tocca il cerchio per la webcam');
        }
        const [px, py] = d3.pointer(ev, box);
        const tw = t.node().offsetWidth, th = t.node().offsetHeight;
        t.style('left', Math.max(4, Math.min(px + 14, box.clientWidth - tw - 4)) + 'px')
         .style('top', Math.max(4, py + 14 + th > box.clientHeight ? py - th - 12 : py + 14) + 'px');
      };

      const st = m.pts.selectAll('g.mt-st').data(dati, (r) => r.chiave).join((e) => {
        const gg = e.append('g').attr('class', 'mt-st').style('cursor', 'pointer');
        gg.append('circle');
        gg.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em').attr('font-weight', 600).attr('pointer-events', 'none');
        return gg;
      });
      st.order();
      st.on('mouseenter', (ev, r) => showTip(ev, r, false)).on('mousemove', (ev, r) => showTip(ev, r, false))
        .on('mouseleave', () => { if (!m.fisso) m.tip.style('display', 'none'); })
        .on('click', (ev, r) => { ev.stopPropagation(); if (m.fisso === r.chiave) m.chiudi(); else { m.fisso = null; showTip(ev, r, true); } });
      st.select('circle')
        .attr('r', (r) => r.vuota ? 3 : (r.h72_mappa >= 100 ? 12.5 : 10.5))
        .attr('fill', (r) => r.vuota ? 'var(--cds-chart-muted)' : colore(r.h72_mappa)[1])
        .attr('stroke', (r) => r.vuota ? 'none' : r.sospetto ? '#e0731a' : 'rgba(20,40,70,.45)')
        .attr('stroke-width', (r) => r.sospetto ? 2 : 1)
        .attr('stroke-dasharray', (r) => r.sospetto ? '3 2' : null);
      st.select('text').text((r) => r.vuota ? '' : String(r.h72_mappa))
        .attr('font-size', (r) => r.h72_mappa >= 100 ? 10 : 11)
        .attr('fill', (r) => r.vuota ? 'none' : colore(r.h72_mappa)[2]);

      m.place = () => {
        const t = m.t;
        m.base.attr('transform', t.toString());
        lg.attr('transform', (r) => `translate(${t.apply(r.xy)})`);
        lg.select('text').attr('display', t.k >= 1.8 ? null : 'none');
        st.attr('transform', (r) => `translate(${t.apply(r.xy0)})`);
      };
      m.place();
    },
  });
})();
