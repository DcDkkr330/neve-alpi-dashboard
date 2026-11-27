(() => {
  const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const fData = (d) => d.getUTCDate() + ' ' + MESI[d.getUTCMonth()];
  const fCm = (v) => v === null || v === undefined ? 'na' : String(Math.round(v * 10) / 10).replace('.', ',') + ' cm';
  const REGIONI = ['Piemonte', 'Lombardia', "Valle d'Aosta"];
  const colReg = (r) => dash.colors[Math.max(0, REGIONI.indexOf(r))];
  const fallito = (box) => { const f = document.createElement('div'); f.className = 'mt-failed'; f.textContent = 'Failed to load'; box.append(f); };
  const tipPos = (t, box, px, py) => {
    const tw = t.node().offsetWidth, th = t.node().offsetHeight;
    t.style('left', Math.max(4, Math.min(px + 14, box.clientWidth - tw - 4)) + 'px')
     .style('top', Math.max(4, py + 14 + th > box.clientHeight ? py - th - 12 : py + 14) + 'px');
  };

  /* Barre: le 15 località con più neve 72h */
  dash.draw('barre', (box) => {
    box.replaceChildren();
    const g = dash.data('classifica');
    if (g.status === 'error') { fallito(box); return; }
    if (g.status !== 'ok') return;
    const rows = window.mtFiltra(g.data).filter((r) => r.h72 !== null && r.h72 > 0 && !r.dubbio_neve).slice(0, 15);
    if (!rows.length) { const p = document.createElement('p'); p.className = 'mt-note'; p.textContent = 'Nessuna località con neve nelle ultime 72 ore'; box.append(p); return; }
    const W = Math.max(280, box.clientWidth);
    const barH = 22, gap = 6;
    const svg = d3.select(box).append('svg').attr('width', '100%');
    const meas = svg.append('g').attr('font-size', 12);
    const lw = Math.min(W * 0.45, d3.max(rows, (r) => { const t = meas.append('text').text(r.localita); const w = t.node().getComputedTextLength(); t.remove(); return w; }) + 8);
    meas.remove();
    const top = 26, H = top + rows.length * (barH + gap) + 4;
    svg.attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    const x = d3.scaleLinear([0, d3.max(rows, (r) => r.h72)], [lw, W - 40]).nice();
    const leg = svg.append('g').attr('font-size', 11).attr('fill', 'var(--color-fg-muted)');
    let lx = 0;
    REGIONI.forEach((r) => { const gg = leg.append('g').attr('transform', `translate(${lx},6)`); gg.append('circle').attr('r', 5).attr('cy', 0).attr('cx', 5).attr('fill', colReg(r)); const t = gg.append('text').attr('x', 14).attr('dy', '0.35em').text(r); lx += 22 + t.node().getComputedTextLength(); });
    const tip = d3.select(box).append('div').attr('class', 'mt-tip').style('display', 'none');
    const row = svg.selectAll('g.r').data(rows).join('g').attr('class', 'r').attr('transform', (r, i) => `translate(0,${top + i * (barH + gap)})`);
    row.append('text').attr('x', lw - 8).attr('y', barH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').attr('font-size', 12).attr('fill', 'var(--color-fg)').text((r) => r.localita);
    row.append('rect').attr('x', lw).attr('y', 0).attr('height', barH).attr('rx', 4).attr('width', (r) => Math.max(2, x(r.h72) - lw)).attr('fill', (r) => colReg(r.regione));
    row.append('text').attr('x', (r) => x(r.h72) + 6).attr('y', barH / 2).attr('dy', '0.35em').attr('font-size', 12).attr('fill', 'var(--color-fg-muted)').style('font-variant-numeric', 'tabular-nums').text((r) => String(Math.round(r.h72)));
    row.style('cursor', 'default')
      .on('mousemove', (ev, r) => {
        tip.style('display', null).html('');
        tip.append('div').attr('class', 'mt-t2').text(r.regione + ' · ' + r.quota + ' m');
        tip.append('div').attr('class', 'mt-t1').text(r.localita);
        const riga = (a, v) => { const d = tip.append('div').attr('class', 'mt-row'); d.append('span').text(a); d.append('b').text(v); };
        riga('Neve ultime 72h', fCm(r.h72)); riga('Neve ultime 24h', fCm(r.h24)); riga('Neve al suolo', fCm(r.hs));
        const [px, py] = d3.pointer(ev, box); tipPos(tip, box, px, py);
      })
      .on('mouseleave', () => tip.style('display', 'none'));
  });

  /* Stazioni scelte per il grafico dell'andamento */
  window.mtSel = window.mtSel || [null, null, null];
  const scelte = () => {
    const g = dash.data('classifica');
    if (g.status !== 'ok') return [];
    const ok = new Set(g.data.filter((r) => r.hs !== null).map((r) => r.regione + '|' + r.codice));
    const def = g.data.filter((r) => r.hs !== null && !r.dubbio_neve).sort((a, b) => b.hs - a.hs).slice(0, 3).map((r) => r.regione + '|' + r.codice);
    return [0, 1, 2].map((i) => {
      const s = window.mtSel[i];
      if (s === '') return null;
      return s && ok.has(s) ? s : (def[i] || null);
    });
  };

  dash.draw('col', (el) => { el.style.background = dash.colors[Number(el.dataset.k) || 0]; });

  dash.draw('sel', (sel) => {
    const g = dash.data('classifica');
    const k = Number(sel.dataset.k) || 0;
    const rows = g.status === 'ok' ? g.data.filter((r) => r.hs !== null).slice().sort((a, b) => String(a.localita).localeCompare(String(b.localita), 'it')) : [];
    const opts = rows.map((r) => new Option(r.localita + ' (' + (r.regione === "Valle d'Aosta" ? 'VdA' : r.regione) + ')', r.regione + '|' + r.codice));
    sel.replaceChildren(...(k > 0 ? [new Option('— nessuna —', '')] : []), ...opts);
    sel.value = scelte()[k] || '';
    sel.onchange = () => { window.mtSel[k] = sel.value; dash.draw('linee'); };
  });

  /* Linee: neve al suolo alle 08:00 nel tempo */
  dash.draw('linee', (box) => {
    box.replaceChildren();
    const g = dash.data('storia');
    if (g.status === 'error') { fallito(box); return; }
    if (g.status !== 'ok') return;
    const chiavi = scelte();
    const serie = chiavi.map((k, i) => k ? { k, i, punti: g.data.filter((r) => r.chiave === k).map((r) => ({ d: new Date(r.data + 'T00:00:00Z'), v: r.hs })).sort((a, b) => a.d - b.d) } : null).filter((s) => s && s.punti.length);
    if (!serie.length) { const p = document.createElement('p'); p.className = 'mt-note'; p.textContent = 'Nessuno storico delle letture: esegui aggiorna_dati.py per scaricarlo dai fogli Google.'; box.append(p); return; }
    serie.forEach((s) => { s.nome = g.data.find((r) => r.chiave === s.k).localita; });
    const W = Math.max(280, box.clientWidth), H = 320;
    const m = { t: 12, r: 16, b: 28, l: 40 };
    const tutti = serie.flatMap((s) => s.punti);
    const x = d3.scaleUtc(d3.extent(tutti, (p) => p.d), [m.l, W - m.r]);
    const y = d3.scaleLinear([Math.min(0, d3.min(tutti, (p) => p.v ?? 0)), Math.max(10, d3.max(tutti, (p) => p.v ?? 0))], [H - m.b, m.t]).nice();
    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    svg.append('g').selectAll('line').data(y.ticks(5)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', (v) => y(v)).attr('y2', (v) => y(v)).attr('stroke', 'var(--cds-chart-grid)');
    svg.append('g').attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').selectAll('text').data(y.ticks(5)).join('text').attr('x', m.l - 6).attr('y', (v) => y(v)).attr('dy', '0.35em').attr('text-anchor', 'end').text((v) => v);
    const nTick = Math.max(2, Math.min(8, Math.floor((W - m.l - m.r) / 70)));
    svg.append('g').attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').selectAll('text').data(x.ticks(nTick)).join('text').attr('x', (d) => x(d)).attr('y', H - 8).attr('text-anchor', 'middle').text(fData);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', 'var(--cds-chart-axis)');
    svg.append('text').attr('x', m.l).attr('y', m.t - 2).attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').text('cm');
    const line = d3.line().defined((p) => p.v !== null).x((p) => x(p.d)).y((p) => y(p.v));
    serie.forEach((s) => {
      svg.append('path').attr('d', line(s.punti)).attr('fill', 'none').attr('stroke', dash.colors[s.i]).attr('stroke-width', 2).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
    });
    const rule = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).attr('stroke', 'var(--cds-chart-reference)').style('display', 'none');
    const dots = svg.append('g');
    const tip = d3.select(box).append('div').attr('class', 'mt-tip').style('display', 'none');
    const giorni = Array.from(new Set(tutti.map((p) => +p.d))).sort((a, b) => a - b);
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [px, py] = d3.pointer(ev, svg.node());
        const t = +x.invert(px);
        const giorno = giorni.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a, giorni[0]);
        const gx = x(new Date(giorno));
        rule.style('display', null).attr('x1', gx).attr('x2', gx);
        const vals = serie.map((s) => ({ s, p: s.punti.find((p) => +p.d === giorno) }));
        dots.selectAll('circle').data(vals.filter((o) => o.p && o.p.v !== null)).join('circle').attr('r', 4).attr('cx', gx).attr('cy', (o) => y(o.p.v)).attr('fill', (o) => dash.colors[o.s.i]).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1.5);
        tip.style('display', null).html('');
        tip.append('div').attr('class', 'mt-t2').text(fData(new Date(giorno)) + ', ore 08:00');
        vals.forEach((o) => { const d = tip.append('div').attr('class', 'mt-row'); const sp = d.append('span'); sp.append('i').style('background', dash.colors[o.s.i]); sp.append('span').text(o.s.nome); d.append('b').text(o.p ? fCm(o.p.v) : 'na'); });
        const [bx, by] = d3.pointer(ev, box); tipPos(tip, box, bx, by);
      })
      .on('mouseleave', () => { rule.style('display', 'none'); dots.selectAll('circle').remove(); tip.style('display', 'none'); });
  });
})();
