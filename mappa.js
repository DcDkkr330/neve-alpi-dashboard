(() => {
  // I 6 colori dei cerchi, dal meno al più: [sfondo, numero]
  const COLORI = [['#eef2f6', '#4a5a6e'], ['#cfe6fb', '#0c4f8f'], ['#8cc6f5', '#08345f'], ['#3d93e6', '#ffffff'], ['#1b56c4', '#ffffff'], ['#3b1d8f', '#ffffff']];
  // Raggio del cerchio (in pixel) per le stesse 6 fasce: poca neve = piccolo, tanta neve = grande
  const RAGGI = [7.5, 8.5, 9.5, 10.5, 12, 13.5];
  // Cosa mostra il numero nei cerchi (pulsanti "Nei cerchi", window.mtMisura):
  //   campo = colonna della tabella da leggere; dubbio = campo con il motivo se il valore è sospetto;
  //   soglie = dove cambia il colore (gli stessi 6 colori; la neve al suolo ha valori più grandi, quindi soglie sue)
  const MISURE = {
    h72: { campo: 'h72', dubbio: 'sospetto', soglie: [0.5, 5, 15, 30, 50, Infinity] },
    h24: { campo: 'h24', dubbio: 'sospetto24', soglie: [0.5, 5, 15, 30, 50, Infinity] },
    hs: { campo: 'hs', dubbio: 'sospetto', soglie: [0.5, 30, 70, 120, 200, Infinity] },
  };
  // Testo della legenda per ogni colore: "0", "1–4", ... "50 e oltre"
  const nomeFascia = (soglie, i) => i === 0 ? '0' : i === soglie.length - 1 ? soglie[i - 1] + ' e oltre'
    : (i === 1 ? 1 : soglie[i - 1]) + '–' + (soglie[i] - 1);
  const VERDE = ['#2f9e44', '#ffffff'];   // cerchio verde (tanta neve, poco vento): sfondo e numero
  const fmt = (v, u) => v === null || v === undefined ? 'na' : String(Math.round(v * 10) / 10).replace('.', ',') + (u || '');
  const segno = (v) => v === null || v === undefined ? 'na' : (v > 0 ? '+' : '') + fmt(v, ' cm');
  const dataIt = (d) => d ? String(d).split('-').reverse().join('/') : '';

  // Pericolo valanghe: colori della scala europea (gli stessi del sito AINEVA).
  // Il 5 è a scacchi rosso e nero: lo disegna il motivo (pattern) "mt-v5" creato in mount.
  const V_COLORI = { 1: '#ccff66', 2: '#ffff00', 3: '#ff9900', 4: '#ff0000', 5: 'url(#mt-v5)' };
  const V_NOMI = { 1: 'debole', 2: 'moderato', 3: 'marcato', 4: 'forte', 5: 'molto forte' };
  const V_GRIGIO = '#c3c9d1';   // zona senza grado pubblicato
  const giornoIt = (d) => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: '2-digit', month: '2-digit' });
  const oraIt = (iso) => new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const quotaIt = (q) => q === 'treeline' ? 'il limite del bosco' : 'i ' + q + ' m';

  // Aree di Sole: soglie in % per le ore dalle 9 alle 16 (vedi la funzione fascia più sotto)
  //   sole a tratti: sole tra il 30% e il 59% del tempo (qualche schiarita), qualunque sia il cielo
  //   sole velato: sole almeno 60% del tempo ma cielo sereno sotto il 50% (velature)
  //   sole: sole almeno 60% con cielo sereno almeno 50%
  //   pieno sole: sole almeno 80% e cielo sereno almeno 70% (prima sereno 60: troppo generoso)
  const S_SOGLIE = { tratti: 30, sole: 60, pieno: 80, serenoVelato: 50, serenoPieno: 70 };

  // Fasce di quota: [da quanti metri in su, colore]. Toni neutri (grigio-marrone) per non confondersi
  // con i colori del pericolo valanghe e del sole. Sotto i 500 m resta il colore di sfondo.
  // (la legenda delle fasce non c'è più nella pagina: tolta il 17/12/2026)
  const FASCE = [[500, '#ece7dc'], [1000, '#ddd5c4'], [2000, '#c7bba5'], [3000, '#a99c86']];

  // Vento: colore della freccia secondo la velocità media in km/h (fino a... escluso)
  const W_COLORI = [[10, '#8fb8de'], [20, '#2f7ed8'], [30, '#7b3fc4'], [50, '#d6336c'], [Infinity, '#7a0019']];
  const coloreVento = (v) => W_COLORI.find((c) => v < c[0])[1];
  // Direzione in gradi → punto cardinale (il vento "da" dove arriva: 0 = da nord, 90 = da est...)
  const CARDINALI = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const cardinale = (d) => CARDINALI[Math.round(d / 45) % 8];
  // 2500 → "2.500" (toLocaleString in italiano non mette il punto nei numeri di 4 cifre)
  const migliaia = (q) => String(q).replace(/\B(?=(\d{3})+$)/g, '.');

  dash.draw('mappa', {
    mount: (box) => {
      // Rilievo ombreggiato: un'immagine normale DIETRO al disegno (svg). Dentro il disegno il browser la
      // ridisegnava a ogni movimento (0,8 secondi!); così invece la sposta la scheda grafica, senza scatti.
      const foto = d3.select(box).append('img').attr('class', 'mt-rilievo').attr('alt', '').attr('draggable', 'false')
        .on('load', () => { made.conFoto = true; dash.draw('mappa'); })
        .attr('src', 'data/rilievo.webp?v=2026-12-26a');
      // Rilievo dettagliato attorno alla gita, sopra a quello grande (si carica solo se serve)
      const fotoTraccia = d3.select(box).append('div');   // un'immagine per ogni traccia, create quando servono
      const svg = d3.select(box).append('svg').attr('width', '100%');
      // Motivo a scacchi rosso e nero per il grado 5
      const pat = svg.append('defs').append('pattern').attr('id', 'mt-v5')
        .attr('patternUnits', 'userSpaceOnUse').attr('width', 6).attr('height', 6);
      pat.append('rect').attr('width', 6).attr('height', 6).attr('fill', '#ff0000');
      pat.append('path').attr('d', 'M0,0h3v3h-3zM3,3h3v3h-3z').attr('fill', '#000');
      // Righe gialle oblique per il "sole velato"
      const vel = svg.select('defs').append('pattern').attr('id', 'mt-velato')
        .attr('patternUnits', 'userSpaceOnUse').attr('width', 6).attr('height', 6)
        .attr('patternTransform', 'rotate(45)');
      vel.append('rect').attr('width', 2.5).attr('height', 6).attr('fill', '#e0b400');
      // Puntini grigi radi per il "sole a tratti"
      const tra = svg.select('defs').append('pattern').attr('id', 'mt-tratti')
        .attr('patternUnits', 'userSpaceOnUse').attr('width', 7).attr('height', 7);
      tra.append('circle').attr('cx', 3.5).attr('cy', 3.5).attr('r', 1.3).attr('fill', '#7d8794');
      svg.select('defs').append('clipPath').attr('id', 'mt-sole-clip');   // ritaglio del sole: solo i quadrati con i dati
      // Gli strati si disegnano nell'ordine: sfondo, zone valanghe, aree di sole, nomi, stazioni (le stazioni restano sopra)
      const base = svg.append('g');                                   // stati
      const rilievo = svg.append('g').attr('pointer-events', 'none');  // fasce di quota
      // "multiply" = il colore si moltiplica con quello che c'è sotto, come un acquerello: le ombre delle montagne si vedono
      const zone = svg.append('g').style('mix-blend-mode', 'multiply');
      const acque = svg.append('g').attr('pointer-events', 'none');    // laghi, fiumi e confini (sopra le zone: restano azzurri)
      const sole = svg.append('g').attr('pointer-events', 'none').style('mix-blend-mode', 'multiply');   // il sole non ha riquadro: il mouse passa sotto
      const vento = svg.append('g');
      const lbl = svg.append('g').attr('pointer-events', 'none');
      const toccoTracce = svg.append('g');   // Area cliccabile delle tracce, SOTTO a pin e stazioni che così hanno la precedenza
      const pts = svg.append('g');
      const traccia = svg.append('g').attr('pointer-events', 'none');   // Percorso di una gita
      // Segnaposto delle partenze delle gite: SOPRA le stazioni (dal 17/12/2026). Prima stavano sotto,
      // e una stazione proprio sul parcheggio (es. Ghiacciaio dei Forni) nascondeva il segnaposto.
      // Si vedono solo con la casella "Mostra le partenze" spuntata, quindi quando servono.
      const gite = svg.append('g');
      // Cornice (solo a schermo intero): copre quello che sta fuori dal riquadro, vedi "cornice" in update
      const cornice = svg.append('g').attr('pointer-events', 'none');
      const tip = d3.select(box).append('div').attr('class', 'mt-tip').style('display', 'none');
      const barra = d3.select(box).append('div').attr('class', 'mt-barra-traccia').style('display', 'none');
      const zoomBox = d3.select(box).append('div').attr('class', 'mt-zoom');
      const made = { svg, fotoTraccia, traccia, toccoTracce, barra, tracciaAperta: null, foto, conFoto: false, base, rilievo, acque, zone, sole, vento, lbl, gite, pts, cornice, tip, t: d3.zoomIdentity, fisso: null };
      made.chiudi = () => { made.fisso = null; tip.classed('mt-fisso', false).style('display', 'none'); tip.style('max-height', null).style('overflow-y', null); };
      const zoom = d3.zoom().scaleExtent([1, 14]).on('zoom', (ev) => { made.t = ev.transform; if (made.place) made.place(); made.chiudi(); });
      made.zoom = zoom;
      svg.call(zoom).on('dblclick.zoom', null);
      zoomBox.append('button').attr('type', 'button').attr('aria-label', 'Ingrandisci').text('+').on('click', () => svg.transition().duration(250).call(zoom.scaleBy, 1.8));
      zoomBox.append('button').attr('type', 'button').attr('aria-label', 'Riduci').text('−').on('click', () => svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.8));
      zoomBox.append('button').attr('type', 'button').attr('aria-label', 'Vista intera').text('⤢').on('click', () => svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity));
      // Schermo intero: la classe "mt-piena" fa coprire alla mappa tutta la finestra (stile in index.html);
      // dove si può si chiede anche il vero schermo intero al browser (su iPhone non c'è: resta la finestra piena).
      const bottone = zoomBox.append('button').attr('type', 'button').attr('class', 'mt-btn-piena');
      const ICONE = { apri: 'M1,5V1H5M9,1H13V5M13,9V13H9M5,13H1V9', chiudi: 'M2,2L12,12M12,2L2,12' };
      const icona = bottone.append('svg').attr('width', 14).attr('height', 14).attr('aria-hidden', 'true')
        .append('path').attr('fill', 'none').attr('stroke', 'currentColor').attr('stroke-width', 1.8);
      made.piena = false;
      // Pannello con pulsanti e filtri, solo a schermo intero. Non sono copie: si SPOSTANO quelli della pagina e uscendo
      // tornano al loro posto (lo tiene un commento invisibile), così le scelte fatte valgono dentro e fuori.
      const scena = box.parentNode;
      const lato = document.createElement('aside'), linguetta = document.createElement('button');
      lato.className = 'mt-lato'; lato.setAttribute('aria-label', 'Pulsanti e filtri della mappa');
      linguetta.type = 'button'; linguetta.className = 'mt-linguetta';
      const tendina = (aperta) => {   // conta solo sul telefono: sul PC il pannello è sempre visibile
        scena.classList.toggle('mt-aperta', aperta);
        linguetta.textContent = aperta ? 'Chiudi' : 'Filtri';
        linguetta.setAttribute('aria-expanded', aperta ? 'true' : 'false');
      };
      linguetta.addEventListener('click', () => tendina(!scena.classList.contains('mt-aperta')));
      box.addEventListener('pointerdown', () => tendina(false));   // toccando la mappa la tendina si nasconde
      let ditoX = 0, ditoY = 0;   // ... e anche trascinandola verso destra
      lato.addEventListener('touchstart', (e) => { ditoX = e.touches[0].clientX; ditoY = e.touches[0].clientY; }, { passive: true });
      lato.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - ditoX, dy = Math.abs(e.changedTouches[0].clientY - ditoY);
        if (dx > 60 && dx > 2 * dy) tendina(false);
      }, { passive: true });
      const GRUPPI = [
        ['Sulla mappa', ['.mt-misure', '.mt-mlegend', '.mt-strati', '.mt-sopra']],
        ['Gite', ['.mt-riga-gite', '.mt-filtri-gite']],
        ['Regione e quota', ['.mt-bar']]];
      let spostati = [];
      const pannello = (piena) => {
        if (piena && !spostati.length) {
          GRUPPI.forEach(([titolo, pezzi]) => {
            const h = document.createElement('h3'); h.textContent = titolo; lato.append(h);
            pezzi.forEach((sel) => {
              const el = document.querySelector(sel), posto = document.createComment('qui torna ' + sel);
              el.replaceWith(posto);
              spostati.push([el, posto]);
              if (sel === '.mt-mlegend') {   // la legenda dei cerchi è lunga: si apre solo se serve
                const d = document.createElement('details'), s = document.createElement('summary');
                s.textContent = 'Legenda dei cerchi'; d.append(s, el); lato.append(d);
              } else lato.append(el);
            });
          });
          scena.append(lato, linguetta);
          lato.scrollTop = 0;
        } else if (!piena && spostati.length) {
          spostati.forEach(([el, posto]) => posto.replaceWith(el));
          spostati = [];
          lato.replaceChildren(); lato.remove(); linguetta.remove();
        }
        tendina(false);
      };
      const schermoIntero = (piena) => {
        pannello(piena);
        scena.classList.toggle('mt-piena', piena);
        made.piena = piena;
        box.classList.toggle('mt-piena', piena);
        document.documentElement.classList.toggle('mt-bloccata', piena);   // la pagina sotto non scorre
        bottone.attr('aria-label', piena ? 'Esci dallo schermo intero' : 'Schermo intero').attr('title', piena ? 'Esci dallo schermo intero (Esc)' : 'Schermo intero');
        icona.attr('d', piena ? ICONE.chiudi : ICONE.apri);
      };
      let scorrimento = 0;   // a che punto era la pagina: uscendo si torna lì
      const cambia = (piena) => {
        if (piena) scorrimento = window.scrollY;
        schermoIntero(piena);
        svg.call(zoom.transform, d3.zoomIdentity);   // le dimensioni cambiano: si riparte dalla vista intera
        dash.draw('mappa');
        if (made.tracciaAperta) { made.tPrima = d3.zoomIdentity; made.apriTraccia(made.tracciaAperta); }   // La traccia resta inquadrata
        if (!piena) window.scrollTo(0, scorrimento);
        if (piena && scena.requestFullscreen) scena.requestFullscreen().catch(() => {});   // la scena, non la sola mappa: dentro c'è anche il pannello
        if (!piena && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      };
      schermoIntero(false);
      bottone.on('click', () => cambia(!made.piena));
      // Esc nel vero schermo intero lo gestisce il browser, che poi avvisa con "fullscreenchange"
      document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && made.piena) cambia(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && made.piena) cambia(false); });
      svg.on('click.tip', (ev) => { if (!ev.target.closest || !ev.target.closest('g.mt-st, g.mt-ven, g.mt-gita')) made.chiudi(); });
      return made;
    },
    update: (box, m) => {
      const g = dash.data('mappa_stazioni');
      const b = dash.data('basemap');
      box.querySelectorAll('.mt-failed').forEach((e) => e.remove());
      if (g.status === 'error' || b.status === 'error') {
        m.base.selectAll('*').remove(); m.rilievo.selectAll('*').remove(); m.acque.selectAll('*').remove(); m.zone.selectAll('*').remove(); m.sole.selectAll('*').remove(); m.vento.selectAll('*').remove(); m.gite.selectAll('*').remove(); m.pts.selectAll('*').remove(); m.lbl.selectAll('*').remove();
        const f = document.createElement('div'); f.className = 'mt-failed'; f.textContent = 'Failed to load'; box.append(f);
        return;
      }
      // Riquadro mostrato: a est arriva a Innsbruck (11,39°), a sud il sud del Piemonte, a nord poco sopra
      // l'ultima stazione (Sulzberg, 47,52°). Fino al 26/12/2026 si fermava a 10,94° est e 47,35° nord.
      const RIQUADRO = { ovest: 6.3, est: 11.5, sud: 43.9, nord: 47.58 };
      // L'altezza segue la larghezza: 1,015 = altezza / larghezza del riquadro sulla carta (cambia se cambia RIQUADRO).
      // La larghezza massima (847 px, in index.html) tiene l'altezza entro 860 px.
      const W = Math.max(280, box.clientWidth);
      const H = m.piena ? box.clientHeight : Math.round(W * 1.015);   // a schermo intero: tutta l'altezza
      m.svg.attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
      const proj = d3.geoMercator().fitExtent([[0, 0], [W, H]], { type: 'MultiPoint', coordinates: [[RIQUADRO.ovest, RIQUADRO.sud], [RIQUADRO.est, RIQUADRO.nord]] });
      // Non si trascina mai oltre i bordi del riquadro
      const [xOvest, yNord] = proj([RIQUADRO.ovest, RIQUADRO.nord]), [xEst, ySud] = proj([RIQUADRO.est, RIQUADRO.sud]);
      m.zoom.extent([[0, 0], [W, H]]).translateExtent([[xOvest, yNord], [xEst, ySud]]);
      const path = d3.geoPath(proj);
      // Se cambia la misura della mappa (telefono girato, barra degli indirizzi che sparisce a schermo intero) cambia
      // anche il punto dello schermo in cui cade ogni luogo: si corregge la vista, così al centro resta lo stesso posto.
      const formato = W + 'x' + H, nuovoFormato = m.formato !== formato;
      if (nuovoFormato) {
        const v = m.vista;   // com'era la mappa prima: larghezza, altezza, scala e spostamento della proiezione
        if (v) {
          const s = proj.scale() / v.scala, [dx, dy] = proj.translate();
          const adatta = (t) => {
            const k = t.k / s;
            if (t.k <= 1 || k <= 1) return d3.zoomIdentity;   // si vedeva tutta la mappa: si continua a vederla tutta
            return d3.zoomIdentity.translate(t.x + (W - v.W) / 2 - k * (dx - s * v.dx), t.y + (H - v.H) / 2 - k * (dy - s * v.dy)).scale(k);
          };
          if (m.tPrima) m.tPrima = adatta(m.tPrima);   // anche la vista a cui si torna chiudendo una traccia
          m.svg.call(m.zoom.transform, adatta(m.t));
        }
        const [dx, dy] = proj.translate();
        m.formato = formato; m.vista = { W, H, scala: proj.scale(), dx, dy };
      }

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
        bordo_stato: { fill: 'none', stroke: '#7d8794', sw: 1 },
        confine_regione: { fill: 'none', stroke: '#a7adb5', sw: 0.8, dash: '3 3' },
      };
      // Con le fasce di quota la macchia grigia delle Alpi non serve più (coprirebbe i colori)
      const qd = dash.data('quote');
      const conQuote = qd.status === 'ok' && qd.data.length > 0;
      const disegnaStrati = (gruppo, nomi) => gruppo.selectAll('path')
        .data(nomi.flatMap((s) => strato(s === 'bordo_stato' ? 'stato' : s).map((r) => ({ ...r, st: STILI[s] })))).join('path')
        .attr('d', (r) => path(r.g)).attr('fill', (r) => r.st.fill).attr('stroke', (r) => r.st.stroke)
        .attr('stroke-width', (r) => r.st.sw).attr('stroke-dasharray', (r) => r.st.dash || null)
        .attr('vector-effect', 'non-scaling-stroke').attr('stroke-linejoin', 'round');
      disegnaStrati(m.base, m.conFoto ? [] : conQuote ? ['stato'] : ['stato', 'alpi']);   // con l'immagine lo sfondo resta trasparente
      disegnaStrati(m.acque, ['bordo_stato', 'lago', 'fiume', 'confine_regione']);   // bordo_stato = solo la linea, senza sfondo

      // ---------------- Fasce di quota (rilievo)
      // Come per le Aree di Sole: d3.contours trasforma la griglia delle quote (data/quote.json)
      // in aree "sopra i 500 m", "sopra i 1.000 m"... Le aree si calcolano una volta sola
      // (le montagne non cambiano) e si tengono in m.fasce; a ogni disegno cambia solo la proiezione.
      if (conQuote && !m.fasce) {
        const r = qd.data[0];
        const valori = r.quota.map((v) => v === null ? 0 : v);
        const inGradi = (anello) => anello.map(([x, y]) => [r.lon0 + (x - 0.5) * r.passo, r.lat0 + (y - 0.5) * r.passo]);
        m.fasce = d3.contours().size([r.nx, r.ny]).thresholds(FASCE.map((f) => f[0]))(valori).map((c) => ({
          soglia: c.value,
          g: giro({ type: 'MultiPolygon', coordinates: c.coordinates.map((poligono) => poligono.map(inGradi)) }),
        }));
      }
      m.rilievo.selectAll('path').data(conQuote && !m.conFoto ? m.fasce : [], (a) => a.soglia).join('path')
        .attr('d', (a) => path(a.g))
        .attr('fill', (a) => FASCE.find((f) => f[0] === a.soglia)[1]);

      // ---------------- Rilievo ombreggiato (data/rilievo.webp, creato da strumenti/crea_rilievo.py)
      // Finché l'immagine non è arrivata si vedono le fasce di quota. Ha la stessa proiezione della mappa:
      // basta sapere dove cadono i suoi angoli. Larga 2680 px "veri", si rimpicciolisce con scale().
      const IMMAGINE = { ovest: 6.28, est: 11.52, sud: 43.88, nord: 47.6, larga: 2680 };
      const [ix0, iy0] = proj([IMMAGINE.ovest, IMMAGINE.nord]), ix1 = proj([IMMAGINE.est, IMMAGINE.nord])[0];
      const scalaFoto = (ix1 - ix0) / IMMAGINE.larga;

      // Nomi sulla mappa: ognuno può comparire dall'ingrandimento "zoom" in su (basemap_alpi.json; senza = sempre).
      // Tra questi, scegliNomi() più sotto scrive solo quelli che ci stanno senza sovrapporsi
      const importante = (r) => (r.zoom || 1) <= 1;   // città e vette principali: simbolo e scritta più grandi
      const rif = [...strato('citta'), ...strato('vetta'), ...strato('localita'), ...strato('passo')].map((r) => ({ ...r, xy: proj(r.g.coordinates) }));
      const lg = m.lbl.selectAll('g.mt-rif').data(rif, (r) => r.strato + r.nome).join((e) => {
        const gg = e.append('g').attr('class', 'mt-rif');
        gg.append('path');
        gg.append('text').attr('font-size', (r) => importante(r) ? 11 : 10).attr('dy', '0.35em')
          .attr('paint-order', 'stroke').attr('stroke', '#f6f4ef').attr('stroke-width', 3).attr('stroke-linejoin', 'round');
        return gg;
      });
      // Simboli: triangolo = vetta (più piccolo per le minori), quadrato = città, pallino = località, rombo = passo
      const SIMBOLI = {
        vetta: (r) => importante(r) ? 'M0,-5L4.5,3.5L-4.5,3.5Z' : 'M0,-4L3.5,2.8L-3.5,2.8Z',
        citta: () => d3.symbol(d3.symbolSquare, 22)(),
        localita: () => d3.symbol(d3.symbolCircle, 14)(),
        passo: () => d3.symbol(d3.symbolDiamond, 18)(),
      };
      lg.select('path').attr('d', (r) => SIMBOLI[r.strato](r))
        .attr('fill', (r) => r.strato === 'vetta' ? '#7a6a58' : r.strato === 'passo' ? '#6b5b8a' : r.strato === 'citta' ? '#87909b' : '#5b6470');
      lg.select('text').text((r) => r.nome).attr('fill', (r) => r.strato === 'vetta' ? '#7a6a58' : r.strato === 'citta' ? '#6b7480' : '#4a5360')
        .attr('font-style', (r) => r.strato === 'vetta' ? 'italic' : null);

      const rows = g.status === 'ok' ? window.mtFiltra(g.data).filter((r) => r.lat !== null) : [];
      // Il numero nel cerchio (r.valore) dipende dal pulsante scelto: neve 72h, 24h o al suolo
      const misura = MISURE[window.mtMisura] || MISURE.h72;
      const fasciaNeve = (v) => misura.soglie.findIndex((s) => v < s);   // in quale delle 6 fasce cade il valore (0-5)
      const colore = (v) => COLORI[fasciaNeve(v)];
      const piccola = W < 500;   // mappa stretta (telefono): cerchi più piccoli del 18%, se no coprono tutto
      const raggio = (r) => RAGGI[fasciaNeve(r.valore)] * (piccola ? 0.82 : 1);
      const conValore = rows.map((r) => {
        const v = r[misura.campo];
        return { ...r, valore: v === null || v === undefined ? null : Math.max(0, Math.round(v)), dubbio: r[misura.dubbio] };
      });
      const conV = conValore.filter((r) => r.valore !== null).sort((a, z) => a.valore - z.valore);
      const dati = conV.map(   // le stazioni senza misura non si mostrano mai
        (r) => ({ ...r, xy0: proj([r.lon, r.lat]) }));
      // Quali nomi scrivere a un certo ingrandimento k. In ordine di importanza si prova a mettere ogni nome a destra,
      // a sinistra, sopra o sotto il suo simbolo: se tocca un cerchio o un nome già scritto si prova il posto dopo,
      // e se nessuno è libero non si scrive (ricompare ingrandendo). Dipende solo da k: spostando la mappa non cambia nulla.
      const larghezza = document.createElement('canvas').getContext('2d');
      const PESO = { vetta: 0, citta: 1, localita: 2, passo: 3 };
      // [spostamento x, spostamento y, lato della scritta]. Le vette e le città importanti hanno anche posti un po' più lontani:
      // quasi sempre sono circondate dai cerchi delle stazioni
      const POSTI = [[7, 0, 'start'], [-7, 0, 'end'], [0, -11, 'middle'], [0, 12, 'middle']];
      const POSTI_IN_PIU = [[7, -10, 'start'], [7, 10, 'start'], [-7, -10, 'end'], [-7, 10, 'end'], [0, -17, 'middle'], [0, 18, 'middle'], [14, 0, 'start'], [-14, 0, 'end'],
        [12, -16, 'start'], [12, 16, 'start'], [-12, -16, 'end'], [-12, 16, 'end'], [0, -23, 'middle'], [0, 24, 'middle'], [20, 0, 'start'], [-20, 0, 'end']];
      rif.forEach((r) => {
        larghezza.font = (r.strato === 'vetta' ? 'italic ' : '') + (importante(r) ? 11 : 10) + 'px ' + getComputedStyle(document.body).fontFamily;
        r.largo = larghezza.measureText(r.nome).width;
      });
      const perImportanza = [...rif].sort((a, z) => (a.zoom || 1) - (z.zoom || 1) || PESO[a.strato] - PESO[z.strato]);
      const scegliNomi = (k) => {
        const cerchi = dati.map((r) => { const q = raggio(r) + 1; return [r.xy0[0] * k - q, r.xy0[1] * k - q, r.xy0[0] * k + q, r.xy0[1] * k + q]; });
        const scritti = [];
        const tocca = (a) => (b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
        perImportanza.forEach((r) => {
          r.posto = null;
          if (k < (r.zoom || 1)) return;
          const x = r.xy[0] * k, y = r.xy[1] * k, l = r.largo, simbolo = [x - 4, y - 4, x + 4, y + 4];
          if (!importante(r) && k < 3 && cerchi.some(tocca(simbolo))) return;   // simbolo coperto da un cerchio: il nome confonderebbe
          for (const [dx, dy, ancora] of importante(r) ? [...POSTI, ...POSTI_IN_PIU] : POSTI) {
            const x0 = x + dx - (ancora === 'end' ? l : ancora === 'middle' ? l / 2 : 0);
            const riquadro = [x0 - 1, y + dy - 6, x0 + l + 1, y + dy + 6];
            if (riquadro[0] < 2 || riquadro[2] > W * k - 2 || riquadro[1] < 2 || riquadro[3] > H * k - 2) continue;   // uscirebbe dalla mappa
            if (cerchi.some(tocca(riquadro)) || scritti.some(tocca(riquadro))) continue;
            r.posto = { dx, dy, ancora };
            scritti.push(riquadro, simbolo);
            break;
          }
        });
        lg.attr('display', (r) => r.posto || k >= Math.max(3.5, r.zoom || 1) ? null : 'none');   // da vicino il simbolo resta anche senza nome
        lg.select('text').attr('display', (r) => r.posto ? null : 'none').filter((r) => r.posto)
          .attr('x', (r) => r.posto.dx).attr('y', (r) => r.posto.dy).attr('text-anchor', (r) => r.posto.ancora);
      };
      let kNomi = null;   // ingrandimento per cui i nomi sono già stati scelti
      // La legenda segue il pulsante scelto
      d3.selectAll('.mt-mlegend .mt-fascia').text((d, i) => nomeFascia(misura.soglie, i));

      const showTip = (ev, r, fisso) => {
        if (m.fisso && !fisso) return;
        const t = m.tip; t.style('display', null).classed('mt-fisso', !!fisso).html('');
        m.fisso = fisso ? r.chiave : null;
        if (fisso) t.append('button').attr('type', 'button').attr('class', 'mt-chiudi').attr('aria-label', 'Chiudi').text('×').on('click', (e) => { e.stopPropagation(); m.chiudi(); });
        t.append('div').attr('class', 'mt-t1').text(r.localita);
        t.append('div').attr('class', 'mt-t2').text(r.regione + ' · ' + fmt(r.quota, ' m') + (r.data ? ' · ' + dataIt(r.data) : ''));
        const riga = (a, v) => { const d = t.append('div').attr('class', 'mt-row'); d.append('span').text(a); d.append('b').text(v); };
        riga('Neve ultime 72h', segno(r.h72));
        riga('Neve 72h stimata a 2500 m', r.h2500 === null || r.h2500 === undefined ? '—' : r.h2500 + ' cm');   // "—" = niente stima   // stima, calcolata in index.html (stima2500)
        riga('Neve ultime 24h', segno(r.h24));
        riga('Neve al suolo', fmt(r.hs, ' cm'));
        if (r.raffica_kmh !== null || r.raffica72_kmh !== null) {
          riga('Raffica oggi', fmt(r.raffica_kmh, ' km/h'));
          riga('Raffica max ultime 72h', fmt(r.raffica72_kmh, ' km/h'));
        }
        // Temperature: solo se la stazione ha il termometro (almeno un valore)
        if ([r.tmin, r.tmin72, r.tmax, r.tmax72].some((v) => v !== null && v !== undefined)) {
          riga('Minima oggi', fmt(r.tmin, ' °C'));
          riga('Minima ultime 72h', fmt(r.tmin72, ' °C'));
          riga('Massima oggi', fmt(r.tmax, ' °C'));
          riga('Massima ultime 72h', fmt(r.tmax72, ' °C'));
        }
        if (r.h72 !== null && r.h72 < 0) t.append('div').attr('class', 'mt-t2').text('Neve al suolo in calo: sulla mappa 0.');
        if (r.dubbio) t.append('div').attr('class', 'mt-warn').text('Sospetto: ' + r.dubbio);
        if (fisso) {
          const cam = window.mtLinkCam ? window.mtLinkCam(r) : null;
          if (cam) t.node().append(cam);
          else t.append('div').attr('class', 'mt-t2').style('margin', '6px 0 0').text('Nessuna webcam inserita');
        } else if (r.webcam) {
          t.append('div').attr('class', 'mt-t2').style('margin', '4px 0 0').text('Tocca il cerchio per la webcam');
        }
        posiziona(ev, t);
      };
      // Mette il riquadro vicino al puntatore, senza farlo uscire dalla mappa
      const posiziona = (ev, t) => {
        const [px, py] = d3.pointer(ev, box);
        const tw = t.node().offsetWidth, th = t.node().offsetHeight;
        t.style('left', Math.max(4, Math.min(px + 14, box.clientWidth - tw - 4)) + 'px')
         .style('top', Math.max(4, py + 14 + th > box.clientHeight ? py - th - 12 : py + 14) + 'px');
      };

      // ---------------- Zone del bollettino valanghe
      const vz = dash.data('zone_valanghe');
      const vb = dash.data('valanghe');
      const perZona = new Map(vb.status === 'ok' ? vb.data.map((r) => [r.zona, r]) : []);
      const zoneDati = window.mtStrato === 'valanghe' && vz.status === 'ok'
        ? vz.data.map((z) => ({ ...z, g: giro(z.geom), b: perZona.get(z.zona) || null }))
        : [];

      // Sotto la legenda: per quale giorno vale il bollettino mostrato (AINEVA = zone IT, SLF = CH, Tirolo = AT).
      // Di solito valgono tutti per lo stesso giorno; se no, si scrivono tutti.
      const primaDi = (p) => (vb.status === 'ok' ? vb.data.find((r) => r.zona.startsWith(p)) : null) || null;
      const bollettini = [['AINEVA', primaDi('IT')], ['SLF', primaDi('CH')], ['Tirolo', primaDi('AT')]].filter(([, b]) => b);
      const oggi = new Date().toLocaleDateString('sv');   // 'AAAA-MM-GG' nell'ora del PC/telefono

      // ---------------- Aree di Sole (previsioni Open-Meteo)
      const sd = dash.data('sole');
      const giorniSole = sd.status === 'ok' ? sd.data : [];
      const conSole = window.mtStrato === 'sole' && giorniSole.length > 0;

      // ---------------- Vento (previsioni Open-Meteo)
      const wd = dash.data('vento');
      const giorniVento = wd.status === 'ok' ? wd.data : [];
      const conVento = window.mtStrato === 'vento' && giorniVento.length > 0;

      // Pannelli sopra la mappa (legende e pulsanti): si accende solo quello del layer scelto.
      // Gli altri restano invisibili ma tengono il loro spazio, così la mappa non si sposta.
      const acceso = window.mtStrato === 'valanghe' ? 'valanghe' : conSole ? 'sole' : conVento ? 'vento' : '';
      document.querySelectorAll('.mt-pannello').forEach((el) => el.classList.toggle('spento', el.dataset.per !== acceso));

      // Il giorno scelto vale per sole e vento; ogni pannello ha i pulsanti dei suoi giorni,
      // sempre pieni (anche quando è spento) perché la sua altezza non cambi
      const giorniLayer = conSole ? giorniSole : conVento ? giorniVento : [];
      if (window.mtGiorno >= giorniLayer.length) window.mtGiorno = 0;
      const giornoSole = conSole ? giorniSole[window.mtGiorno] : null;
      const giornoVento = conVento ? giorniVento[window.mtGiorno] : null;

      // Pulsanti dei giorni: "Oggi", "Domani", poi il nome del giorno (es. "sab 05")
      const domani = new Date(Date.now() + 864e5).toLocaleDateString('sv');
      const nomeGiorno = (d) => d === oggi ? 'Oggi' : d === domani ? 'Domani'
        : new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit' });
      [['sole', giorniSole], ['vento', giorniVento]].forEach(([per, giorni]) => {
        d3.selectAll('.mt-giorni[data-per="' + per + '"]').selectAll('button').data(giorni, (r) => r.giorno).join('button')
          .attr('type', 'button').attr('class', 'mt-chip')
          .classed('on', (r, i) => i === window.mtGiorno)
          .attr('aria-pressed', (r, i) => i === window.mtGiorno ? 'true' : 'false')
          .text((r) => nomeGiorno(r.giorno))
          .on('click', (ev, r) => { window.mtGiorno = giorni.indexOf(r); dash.draw('mappa'); });
      });
      const calcolata = (r) => 'previsione per ' + giornoIt(r.giorno) + ', calcolata il ' + dataIt(r.letto_il.slice(0, 10)) + ' alle ' + r.letto_il.slice(11);
      // testo sempre presente (anche a pannello spento), per la stessa ragione dei pulsanti
      const giornoDi = (giorni) => giorni[Math.min(window.mtGiorno, giorni.length - 1)] || null;
      document.querySelectorAll('.mt-sdata').forEach((el) => { const g = giornoDi(giorniSole); el.textContent = g ? calcolata(g) : ''; });
      document.querySelectorAll('.mt-wdata').forEach((el) => { const g = giornoDi(giorniVento); el.textContent = g ? calcolata(g) : ''; });

      // Ogni punto della griglia riceve una fascia, combinando due dati delle ore 9-16:
      //   sole   = % del tempo con il sole che arriva a terra
      //   sereno = 100 - % di cielo coperto (conta anche le velature, che lasciano passare il sole)
      // 0 = niente, -1 = sole a tratti, 1 = sole velato, 2 = sole, 3 = pieno sole (soglie in S_SOGLIE, in cima al file).
      // Un sole.json vecchio, senza "sole", si colora come prima: solo con il cielo sereno.
      const fascia = (sole, sereno) => {
        if (sole === null || sereno === null || sole < S_SOGLIE.tratti) return 0;
        if (sole < S_SOGLIE.sole) return -1;
        if (sereno < S_SOGLIE.serenoVelato) return 1;
        return sole >= S_SOGLIE.pieno && sereno >= S_SOGLIE.serenoPieno ? 3 : 2;
      };
      // Dalla griglia alle aree: d3.contours traccia il confine delle zone (come le curve di livello
      // di una cartina). Per ogni area si fa una griglia di 1 (il punto è dentro) e 0 (è fuori).
      // Le curve sono in "unità di griglia": le convertiamo in longitudine e latitudine.
      let aree = [];
      const ritaglio = [];
      if (giornoSole) {
        const r = giornoSole;
        // In Tirolo si chiedono solo i quadrati con una stazione o la partenza di una gita: gli altri valgono null. Per disegnare fino al bordo
        // del quadrato, ai null si dà il valore del quadrato buono più vicino e poi si ritaglia (soleClip, sotto).
        const buoni = r.sereno.map((v, i) => v === null ? -1 : i).filter((i) => i >= 0);
        const vicino = (i) => d3.least(buoni, (j) => (j % r.nx - i % r.nx) ** 2 + (Math.floor(j / r.nx) - Math.floor(i / r.nx)) ** 2);
        const fasce = r.sereno.map((v, i) => { const j = v === null ? vicino(i) : i; return j === undefined ? 0 : fascia(r.sole ? r.sole[j] : r.sereno[j], r.sereno[j]); });
        // Rettangoli del ritaglio: per ogni riga i tratti di quadrati con i dati, uno accanto all'altro
        for (let y = 0; y < r.ny; y++) {
          for (let x = 0; x < r.nx; x++) {
            if (r.sereno[y * r.nx + x] === null) continue;
            const da = x;
            while (x + 1 < r.nx && r.sereno[y * r.nx + x + 1] !== null) x++;
            const [x0, y0] = proj([r.lon0 + (da - 0.5) * r.passo, r.lat0 + (y + 0.5) * r.passo]);
            const [x1, y1] = proj([r.lon0 + (x + 0.5) * r.passo, r.lat0 + (y - 0.5) * r.passo]);
            ritaglio.push([x0, y0 - 0.2, x1 - x0, y1 - y0 + 0.4]);   // 0,2 px in più: niente fessure tra le righe
          }
        }
        const inGradi = (anello) => anello.map(([x, y]) => [r.lon0 + (x - 0.5) * r.passo, r.lat0 + (y - 0.5) * r.passo]);
        const area = (nome, dentro) => {
          const c = d3.contours().size([r.nx, r.ny]).thresholds([0.5])(fasce.map((f) => dentro(f) ? 1 : 0))[0];
          return { nome, g: giro({ type: 'MultiPolygon', coordinates: c.coordinates.map((poligono) => poligono.map(inGradi)) }) };
        };
        aree = [area('tratti', (f) => f === -1), area('velato', (f) => f === 1), area('sole', (f) => f >= 2), area('pieno', (f) => f === 3)];
      }
      const S_STILE = {   // fill-opacity = trasparenza: 1 = colore pieno, 0 = invisibile
        tratti: { fill: 'url(#mt-tratti)', op: 0.8, stroke: 'none' },
        velato: { fill: 'url(#mt-velato)', op: 0.6, stroke: 'none' },
        sole: { fill: '#ffe680', op: 0.35, stroke: 'none' },
        pieno: { fill: '#ffc400', op: 0.35, stroke: '#d9a300' },
      };
      m.svg.select('#mt-sole-clip').selectAll('rect').data(ritaglio).join('rect')
        .attr('x', (d) => d[0]).attr('y', (d) => d[1]).attr('width', (d) => d[2]).attr('height', (d) => d[3]);
      m.sole.selectAll('path').data(aree, (a) => a.nome).join('path')
        .attr('clip-path', 'url(#mt-sole-clip)')
        .attr('d', (a) => path(a.g))
        .attr('fill', (a) => S_STILE[a.nome].fill)
        .attr('fill-opacity', (a) => S_STILE[a.nome].op)
        .attr('stroke', (a) => S_STILE[a.nome].stroke).attr('stroke-width', 0.8)
        .attr('vector-effect', 'non-scaling-stroke').attr('stroke-linejoin', 'round');
      document.querySelectorAll('.mt-vdata').forEach((el) => {
        const per = (b) => giornoIt(b.data) + (b.data < oggi ? ' (non aggiornato)' : '');
        const stessoGiorno = new Set(bollettini.map(([, b]) => b.data)).size === 1;
        el.textContent = !bollettini.length ? 'nessun bollettino disponibile'
          : stessoGiorno ? 'bollettino per ' + per(bollettini[0][1])
            : 'bollettino ' + bollettini.map(([nome, b]) => nome + ' per ' + per(b)).join(', ');
      });

      const showZona = (ev, z, fisso) => {
        if (m.fisso && !fisso) return;
        const t = m.tip; t.style('display', null).classed('mt-fisso', !!fisso).html('');
        m.fisso = fisso ? 'zona ' + z.zona : null;
        if (fisso) t.append('button').attr('type', 'button').attr('class', 'mt-chiudi').attr('aria-label', 'Chiudi').text('×').on('click', (e) => { e.stopPropagation(); m.chiudi(); });
        t.append('div').attr('class', 'mt-t1').text(z.nome);
        t.append('div').attr('class', 'mt-t2').text(z.regione + ' · zona ' + z.zona);
        const riga = (a, g) => {
          const d = t.append('div').attr('class', 'mt-row'); d.append('span').text(a);
          const v = d.append('b'); v.append('i').style('background', g === 5 ? '#ff0000' : V_COLORI[g]).style('outline', '1px solid rgba(0,0,0,.25)');
          v.append('span').text(g + ' – ' + V_NOMI[g]);
        };
        const b = z.b;
        if (!b && z.zona.startsWith('AT-08')) {   // Vorarlberg: i suoi dati non hanno una licenza aperta
          t.append('div').attr('class', 'mt-t2').text('Il grado di questa zona non è riportato qui: guarda il bollettino ufficiale del Vorarlberg.');
        } else if (!b) {
          t.append('div').attr('class', 'mt-t2').text('Grado di pericolo non pubblicato: la regione pubblica solo note sul blog del bollettino, oppure non c\'è bollettino oggi.');
        } else {
          riga('Pericolo', b.grado);
          if (b.quota) {
            riga('Sopra ' + quotaIt(b.quota), b.sopra);
            riga('Sotto ' + quotaIt(b.quota), b.sotto);
          }
          if (b.variabile) t.append('div').attr('class', 'mt-t2').text('Il grado cambia nel corso della giornata: indicato il più alto.');
          t.append('div').attr('class', 'mt-t2').style('margin', '4px 0 0').text('Bollettino per ' + giornoIt(b.data) + ', pubblicato il ' + oraIt(b.pubblicato));
        }
        if (fisso) {
          // Il link dipende dall'inizio del codice della zona: ogni servizio ha il suo bollettino
          const [testoLink, indirizzo] = z.zona.startsWith('CH') ? ['Apri il bollettino SLF', 'https://www.slf.ch/it/bollettino-valanghe-e-situazione-nivologica/']
            : z.zona.startsWith('AT-07') ? ['Apri il bollettino del Tirolo', 'https://valanghe.report/bulletin/latest']
              : z.zona.startsWith('AT-08') ? ['Apri il bollettino del Vorarlberg', 'https://warnung.vorarlberg.at/vtgdb/dist/index.html#//lwd_lagebericht_en.html']
                : ['Apri il bollettino AINEVA', 'https://bollettini.aineva.it/bulletin/latest'];
          const a = t.append('a').attr('class', 'mt-cam')
            .attr('href', indirizzo)
            .attr('target', '_blank').attr('rel', 'noopener noreferrer').text(testoLink);
          a.on('click', (e) => e.stopPropagation());
        } else {
          t.append('div').attr('class', 'mt-t2').style('margin', '4px 0 0').text('Tocca la zona per il link al bollettino');
        }
        posiziona(ev, t);
      };

      const zp = m.zone.selectAll('path').data(zoneDati, (z) => z.zona).join('path')
        .attr('d', (z) => path(z.g))
        .attr('fill', (z) => z.b ? V_COLORI[z.b.grado] : V_GRIGIO)
        .attr('fill-opacity', (z) => z.b ? 0.5 : 0.3)
        .attr('stroke', 'rgba(45,52,64,.6)').attr('stroke-width', 0.8)
        .attr('vector-effect', 'non-scaling-stroke').attr('stroke-linejoin', 'round')
        .style('cursor', 'pointer');
      zp.on('mouseenter', (ev, z) => showZona(ev, z, false)).on('mousemove', (ev, z) => showZona(ev, z, false))
        .on('mouseleave', () => { if (!m.fisso) m.tip.style('display', 'none'); })
        .on('click', (ev, z) => { ev.stopPropagation(); if (m.fisso === 'zona ' + z.zona) m.chiudi(); else { m.fisso = null; showZona(ev, z, true); } });

      // ---------------- Frecce del vento alla quota scelta
      // Ogni punto della griglia diventa una freccia: punta VERSO dove va il vento (il vento "da nord"
      // ha la freccia verso il basso) e ha il colore della velocità media dalle 9 alle 16.
      const quota = window.mtQuotaVento;
      const frecce = [];
      if (giornoVento) {
        const r = giornoVento;
        r[`v${quota}`].forEach((v, i) => {
          if (v === null) return;
          const lon = r.lon0 + (i % r.nx) * r.passo, lat = r.lat0 + Math.floor(i / r.nx) * r.passo;
          frecce.push({ i, v, d: r[`d${quota}`][i], lon, lat, xy: proj([lon, lat]), gx: i % r.nx, gy: Math.floor(i / r.nx) });
        });
      }
      const showVento = (ev, f, fisso) => {
        if (m.fisso && !fisso) return;
        const r = giornoVento;
        const t = m.tip; t.style('display', null).classed('mt-fisso', !!fisso).html('');
        m.fisso = fisso ? 'vento ' + f.i : null;
        if (fisso) t.append('button').attr('type', 'button').attr('class', 'mt-chiudi').attr('aria-label', 'Chiudi').text('×').on('click', (e) => { e.stopPropagation(); m.chiudi(); });
        t.append('div').attr('class', 'mt-t1').text('Vento medio dalle 9 alle 16');
        t.append('div').attr('class', 'mt-t2').text(giornoIt(r.giorno) + ' · punto ' + fmt(f.lat) + '°N ' + fmt(f.lon) + '°E');
        const riga = (a, v, d, scelta) => {
          const el = t.append('div').attr('class', 'mt-row');
          el.append('span').text(a);
          const b = el.append('b');
          if (v === null) { b.text('na'); return; }
          if (scelta) b.append('i').style('background', coloreVento(v));
          b.append('span').text(v + ' km/h da ' + cardinale(d));
        };
        r.quote.forEach((q) => riga('a ' + migliaia(q) + ' m', r[`v${q}`][f.i], r[`d${q}`][f.i], q === quota));
        // "Al suolo": a 10 m dal terreno del modello, che è più liscio e più basso delle montagne vere
        t.append('div').attr('class', 'mt-t2').style('margin', '6px 0 2px').text('Al suolo (terreno del modello, non la quota reale):');
        riga('Vento medio al suolo', r.suolo_v[f.i], r.suolo_d[f.i], false);
        const raff = r.suolo_raff[f.i];
        const el = t.append('div').attr('class', 'mt-row');
        el.append('span').text('Raffiche al suolo fino a');
        el.append('b').text(raff === null ? 'na' : raff + ' km/h');
        t.append('div').attr('class', 'mt-t2').style('margin', '4px 0 0').text('In quota le raffiche non sono previste dal modello.');
        posiziona(ev, t);
      };
      const fr = m.vento.selectAll('g.mt-ven').data(frecce, (f) => f.i).join((e) => {
        const gg = e.append('g').attr('class', 'mt-ven').style('cursor', 'pointer');
        gg.append('circle').attr('r', 11).attr('fill', 'transparent');   // area più grande per il mouse e il dito
        // Freccia disegnata verso l'alto (nord); poi la si ruota. Il bordo bianco la fa leggere su ogni sfondo.
        gg.append('path').attr('class', 'mt-ven-alone').attr('d', 'M0,9V-6M-4.5,-2L0,-9L4.5,-2')
          .attr('fill', 'none').attr('stroke', '#fff').attr('stroke-width', 4.5).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
        gg.append('path').attr('class', 'mt-ven-freccia').attr('d', 'M0,9V-6M-4.5,-2L0,-9L4.5,-2')
          .attr('fill', 'none').attr('stroke-width', 2.2).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
        return gg;
      });
      // La direzione dice da dove ARRIVA il vento: per far puntare la freccia dove VA si aggiungono 180°
      fr.selectAll('path').attr('transform', (f) => `rotate(${f.d + 180})`);
      fr.select('.mt-ven-freccia').attr('stroke', (f) => coloreVento(f.v));
      fr.on('mouseenter', (ev, f) => showVento(ev, f, false)).on('mousemove', (ev, f) => showVento(ev, f, false))
        .on('mouseleave', () => { if (!m.fisso) m.tip.style('display', 'none'); })
        .on('click', (ev, f) => { ev.stopPropagation(); if (m.fisso === 'vento ' + f.i) m.chiudi(); else { m.fisso = null; showVento(ev, f, true); } });
      document.querySelectorAll('.mt-quote .mt-chip').forEach((b) => {
        const on = Number(b.dataset.quota) === quota; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });

      // ---------------- Partenze delle gite di scialpinismo (Camptocamp)
      // Più gite partono spesso dallo stesso parcheggio: un solo segnaposto per punto di partenza,
      // e nel riquadro l'elenco delle gite che partono da lì.
      const gd = dash.data('gite');
      const perPunto = new Map();
      if (window.mtMostraGite && gd.status === 'ok') {
        window.mtFiltraGite(gd.data).filter((r) => r.lat !== null).forEach((r) => {
          const chiave = r.lat.toFixed(4) + ',' + r.lon.toFixed(4);
          if (!perPunto.has(chiave)) perPunto.set(chiave, { chiave, lat: r.lat, lon: r.lon, partenza: r.partenza, gite: [], xy: proj([r.lon, r.lat]) });
          perPunto.get(chiave).gite.push(r);
        });
      }
      const punti = [...perPunto.values()].sort((a, z) => z.lat - a.lat);   // da nord a sud: quelli più a sud stanno sopra
      const MAX_ELENCO = 12;   // oltre, il riquadro diventerebbe troppo lungo
      // Di chi è la traccia: in piccolo, ma obbligatorio per le licenze
      const firmaTraccia = (dove, tr) => dove.append('div').attr('class', 'mt-autore').text(tr.autore ? 'Traccia di ' + tr.autore + ' · ' : 'Traccia dell’itinerario · ')
        .node().append(window.mtLinkEsterno(tr.url, new URL(tr.url).hostname.replace('www.', '')), ' · ', window.mtLinkEsterno(tr.url_licenza, tr.licenza));
      // Col dito non si può "passare sopra" al voto: toccandolo, la stessa nota (title) si apre sotto la gita.
      // Un altro tocco la chiude; se ne tiene aperta una sola alla volta.
      const notaAlTocco = (voto) => {
        const t = m.tip.node();
        voto.classList.add('mt-voto-tocco');
        voto.setAttribute('role', 'button'); voto.tabIndex = 0; voto.setAttribute('aria-expanded', 'false');
        const cambia = (e) => {
          e.stopPropagation();
          const eraAperta = voto.getAttribute('aria-expanded') === 'true';
          t.querySelectorAll('.mt-nota-voto').forEach((n) => n.remove());
          t.querySelectorAll('.mt-voto-tocco').forEach((v) => v.setAttribute('aria-expanded', 'false'));
          if (eraAperta) return;
          voto.setAttribute('aria-expanded', 'true');
          const nota = document.createElement('div');
          nota.className = 'mt-nota-voto'; nota.textContent = voto.title;
          voto.after(nota);
          // Il riquadro è cresciuto: se non sta più nella mappa sale (e se è troppo alto scorre, vedi showGita)
          t.style.top = Math.max(4, Math.min(t.offsetTop, box.clientHeight - t.offsetHeight - 4)) + 'px';
          // Si scorre quanto basta per leggere la nota, ma senza far sparire in alto il nome della gita
          const r = t.getBoundingClientRect(), sotto = nota.getBoundingClientRect().bottom - r.bottom + 8;
          if (sotto > 0) t.scrollTop += Math.min(sotto, voto.closest('li').getBoundingClientRect().top - r.top - 6);
        };
        voto.addEventListener('click', cambia);
        voto.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cambia(e); } });
      };
      const showGita = (ev, p, fisso) => {
        if (m.fisso && !fisso) return;
        const t = m.tip; t.style('display', null).classed('mt-fisso', !!fisso).html('');
        // Con tante gite l'elenco è più alto della mappa: da fissato scorre, se no il fondo resterebbe tagliato
        t.style('max-height', fisso ? (H - 18) + 'px' : null).style('overflow-y', fisso ? 'auto' : null);
        m.fisso = fisso ? 'gita ' + p.chiave : null;
        if (fisso) t.append('button').attr('type', 'button').attr('class', 'mt-chiudi').attr('aria-label', 'Chiudi').text('×').on('click', (e) => { e.stopPropagation(); m.chiudi(); });
        t.append('div').attr('class', 'mt-t1').text('Partenza: ' + (p.partenza || 'senza nome'));
        // Tempo in auto: tutte le gite di questo punto partono dallo stesso posto, basta la prima
        const auto = window.mtTempoAuto(p.gite[0]);
        if (auto) t.append('div').attr('class', 'mt-t2').text('In auto: ' + window.mtFmtOre(auto.lissone) + ' da Lissone · ' + window.mtFmtOre(auto.milano) + ' da Milano · ' + window.mtFmtOre(auto.zurigo) + ' da Zurigo');
        if (auto) t.append('div').attr('class', 'mt-t2').text('⚠️ Verificare chiusura strade');
        t.append('div').attr('class', 'mt-t2').text((p.gite.length === 1 ? '1 gita di scialpinismo' : p.gite.length + ' gite di scialpinismo')
          + ' · voto Equilibrato per domani' + (fisso ? ' (tocca il voto per le note)' : ''));
        const ul = t.append('ul').attr('class', 'mt-elenco');
        p.gite.slice().sort((a, z) => (a.disl ?? 0) - (z.disl ?? 0)).slice(0, MAX_ELENCO).forEach((r) => {
          const li = ul.append('li');
          const dati = [r.disl !== null ? r.disl + ' m' : null, r.espo || null, r.diff || null].filter(Boolean).join(' · ');
          // da fissato il nome diventa un link alla pagina della gita su Camptocamp
          if (fisso) li.node().append(window.mtLinkEsterno(window.mtLinkGita(r), r.nome));
          else li.append('span').text(r.nome);
          if (dati) li.append('span').attr('class', 'mt-t2').text(' — ' + dati);
          // voto Equilibrato (lo calcola voto.js): etichetta colorata, o "escl." se la gita è esclusa
          const voto = window.mtEtichettaVoto ? window.mtEtichettaVoto(r.id, 'eq') : null;
          if (voto) { li.append('span').text(' '); li.node().append(voto); if (fisso) notaAlTocco(voto); }
          // Pulsante solo per le gite che ce l'hanno
          const tr = fisso ? tracce.find((x) => x.gita === r.id) : null;
          if (tr) li.append('button').attr('type', 'button').attr('class', 'mt-chip mt-btn-traccia').text(testoTraccia(m.tracciaAperta === tr))
            .on('click', (e) => { e.stopPropagation(); if (m.tracciaAperta === tr) m.chiudiTraccia(); else m.apriTraccia(tr); });
          if (tr && p.daTraccia) firmaTraccia(li, tr);   // cliccando la linea si legge subito di chi è
        });
        if (p.gite.length > MAX_ELENCO) t.append('div').attr('class', 'mt-t2').text('…e altre ' + (p.gite.length - MAX_ELENCO) + ': cercale nella tab Gite.');
        if (fisso) {
          const a = t.node().appendChild(window.mtLinkEsterno(window.mtLinkMaps(p), 'Apri la partenza in Google Maps', 'mt-cam'));
          a.addEventListener('click', (e) => e.stopPropagation());
          t.selectAll('ul a').on('click', (e) => e.stopPropagation());
        } else {
          t.append('div').attr('class', 'mt-t2').style('margin', '4px 0 0').text('Tocca il segnaposto per i link');
        }
        posiziona(ev, t);
      };
      // ---------------- Tracce di alcune gite (data/tracce.json)
      const pt = dash.data('tracce');
      // Più quelle private, che esistono solo sul PC: sul sito pubblico questo elenco è sempre vuoto
      const priv = dash.data('tracce_private').data || [];
      const tracce = (pt.status === 'ok' ? pt.data : []).concat(priv);
      const tA = m.tracciaAperta;
      // Con la casellina "Mostra tracce" si disegnano tutte quelle delle gite scelte coi filtri; se no solo quella aperta
      const tutte = !!window.mtMostraTracce;
      const visibili = new Set(tutte && window.mtMostraGite && gd.status === 'ok' ? window.mtFiltraGite(gd.data).map((r) => r.id) : []);   // anche le gite senza segnaposto
      const scelteT = tracce.filter((x) => x === tA || (tutte && visibili.has(x.gita)));
      // I percorsi pesano: si scaricano la prima volta che servono; quando arrivano la mappa si ridisegna da sola
      const pp = dash.data('tracce_punti');
      const percorsi = pp.status === 'ok' ? pp.data[0] : null;
      if (percorsi) priv.forEach((x) => { percorsi[x.punti] = x.tratti; });   // le private hanno i punti nello stesso file
      if (scelteT.length && !percorsi && !m.chiestiPercorsi) { m.chiestiPercorsi = true; dash.refresh('tracce_punti'); }
      const mostrate = percorsi ? scelteT.filter((x) => percorsi[x.punti]) : [];
      mostrate.sort((a, b) => (a === tA) - (b === tA));   // la traccia aperta per ultima: chi è disegnato dopo sta sopra
      // Una traccia può avere più tratti staccati: una "MultiLineString" li disegna senza unirli
      const lineaDi = (x) => ({ type: 'MultiLineString', coordinates: percorsi[x.punti].map((tratto) => tratto.map((p) => [p[0], p[1]])) });
      // Centinaia di tracce rallentano la mappa. Due rimedi, solo per il disegno (i dati restano interi):
      //  1. da lontano si saltano i punti che sullo schermo cadono a meno di 0,8 pixel dal precedente: non si vedrebbero;
      //  2. si disegnano solo le tracce che si trovano dentro lo schermo (vedi m.place).
      // Posizioni calcolate una volta sola, finché la mappa non cambia larghezza O altezza (se no restano nel posto vecchio)
      if (nuovoFormato || !m.lineeT) {
        if (tA && m.lineeW && m.lineeW !== W) m.daInquadrare = tA;   // telefono girato: la traccia aperta va inquadrata di nuovo
        m.lineeW = W; m.lineeT = new Map();
      }
      const preparaT = (x) => {
        if (!m.lineeT.has(x.punti)) {
          const tratti = percorsi[x.punti].map((tratto) => tratto.map(proj)), tutti = tratti.flat();
          m.lineeT.set(x.punti, { tratti, x0: d3.min(tutti, (p) => p[0]), x1: d3.max(tutti, (p) => p[0]), y0: d3.min(tutti, (p) => p[1]), y1: d3.max(tutti, (p) => p[1]), livelli: {} });
        }
        return m.lineeT.get(x.punti);
      };
      const livello = () => 2 ** Math.ceil(Math.log2(Math.max(1, m.t.k)));   // 1, 2, 4... 128: il disegno cambia solo passando da uno all'altro
      const disegnoDi = (x, liv) => {
        const g = preparaT(x);
        if (!g.livelli[liv]) {
          const min = 0.8 / liv;
          g.livelli[liv] = g.tratti.map((tratto) => {
            let u = tratto[0], d = 'M' + u[0].toFixed(3) + ',' + u[1].toFixed(3);
            tratto.forEach((p, i) => { if (i && (i === tratto.length - 1 || liv >= 64 || Math.hypot(p[0] - u[0], p[1] - u[1]) >= min)) { u = p; d += 'L' + p[0].toFixed(3) + ',' + p[1].toFixed(3); } });
            return d;
          }).join('');
        }
        return g.livelli[liv];
      };
      // Con tutte le tracce accese il pulsante non mostra o nasconde la linea: ci porta sopra e poi torna indietro
      const testoTraccia = (aperta) => tutte ? (aperta ? 'Torna alla mappa' : 'Vai alla traccia') : (aperta ? 'Nascondi la traccia' : 'Mostra la traccia');
      m.barra.select('button').text(testoTraccia(true));
      // La stessa linea due volte: sotto bianca e larga, sopra colorata, così si legge su ogni sfondo
      const gLinee = m.traccia.selectAll('g.mt-linee').data([0]).join((e) => e.insert('g', ':first-child').attr('class', 'mt-linee'));
      const linee = gLinee.selectAll('path.mt-linea').data(mostrate.flatMap((x) => [{ x, sopra: false }, { x, sopra: true }]), (l) => l.x.gita + (l.sopra ? ' sopra' : ' sotto'))
        .join('path').attr('class', 'mt-linea').style('stroke-width', (l) => l.sopra ? 'var(--sp)' : 'calc(var(--sp) * 2)')
        .attr('fill', 'none').attr('stroke', (l) => l.sopra ? '#d6006e' : '#fff')
        .attr('opacity', (l) => tA && l.x !== tA ? 0.3 : null)   // con una traccia aperta le altre si schiariscono (0 = invisibili, 1 = piene)
        .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('vector-effect', 'non-scaling-stroke');
      // Clic su una traccia: lo stesso riquadro dei segnaposto, ma con la sola gita di quella traccia.
      // La linea è sottile: sopra c'è una fascia invisibile larga 18 pixel, facile da toccare anche col dito.
      const clicTraccia = (ev, x) => {
        const gitaDi = (y) => gd.status === 'ok' ? gd.data.find((g) => g.id === y.gita) : null;
        const r = gitaDi(x);
        if (!r) return;
        ev.stopPropagation();
        // Dove più tracce passano nello stesso punto si elencano tutte quelle con la stessa partenza
        const sotto = document.elementsFromPoint(ev.clientX, ev.clientY).filter((e) => e.parentNode === m.toccoTracce.node()).map((e) => gitaDi(d3.select(e).datum()));
        const gite = [r, ...sotto.filter((g) => g && g !== r && g.lat === r.lat && g.lon === r.lon)];
        const p = { chiave: 'traccia ' + gite.map((g) => g.id).join(' '), lat: r.lat ?? x.partenza[1], lon: r.lon ?? x.partenza[0], partenza: r.partenza, gite, daTraccia: true };
        if (m.fisso === 'gita ' + p.chiave) m.chiudi(); else { m.fisso = null; showGita(ev, p, true); }
      };
      const tocchi = m.toccoTracce.selectAll('path').data(mostrate, (x) => x.gita).join('path')
        .attr('fill', 'none').attr('stroke', 'transparent').attr('stroke-width', 18).attr('vector-effect', 'non-scaling-stroke')
        .attr('pointer-events', 'stroke').style('cursor', 'pointer').on('click', clicTraccia);
      // Le tracce sono piccole: quando se ne vede almeno una si può ingrandire molto di più.
      // Spegnendole, se si era oltre il limite normale, si torna al limite.
      m.limiteZoom = () => {
        const max = m.tracciaAperta || window.mtMostraTracce ? 150 : 14;
        m.zoom.scaleExtent([1, max]);
        if (m.t.k > max) m.svg.call(m.zoom.scaleTo, max);
      };
      const segniT = m.traccia.selectAll('g.mt-segno').data(tA ? [
        { testo: 'Partenza' + (tA.partenza[2] ? ' ' + migliaia(tA.partenza[2]) + ' m' : ''), xy: proj(tA.partenza), d: d3.symbol(d3.symbolCircle, 90)() },
        // qualche itinerario è disegnato a mano e non ha le quote: niente punto più alto
        ...(tA.cima ? [{ testo: 'Punto più alto ' + migliaia(tA.cima[2]) + ' m', xy: proj(tA.cima), d: 'M0,-7L6.5,5L-6.5,5Z' }] : [])] : []).join((e) => {
        const gg = e.append('g').attr('class', 'mt-segno');
        gg.append('path').attr('fill', '#d6006e').attr('stroke', '#fff').attr('stroke-width', 1.5);
        gg.append('text').attr('text-anchor', 'middle').attr('y', -15).attr('font-size', 12).attr('font-weight', 600).attr('fill', '#7a0040')
          .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3.5).attr('stroke-linejoin', 'round');
        return gg;
      });
      segniT.select('path').attr('d', (s) => s.d);
      segniT.select('text').text((s) => s.testo).attr('y', (s) => s.testo.startsWith('Partenza') ? -26 : -15);   // la partenza più in alto: sotto c'è il segnaposto verde
      const K_VICINO = 35;   // da questo ingrandimento compare lo sfondo dettagliato sotto ogni traccia
      // Curve di livello lungo le tracce: il terreno è una scacchiera di immagini (strumenti/sfondi_tracce.py).
      // Una casella è la numero cx, cy di una griglia che divide il mondo in 2^zoom parti: da lì si ricava dove va sulla mappa.
      const ps = dash.data('sfondi');
      const griglia = ps.status === 'ok' ? ps.data[0] : null;
      const caselle = !griglia || !mostrate.length ? [] : griglia.caselle.map((nome) => {
        const [cx, cy] = nome.split('_').map(Number), n = 2 ** griglia.zoom, b = griglia.bordo / griglia.punti;
        const gradi = (x, y) => [x / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI];
        const [x0, y0] = proj(gradi(cx - b, cy - b)), [x1, y1] = proj(gradi(cx + 1 + b, cy + 1 + b));
        return { chiave: nome, file: 'sfondi/' + nome + '.webp', x0, y0, x1, y1, scala: (x1 - x0) / (griglia.punti + 2 * griglia.bordo) };
      });
      m.apriTraccia = (tr) => {
        if (!m.tracciaAperta) m.tPrima = m.t;     // chiudendo la traccia si torna a questa vista
        m.tracciaAperta = tr;
        dash.draw('mappa');
        m.limiteZoom();
        // I percorsi si scaricano la prima volta: l'inquadratura si fa appena arrivano (vedi in fondo al disegno)
        m.daInquadrare = tr;
        if (percorsi) m.inquadra();
        m.barra.style('display', null).html('');
        m.barra.append('b').text(tr.titolo);
        m.barra.append('div').text([fmt(tr.km) + ' km', tr.salita ? 'salita ' + migliaia(tr.salita) + ' m' : null, tr.cima ? 'quota massima ' + migliaia(tr.cima[2]) + ' m' : null].filter(Boolean).join(' · '));
        firmaTraccia(m.barra, tr);
        m.barra.append('button').attr('type', 'button').attr('class', 'mt-chip').text(testoTraccia(true)).on('click', () => m.chiudiTraccia());
      };
      // Zoom che fa entrare tutta la traccia nella mappa, con un po' di margine
      m.inquadra = () => {
        const tr = m.daInquadrare;
        if (!tr || !percorsi) return;
        m.daInquadrare = null;
        const [[ax, ay], [bx, by]] = path.bounds(lineaDi(tr));
        const k = Math.min(150, 0.68 * Math.min(W / (bx - ax), H / (by - ay)));
        m.svg.call(m.zoom.transform, d3.zoomIdentity.translate(W / 2 - k * (ax + bx) / 2, H / 2 - k * (ay + by) / 2).scale(k));
      };
      // Toglie la traccia e torna alla vista di prima (dal riquadro della partenza o dalla scheda in basso)
      m.chiudiTraccia = () => {
        m.tracciaAperta = null; m.daInquadrare = null; m.barra.style('display', 'none');
        m.svg.call(m.zoom.transform, m.tPrima);
        dash.draw('mappa');
      };
      const gp = m.gite.selectAll('g.mt-gita').data(punti, (p) => p.chiave).join((e) => {
        const gg = e.append('g').attr('class', 'mt-gita').style('cursor', 'pointer');
        // Segnaposto a goccia: la punta in basso (0,0) è il punto di partenza
        gg.append('path').attr('d', 'M0,0C-1.5,-3.5 -5,-6 -5,-9.5A5,5 0 1 1 5,-9.5C5,-6 1.5,-3.5 0,0Z')
          .attr('fill', '#1d7a46').attr('stroke', '#fff').attr('stroke-width', 1.3);
        gg.append('circle').attr('cy', -9.5).attr('r', 1.8).attr('fill', '#fff').attr('pointer-events', 'none');
        return gg;
      });
      gp.order();
      gp.on('mouseenter', (ev, p) => showGita(ev, p, false)).on('mousemove', (ev, p) => showGita(ev, p, false))
        .on('mouseleave', () => { if (!m.fisso) m.tip.style('display', 'none'); })
        .on('click', (ev, p) => { ev.stopPropagation(); if (m.fisso === 'gita ' + p.chiave) m.chiudi(); else { m.fisso = null; showGita(ev, p, true); } });

      const st = m.pts.selectAll('g.mt-st').data(dati, (r) => r.chiave).join((e) => {
        const gg = e.append('g').attr('class', 'mt-st').style('cursor', 'pointer');
        gg.append('circle').attr('class', 'mt-tocco').attr('fill', 'transparent');   // area da toccare, invisibile
        gg.append('circle').attr('class', 'mt-ombra').attr('cy', 1.2).attr('fill', 'rgba(20,35,60,.32)').attr('pointer-events', 'none');
        gg.append('circle').attr('class', 'mt-cerchio');
        gg.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em').attr('font-weight', 600).attr('pointer-events', 'none');
        return gg;
      });
      st.order();
      st.on('mouseenter', (ev, r) => showTip(ev, r, false)).on('mousemove', (ev, r) => showTip(ev, r, false))
        .on('mouseleave', () => { if (!m.fisso) m.tip.style('display', 'none'); })
        .on('click', (ev, r) => { ev.stopPropagation(); if (m.fisso === r.chiave) m.chiudi(); else { m.fisso = null; showTip(ev, r, true); } });
      // Bordo del cerchio: rosso se la raffica (oggi o nelle 72h) supera 30 km/h, arancione se il valore
      // della neve è sospetto, altrimenti bianco. Il tratteggio dice "sospetto" anche quando il bordo è rosso.
      const ROSSO_VENTO = '#ff3b3b';   // lo stesso rosso delle raffiche nella tabella
      st.select('.mt-tocco').attr('r', (r) => Math.max(raggio(r), 10.5));   // i piccoli si toccano come prima
      // Ombra: un cerchio scuro appena più grande e più in basso (un vero filtro sfocato rallenterebbe la mappa)
      st.select('.mt-ombra').attr('r', (r) => raggio(r) + (r.vento_forte ? 1.9 : 1.4));
      st.select('.mt-cerchio')
        .attr('r', raggio)
        // riempimento: verde se la stazione ha tanta neve e poco vento (r.verde, calcolato in index.html),
        // altrimenti il blu del valore scelto
        .attr('fill', (r) => r.verde ? VERDE[0] : colore(r.valore)[0])
        .attr('stroke', (r) => r.vento_forte ? ROSSO_VENTO : r.dubbio ? '#e0731a' : '#ffffff')
        .attr('stroke-width', (r) => r.vento_forte ? 2.5 : r.dubbio ? 2 : 1.3)
        .attr('stroke-dasharray', (r) => r.dubbio ? '3 2' : null);
      st.select('text').text((r) => String(r.valore))
        .attr('font-size', (r) => r.valore >= 100 ? (piccola ? 8 : raggio(r) > 11 ? 10.5 : 9.5) : Math.max(8, Math.min(12, raggio(r) + 1.5)))
        .attr('fill', (r) => r.verde ? VERDE[1] : colore(r.valore)[1]);

      m.place = () => {
        const t = m.t;
        // Cornice: lo schermo ha una forma diversa dalla mappa, quindi avanza spazio. Quattro rettangoli
        // (sinistra, destra, sopra, sotto) coprono i pezzi fuori dal riquadro; ingrandendo escono dallo schermo.
        const x1 = t.applyX(xOvest), x2 = t.applyX(xEst), y1 = t.applyY(yNord), y2 = t.applyY(ySud);
        m.cornice.selectAll('rect').data(m.piena ? [[0, 0, x1, H], [x2, 0, W - x2, H], [0, 0, W, y1], [0, y2, W, H - y2]] : []).join('rect')
          .attr('fill', '#e3ebf2').attr('x', (r) => r[0]).attr('y', (r) => r[1])
          .attr('width', (r) => Math.max(0, r[2])).attr('height', (r) => Math.max(0, r[3]));
        m.foto.style('transform', `translate(${t.applyX(ix0)}px, ${t.applyY(iy0)}px) scale(${scalaFoto * t.k})`);
        // Sfondi dettagliati: solo quello della traccia aperta e, da vicino, quelli che si vedono sullo schermo
        const vicino = t.k >= K_VICINO;
        const inVista = (s) => t.applyX(s.x1) > 0 && t.applyX(s.x0) < W && t.applyY(s.y1) > 0 && t.applyY(s.y0) < H;
        const daMostrare = caselle.filter((s) => (vicino || (tA && t.k >= K_VICINO / 2)) && inVista(s));
        m.fotoTraccia.selectAll('img').data(daMostrare, (s) => s.chiave)
          .join((e) => e.append('img').attr('class', 'mt-rilievo').attr('alt', '').attr('src', (s) => 'data/' + s.file))
          .style('transform', (s) => `translate(${t.applyX(s.x0)}px, ${t.applyY(s.y0)}px) scale(${s.scala * t.k})`);
        m.zone.attr('opacity', tA || (vicino && mostrate.length) ? 0.45 : null);   // zone valanghe più chiare: si legge il terreno
        // Da lontano le linee sono più sottili, se no una traccia di pochi pixel diventa una macchia
        const spessore = Math.min(3, 1.6 + t.k * 0.07);
        const liv = livello();
        const dentro = (x) => { const g = preparaT(x); return x === tA || (t.applyX(g.x1) > -20 && t.applyX(g.x0) < W + 20 && t.applyY(g.y1) > -20 && t.applyY(g.y0) < H + 20); };
        const aggiorna = (nodo, x) => {
          const si = dentro(x);
          if (nodo.__si !== si) { nodo.__si = si; nodo.style.display = si ? '' : 'none'; }
          if (si && nodo.__liv !== liv + ' ' + formato) { nodo.__liv = liv + ' ' + formato; nodo.setAttribute('d', disegnoDi(x, liv)); }
        };
        linee.each(function (l) { aggiorna(this, l.x); });
        tocchi.each(function (x) { aggiorna(this, x); });
        m.toccoTracce.attr('transform', t.toString());
        gLinee.attr('transform', t.toString()).style('--sp', spessore + 'px');   // spostamento e spessore una volta per tutte
        segniT.attr('transform', (s) => `translate(${t.apply(s.xy)})`);
        // Vicino ai bordi la scritta si sposta verso l'interno, se no verrebbe tagliata
        segniT.select('text').attr('x', (s) => {
          const x = t.applyX(s.xy[0]), meta = 72;   // meta = circa metà della scritta più lunga, in pixel
          return x < 0 || x > W ? 0 : Math.max(meta - x, Math.min(0, W - meta - x));
        });
        m.base.attr('transform', t.toString());
        m.rilievo.attr('transform', t.toString());
        m.acque.attr('transform', t.toString());
        m.zone.attr('transform', t.toString());
        m.sole.attr('transform', t.toString());
        fr.attr('transform', (f) => `translate(${t.apply(f.xy)})`);   // le frecce si spostano ma non si ingrandiscono
        // Frecce troppo vicine si sovrappongono: se due punti della griglia distano meno di SPAZIO pixel
        // se ne mostra uno ogni 2, 4, 8 o 16. Ingrandendo la mappa i punti si allontanano e compaiono tutti.
        if (giornoVento) {
          const SPAZIO = 30;
          const r = giornoVento;
          const passoPx = (proj([r.lon0 + r.passo, r.lat0])[0] - proj([r.lon0, r.lat0])[0]) * t.k;
          let salto = 1;
          while (passoPx * salto < SPAZIO && salto < 16) salto *= 2;   // raddoppia finché c'è abbastanza spazio
          fr.attr('display', (f) => f.gx % salto === 0 && f.gy % salto === 0 ? null : 'none');
        }
        lg.attr('transform', (r) => `translate(${t.apply(r.xy)})`);
        if (kNomi !== t.k) { kNomi = t.k; scegliNomi(t.k); }
        st.attr('transform', (r) => `translate(${t.apply(r.xy0)})`);
        gp.attr('transform', (p) => `translate(${t.apply(p.xy)})`);   // i segnaposto si spostano ma non si ingrandiscono
      };
      m.limiteZoom();
      m.place();
      if (percorsi) m.inquadra();   // traccia chiesta prima che arrivassero i percorsi
    },
  });
})();
