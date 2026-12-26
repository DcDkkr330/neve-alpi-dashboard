// Voto delle gite di scialpinismo (stelle da 1 a 10), regolamento in docs/VOTO_GITE.md (versione 4).
//
// Per ogni gita con il punto di partenza si calcolano tre voti, per il giorno di DOMANI:
//   - vento: previsione Open-Meteo (data/vento.json) nella cella della griglia più vicina alla partenza;
//   - neve:  neve fresca, raffiche e temperature registrate dalle stazioni vicine (riepiloghi);
//   - sole:  previsione Open-Meteo (data/sole.json) nella cella più vicina alla partenza.
// e poi le stelle dei tre profili (medie pesate dei tre voti):
//   Equilibrato 1/3 ciascuno · Powder Seeker neve 60%, vento 25%, sole 15% · Sun Lover neve 15%, vento 30%, sole 55%.
// Alcune gite sono escluse (valanghe 4-5, vento oltre 50 km/h, meno di 20 cm di neve alla partenza) e alcune
// hanno un avviso ⚠️. Il risultato è il calcolo "voti_gite": una Map id gita -> voto, usata dalla tabella Gite.
// Questo file non disegna niente: calcola soltanto.
(function () {
  // Tutte le soglie del regolamento in un posto solo, per cambiarle facilmente
  const REGOLE = {
    raggioKm: 30,             // stazioni vicine: entro 30 km dalla partenza...
    sottoPartenza: 300,       // ...e con quota da (partenza − 300 m) alla quota massima della gita
    attornoPartenza: 300,     // neve alla partenza: stazioni tra partenza − 300 m e partenza + 300 m...
    vicinaDecide: 10,         // km: se la stazione più vicina è entro 10 km decide la misura da sola...
    distMinima: 1,            // km: nella media pesata (peso 1/distanza) una stazione più vicina conta come a 1 km
    minNevePartenza: 20,      // cm: sotto, la gita è esclusa
    calaOgni100m: 5,          // stima dalla stazione più bassa: −5 cm ogni 100 m sotto di lei (prova del 16/12/2026)
    maxGrado: 3,              // pericolo valanghe 4 o 5: gita esclusa
    maxVento: 50,             // km/h: oltre, gita esclusa
    minNeveFattori: 5,        // cm: i fattori vento e temperatura valgono solo con almeno 5 cm di neve fresca
    neveTanta: 30,            // cm: avviso "neve fresca da valutare"
    fondoMin: 30,             // senza neve fresca il voto neve dipende dal fondo (neve al suolo lungo la gita):
    fondoMax: 150,            // 30 cm o meno -> 2, 150 cm o più -> 7, in mezzo in linea retta
    minFondo: 20,             // cm: con meno neve al suolo lungo la gita (fondo) la gita è esclusa
    raffVentata: 60,          // km/h: avviso "neve ventata"
  };
  const PROFILI = {
    eq: { neve: 1 / 3, vento: 1 / 3, sole: 1 / 3 },     // Equilibrato
    pw: { neve: 0.6, vento: 0.25, sole: 0.15 },          // Powder Seeker
    sl: { neve: 0.15, vento: 0.3, sole: 0.55 },          // Sun Lover
  };

  // Il giorno della gita: domani, in ora italiana, come testo 'AAAA-MM-GG'
  const domani = () => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });   // lo svedese scrive le date come AAAA-MM-GG
  };

  // Distanza in km tra due punti (approssimazione piana: va bene entro qualche decina di km)
  const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos(a.lat * Math.PI / 180));

  // Il valore centrale di una lista di numeri (null se la lista è vuota)
  const mediana = (valori) => {
    const v = valori.filter((x) => x !== null && x !== undefined && !Number.isNaN(x)).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  };

  // La posizione nella griglia (sole o vento) della cella più vicina al punto; null se il punto è fuori
  const cella = (griglia, lat, lon) => {
    const ix = Math.round((lon - griglia.lon0) / griglia.passo);
    const iy = Math.round((lat - griglia.lat0) / griglia.passo);
    return ix >= 0 && ix < griglia.nx && iy >= 0 && iy < griglia.ny ? iy * griglia.nx + ix : null;
  };

  // Il punto (lon, lat) è dentro l'anello? Metodo del "raggio": si contano i lati attraversati andando verso destra.
  const dentroAnello = (lon, lat, anello) => {
    let dentro = false;
    for (let i = 0, j = anello.length - 1; i < anello.length; j = i++) {
      const [x1, y1] = anello[i], [x2, y2] = anello[j];
      if ((y1 > lat) !== (y2 > lat) && lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1)) dentro = !dentro;
    }
    return dentro;
  };
  // Prepara le zone valanghe una volta sola: poligoni e il rettangolo che le contiene (per scartarle in fretta)
  const preparaZone = (zone) => zone.map((z) => {
    const g = typeof z.geom === 'string' ? JSON.parse(z.geom) : z.geom;
    const poligoni = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
    const punti = poligoni.flatMap((p) => p[0]);
    return {
      zona: z.zona, nome: z.nome, poligoni,
      box: [d3.min(punti, (p) => p[0]), d3.min(punti, (p) => p[1]), d3.max(punti, (p) => p[0]), d3.max(punti, (p) => p[1])],
    };
  });
  const zonaDi = (zone, lat, lon) => zone.find((z) =>
    lon >= z.box[0] && lat >= z.box[1] && lon <= z.box[2] && lat <= z.box[3]
    && z.poligoni.some((p) => dentroAnello(lon, lat, p[0]) && !p.slice(1).some((buco) => dentroAnello(lon, lat, buco)))) || null;

  // Vento medio alla quota della vetta: tra 2.000 e 3.000 m si interpola tra i livelli; fuori si usa il più vicino
  const ventoInQuota = (w, i, quota) => {
    const q = Math.min(Math.max(quota, 2000), 3000);
    const livelli = [[2000, w.v2000[i]], [2500, w.v2500[i]], [3000, w.v3000[i]]];
    for (let k = 0; k < 2; k++) {
      const [q1, v1] = livelli[k], [q2, v2] = livelli[k + 1];
      if (q <= q2) return v1 === null || v2 === null ? null : v1 + (v2 - v1) * (q - q1) / (q2 - q1);
    }
    return null;
  };

  // ---------------- I tre voti

  // Voto vento: 10 fino a 30 km/h, poi scende in proporzione fino a 4 a 50 km/h
  const votoVento = (V) => V <= 30 ? 10 : Math.max(4, 10 - 0.3 * (V - 30));

  // Voto base della neve fresca (cm nelle 72 ore)
  // Voto base della neve dalla neve fresca 72h (N, cm). Senza neve fresca (meno di 5 cm) conta il fondo:
  // F = neve al suolo lungo la gita, da 2 (30 cm o meno: sassi) a 7 (150 cm o più), in linea retta (regola del 17/12/2026)
  const votoFondo = (F) => F === null ? 3
    : Math.max(2, Math.min(7, 2 + 5 * (F - REGOLE.fondoMin) / (REGOLE.fondoMax - REGOLE.fondoMin)));
  const baseNeve = (N, F) => N < 5 ? votoFondo(F) : N < 15 ? 7 : N <= 30 ? 10 : 7;
  // Fattore vento: la raffica durante la nevicata rovina la neve (R in km/h)
  const fattoreVento = (R) => R === null || R <= 20 ? 1 : R > 60 ? 0.4 : 1 - 0.015 * (R - 20);
  // Fattore temperatura: 3 °C neutro, il freddo alza il voto, il caldo lo abbassa di più (T in °C)
  const fattoreTemp = (T) => T === null ? 1 : T <= -2 ? 1.25 : T <= 3 ? 1 + 0.05 * (3 - T) : T < 9 ? 1 - 0.1 * (T - 3) : 0.4;

  // Voto sole: dal sole a terra (S %) e dal cielo sereno (C %) delle ore 9-16
  const votoSole = (S, C) => 1 + 9 * (0.7 * S + 0.3 * C) / 100;

  // ---------------- Il voto di una gita
  const votaGita = (g, ctx) => {
    const v = { escluse: [], avvisi: [] };
    if (g.lat === null || g.qpart === null) return { ...v, motivo: 'partenza non indicata su Camptocamp' };
    const qmax = g.qmax ?? g.qpart;

    // Pericolo valanghe nella zona della partenza
    const z = zonaDi(ctx.zone, g.lat, g.lon);
    const b = z ? ctx.bollettino.get(z.zona) : null;
    v.zona = z ? z.nome : null;
    v.grado = b ? b.grado : null;
    if (b && b.data !== ctx.giorno) v.avvisi.push('bollettino per il giorno della gita non ancora uscito (grado del ' + b.data.slice(8) + '/' + b.data.slice(5, 7) + ')');
    // In Vorarlberg (zone AT-08) il grado non c'è: il voto resta, ma con l'avviso (scelta del 27/12/2026)
    if (z && !b && z.zona.startsWith('AT-08')) v.avvisi.push('pericolo valanghe NON considerato nel voto: in Vorarlberg il grado non è disponibile, guarda il bollettino ufficiale');
    if (v.grado !== null && v.grado > REGOLE.maxGrado) v.escluse.push('pericolo valanghe ' + v.grado);

    // Vento della gita = 60% raffica al suolo + 40% vento medio alla quota della vetta
    const i = ctx.vento ? cella(ctx.vento, g.lat, g.lon) : null;
    if (i === null) return { ...v, motivo: 'previsione del vento non disponibile' };
    const raff = ctx.vento.suolo_raff[i], inVetta = ventoInQuota(ctx.vento, i, qmax);
    if (raff === null || inVetta === null) return { ...v, motivo: 'previsione del vento non disponibile' };
    v.V = 0.6 * raff + 0.4 * inVetta;
    if (v.V > REGOLE.maxVento) v.escluse.push('vento ' + Math.round(v.V) + ' km/h');
    v.vento = votoVento(v.V);

    // Stazioni vicine
    const vicine = ctx.stazioni.filter((s) => km(g, s) <= REGOLE.raggioKm);
    const gita = vicine.filter((s) => s.quota >= g.qpart - REGOLE.sottoPartenza && s.quota <= qmax);
    // Stazioni alla quota di partenza (entro 30 km, partenza ± 300 m, neve misurata e non sospetta)
    const allaQuota = vicine.filter((s) => Math.abs(s.quota - g.qpart) <= REGOLE.attornoPartenza && s.hs !== null && !s.sospetto);
    v.stazioni = gita.length;

    // Neve alla partenza (regola del 16/12/2026, vedi docs/VOTO_GITE.md). Tre fonti:
    // - misura: media delle stazioni alla quota di partenza, pesata con 1/distanza (le più vicine contano di più);
    // - modello: neve al suolo del modello meteo alla partenza;
    // - stima: neve delle stazioni vicine più basse, meno 5 cm ogni 100 m di discesa fino alla partenza.
    // Se la stazione più vicina è entro 10 km decide la misura da sola; altrimenti si vota a maggioranza
    // (sotto 20 cm per la maggioranza -> esclusa; fonti non d'accordo -> avviso "incerta").
    const minimo = REGOLE.minNevePartenza;
    let misura = null, piuVicina = null;
    if (allaQuota.length) {
      let somma = 0, pesi = 0;
      for (const s of allaQuota) {
        const d = Math.max(km(g, s), REGOLE.distMinima);
        somma += s.hs / d;
        pesi += 1 / d;
        piuVicina = piuVicina === null ? d : Math.min(piuVicina, d);
      }
      misura = somma / pesi;
    }
    v.suolo = misura;
    // un decimale: 19,8 cm non deve sembrare 20 (il limite) quando la gita è esclusa
    const cm1 = (x) => x.toFixed(1).replace('.', ',');
    const testoMisura = misura === null ? null : 'misurata ' + cm1(misura) + ' cm (media pesata di '
      + allaQuota.length + (allaQuota.length === 1 ? ' stazione' : ' stazioni') + ', la più vicina a ' + Math.round(piuVicina) + ' km)';
    if (misura !== null && piuVicina <= REGOLE.vicinaDecide) {
      v.suoloTesto = testoMisura;
      if (misura < minimo) v.escluse.push('neve alla partenza ' + cm1(misura) + ' cm (stazioni)');
    } else {
      const modello = ctx.neveModello ? ctx.neveModello.get(g.lat + '|' + g.lon) ?? null : null;
      const conNeve = vicine.filter((s) => s.hs !== null && !s.sospetto);
      let stima = null, daQuota = null;
      if (conNeve.length) {
        daQuota = d3.min(conNeve, (s) => s.quota);
        const basse = conNeve.filter((s) => s.quota <= daQuota + REGOLE.attornoPartenza).map((s) => s.hs);
        stima = mediana(basse) - REGOLE.calaOgni100m * Math.max(0, daQuota - g.qpart) / 100;
      }
      const fonti = [];   // [testo, cm] di ogni fonte disponibile
      if (misura !== null) fonti.push([testoMisura, misura]);
      if (modello !== null) fonti.push(['modello ' + modello + ' cm', modello]);
      if (stima !== null) fonti.push(['stima dalla stazione a ' + daQuota + ' m ' + Math.max(0, Math.round(stima)) + ' cm', stima]);
      v.suoloTesto = fonti.length ? fonti.map((f) => f[0]).join(', ') : 'non nota';
      const no = fonti.filter((f) => f[1] < minimo).length;   // fonti che dicono "meno di 20 cm"
      const si = fonti.length - no;
      if (!fonti.length) v.avvisi.push('neve alla partenza non nota');
      else if (fonti.length === 1 && misura !== null) { if (no) v.escluse.push('neve alla partenza ' + cm1(misura) + ' cm (stazioni)'); }
      else if (fonti.length === 1) { if (no) v.avvisi.push('neve alla partenza incerta (una sola fonte): ' + v.suoloTesto); }
      else if (no > si) v.escluse.push('neve alla partenza: ' + v.suoloTesto);
      else if (no) v.avvisi.push('neve alla partenza incerta: ' + v.suoloTesto);
    }

    // Neve fresca, vento e temperatura registrati
    v.N = mediana(gita.filter((s) => !s.sospetto && s.h72 !== null).map((s) => Math.max(0, s.h72)));
    v.R = mediana(gita.map((s) => s.raffica72));
    v.T = mediana(gita.map((s) => s.tmax72));
    if (v.N === null) return { ...v, motivo: 'nessuna stazione vicina con la neve' };
    v.F = mediana(gita.filter((s) => !s.sospetto && s.hs !== null).map((s) => s.hs));   // fondo
    // Poca neve lungo la gita: esclusa anche se alla partenza sembra esserci neve (regola del 17/12/2026)
    if (v.F !== null && v.F < REGOLE.minFondo) v.escluse.push('poca neve lungo la gita: fondo ' + Math.round(v.F) + ' cm');
    const base = baseNeve(v.N, v.F);
    v.fv = v.N >= REGOLE.minNeveFattori ? fattoreVento(v.R) : 1;
    v.ft = v.N >= REGOLE.minNeveFattori ? fattoreTemp(v.T) : 1;
    v.neve = Math.min(10, base * v.fv * v.ft);
    if (v.N > REGOLE.neveTanta) v.avvisi.push(v.grado === 3 ? 'grado 3 con molta neve fresca' : 'neve fresca oltre 30 cm: da valutare');
    if (v.R !== null && v.R > REGOLE.raffVentata) v.avvisi.push('neve ventata, possibili accumuli');

    // Sole
    const k = ctx.sole ? cella(ctx.sole, g.lat, g.lon) : null;
    const S = k === null ? null : ctx.sole.sole[k], C = k === null ? null : ctx.sole.sereno[k];
    if (S === null || C === null || S === undefined) return { ...v, motivo: 'previsione del sole non disponibile' };
    v.S = S; v.C = C;
    v.sole = votoSole(S, C);

    // Stelle dei tre profili (le gite escluse non le hanno)
    if (!v.escluse.length) {
      Object.entries(PROFILI).forEach(([p, w]) => { v[p] = w.neve * v.neve + w.vento * v.vento + w.sole * v.sole; });
    }
    return v;
  };

  dash.calc('voti_gite', {
    inputs: ['gite', 'mappa_stazioni', 'valanghe', 'zone_valanghe', 'sole', 'vento', 'neve_modello'],
    title: 'Voto delle gite per domani',
    description: 'Per ogni gita: voti di vento, neve e sole, stelle dei tre profili, esclusioni e avvisi (docs/VOTO_GITE.md).',
    fn: (gite, mappaStazioni, valanghe, zoneValanghe, sole, vento, neveModello) => {
      const giorno = domani();
      // Bollettino: per ogni zona la riga del giorno della gita, altrimenti la più recente
      const bollettino = new Map();
      valanghe.forEach((r) => {
        const prima = bollettino.get(r.zona);
        if (!prima || (prima.data !== giorno && (r.data === giorno || r.data > prima.data))) bollettino.set(r.zona, r);
      });
      const ctx = {
        giorno, bollettino,
        zone: preparaZone(zoneValanghe),
        sole: sole.find((r) => r.giorno === giorno) || null,
        vento: vento.find((r) => r.giorno === giorno) || null,
        // neve del modello alle partenze, per il giorno della gita: Map "lat|lon" -> cm
        neveModello: (() => {
          const r = neveModello.find((x) => x.giorno === giorno);
          return r ? new Map(r.lat.map((lat, i) => [lat + '|' + r.lon[i], r.cm[i]])) : null;
        })(),
        // stazioni con posizione e quota; raffica e temperature delle ultime 72 ore
        stazioni: mappaStazioni.filter((s) => s.lat !== null && s.quota !== null).map((s) => ({
          lat: s.lat, lon: s.lon, quota: s.quota, hs: s.hs, h72: s.h72, sospetto: !!s.sospetto,
          raffica72: s.raffica72_kmh, tmax72: s.tmax72,
        })),
      };
      const voti = new Map(gite.map((g) => [g.id, votaGita(g, ctx)]));
      voti.giorno = giorno;
      return voti;
    },
  });
}());
