/*
 * dash-locale.js — versione locale del motore della dashboard.
 * Nella dashboard online questo lavoro lo fa la piattaforma: legge i dati,
 * calcola i valori derivati e ridisegna mappa e tabella.
 * Qui le stesse funzioni (dash.loader, dash.calc, dash.draw, dash.data...)
 * leggono i file della cartella data/.
 */
(function () {
  // Da dove arrivano i dati di ogni fonte.
  // tipo "foglio": file JSON {values: [...]} come lo restituisce Google Sheets (passa dal loader della pagina)
  // tipo "righe":  file JSON con un elenco di righe già pronte
  const FONTI = {
    riepilogo:           { file: 'data/riepilogo_piemonte.json',  tipo: 'foglio' },
    riepilogo_lombardia: { file: 'data/riepilogo_lombardia.json', tipo: 'foglio' },
    riepilogo_vda:       { file: 'data/riepilogo_vda.json',       tipo: 'foglio' },
    riepilogo_svizzera:  { file: 'data/riepilogo_svizzera.json',  tipo: 'foglio' },  // stazioni IMIS dell'SLF
    riepilogo_austria:   { file: 'data/riepilogo_austria.json',   tipo: 'foglio' },  // Tirolo e Vorarlberg (Land Tirol, GeoSphere)
    coordinate:          { file: 'data/coordinate_stazioni.json', tipo: 'righe' },
    basemap:             { file: 'data/basemap_alpi.json',        tipo: 'righe' },
    webcam:              { file: 'data/webcam.json',              tipo: 'righe' },
    valanghe:            { file: 'data/valanghe.json',            tipo: 'righe' },  // bollettini AINEVA, SLF e Tirolo
    zone_valanghe:       { file: 'data/zone_valanghe.json',       tipo: 'righe' },  // confini delle zone
    sole:                { file: 'data/sole.json',                tipo: 'righe' },  // previsioni Open-Meteo
    vento:               { file: 'data/vento.json',               tipo: 'righe' },  // previsioni Open-Meteo
    gite:                { file: 'data/gite.json',                tipo: 'foglio' }, // itinerari Camptocamp
    quote:               { file: 'data/quote.json',               tipo: 'righe' },  // quote del terreno (rilievo)
    tempi_auto:          { file: 'data/tempi_auto.json',          tipo: 'righe' },  // minuti in auto alle partenze (OSRM)
    neve_modello:        { file: 'data/neve_modello.json',        tipo: 'righe' },  // neve del modello alle partenze (Open-Meteo)
    tracce:              { file: 'data/tracce.json',              tipo: 'righe' },  // elenco delle gite con una traccia (Camptocamp)
    sfondi:              { file: 'data/sfondi.json',              tipo: 'righe' },  // elenco delle immagini con le curve di livello lungo le tracce
    // suDomanda: file grande, si scarica solo quando serve, con dash.refresh('tracce_punti')
    tracce_punti:        { file: 'data/tracce_punti.json',        tipo: 'righe', suDomanda: true },  // i percorsi
  };

  // Tracce GPX aggiunte a mano (strumenti/importa_gpx.py), da usare solo in privato: il file esiste solo sul PC,
  // quindi si chiede soltanto quando la pagina è aperta da qui e mai dal sito pubblico.
  if (['localhost', '127.0.0.1'].includes(location.hostname)) FONTI.tracce_private = { file: 'data/tracce_private.json', tipo: 'righe' };

  const stato = {};      // id -> {status, data, message}
  const loaders = {};    // id -> fn
  const calcs = {};      // id -> {inputs, fn}
  const disegni = {};    // nome -> fn oppure {mount, update}
  const ascoltatori = [];
  let gen = 0;
  const memo = {};       // id calc -> {gen, val}

  Object.keys(FONTI).forEach((id) => { stato[id] = { status: 'loading', data: [], message: '' }; });

  function data(id) {
    if (calcs[id]) {
      const c = calcs[id];
      const ins = c.inputs.map((i) => data(i));
      const err = ins.find((x) => x.status === 'error' || x.status === 'missing');
      if (err) return { status: 'error', data: null, message: err.message || 'fonte non disponibile' };
      if (ins.some((x) => x.status !== 'ok')) return { status: 'loading', data: null };
      if (!memo[id] || memo[id].gen !== gen) {
        try { memo[id] = { gen, val: { status: 'ok', data: c.fn(...ins.map((x) => x.data)) } }; }
        catch (e) { console.error('Calcolo ' + id, e); memo[id] = { gen, val: { status: 'error', data: null, message: String(e) } }; }
      }
      return memo[id].val;
    }
    return stato[id] || { status: 'missing', data: [], message: 'fonte sconosciuta: ' + id };
  }

  function disegna(nome) {
    const def = disegni[nome];
    if (!def) return;
    document.querySelectorAll('[data-draw="' + nome + '"]').forEach((el) => {
      try {
        if (typeof def === 'function') def(el);
        else {
          if (!el.__montato) { el.__m = def.mount ? def.mount(el) : undefined; el.__montato = true; }
          def.update(el, el.__m);
        }
      } catch (e) { console.error('Disegno ' + nome, e); }
    });
  }
  function disegnaTutto() {
    Object.keys(disegni).forEach(disegna);
    ascoltatori.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }

  async function carica(id) {
    const f = FONTI[id];
    try {
      const r = await fetch(f.file + '?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('file ' + f.file + ' non trovato (' + r.status + ')');
      const json = await r.json();
      let righe;
      if (f.tipo === 'foglio') {
        if (!loaders[id]) throw new Error('manca il loader per ' + id);
        const out = loaders[id]({ answer: json });
        righe = Array.isArray(out) ? out : out.rows;
      } else {
        righe = Array.isArray(json) ? json : (json.rows || []);
      }
      stato[id] = { status: 'ok', data: righe, message: '' };
    } catch (e) {
      console.error('Fonte ' + id, e);
      stato[id] = { status: 'error', data: [], message: String(e.message || e) };
    }
    gen++;
  }

  let timer = null;
  window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(disegnaTutto, 150); });

  window.dash = {
    colors: ['#2a78d6', '#e0731a', '#2f9e6e', '#c2417a', '#7a5ad6', '#b38f00', '#5b6470', '#d64545'],
    data,
    loader(id, def) { loaders[id] = def.fn; },
    calc(id, def) { calcs[id] = { inputs: def.inputs || [], fn: def.fn }; },
    draw(nome, def) { if (def) disegni[nome] = def; disegna(nome); },
    onData(fn) { ascoltatori.push(fn); try { fn(); } catch (e) { console.error(e); } },
    setLink(nome) { try { history.replaceState(null, '', '#' + nome); } catch (e) { /* niente */ } },
    refresh(id) { carica(id).then(disegnaTutto); },
    params() { return {}; }, setParams() {}, resetParams() {},
    async _avvia() {
      await Promise.all(Object.keys(FONTI).filter((id) => !FONTI[id].suDomanda).map(carica));
      disegnaTutto();
    },
  };
})();
