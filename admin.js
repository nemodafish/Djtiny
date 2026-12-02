// ——— BOOKINGSKJEMAET PÅ /admin ——————————————————————————
// DJ Tiny legger selv inn og fjerner bookinger her. Skjemaet snakker med
// netlify/functions/bookinger.mjs, som lagrer i bookinger.json. Passordet
// huskes på enheten (localStorage) til man trykker «Logg ut».
// ————————————————————————————————————————————————————
(function () {
  var ADRESSE = '/.netlify/functions/bookinger';
  var NOKKEL = 'djtiny-bookinger-passord';
  var $ = function (id) { return document.getElementById(id); };
  var passord = '';
  try { passord = localStorage.getItem(NOKKEL) || ''; } catch (e) { }

  // ——— Hjelpere ———
  var toSiffer = function (n) { return (n < 10 ? '0' : '') + n; };
  var idag = function () { var n = new Date(); return n.getFullYear() + '-' + toSiffer(n.getMonth() + 1) + '-' + toSiffer(n.getDate()); };
  // "2026-12-13" -> "søndag 13. desember 2026". Ukedagen står der så feil dato er lett å oppdage.
  var langDato = function (d) {
    var p = d.split('-');
    var tekst = new Date(+p[0], p[1] - 1, +p[2]).toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return tekst.charAt(0).toUpperCase() + tekst.slice(1);
  };
  var vis = function (el, paa) { el.hidden = !paa; };
  var melding = function (el, tekst, type) {
    el.textContent = tekst || '';
    el.className = 'melding ' + (type || 'ok');
    vis(el, !!tekst);
  };
  var valgt = function (navn) { var el = document.querySelector('input[name="' + navn + '"]:checked'); return el ? el.value : ''; };

  // ——— Kontakt med lagringen ———
  // Gir { ok, status, data }. Kaster aldri, så skjemaet alltid kan vise en forklaring.
  var spor = function (metode, data) {
    return fetch(ADRESSE, {
      method: metode,
      headers: data ? { authorization: 'Bearer ' + passord, 'content-type': 'application/json' } : { authorization: 'Bearer ' + passord },
      body: data ? JSON.stringify(data) : undefined,
      cache: 'no-store'
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
    }).catch(function () {
      return { ok: false, status: 0, data: { feil: 'Ingen kontakt med nettsiden. Sjekk at du er på nett, og prøv igjen.' } };
    });
  };
  var feiltekst = function (s) { return (s.data && s.data.feil) || 'Noe gikk galt. Prøv igjen om litt.'; };

  // ——— Visninger ———
  var visInnlogging = function (feil) {
    vis($('laster'), false); vis($('skjema'), false); vis($('loggut'), false); vis($('inn'), true);
    melding($('innfeil'), feil, 'feil');
    $('innknapp').disabled = false; $('innknapp').textContent = 'Logg inn';
    $('passord').focus();
  };
  var visSkjema = function (bookinger) {
    vis($('laster'), false); vis($('inn'), false); vis($('skjema'), true); vis($('loggut'), true);
    tegnListe(bookinger);
  };

  var tegnListe = function (bookinger) {
    var rader = [], steder = {};
    bookinger.forEach(function (k) {
      steder[k.sted] = 1;
      k.datoer.forEach(function (d) { rader.push({ type: k.type, sted: k.sted, dato: d }); });
    });
    rader.sort(function (a, b) { return a.dato < b.dato ? -1 : a.dato > b.dato ? 1 : 0; });

    var liste = $('liste'); liste.textContent = '';
    rader.forEach(function (r) {
      var li = document.createElement('li'), tekst = document.createElement('span');
      var dag = document.createElement('span'), hva = document.createElement('span'), knapp = document.createElement('button');
      tekst.className = 'tekst'; dag.className = 'dag'; hva.className = 'hva';
      dag.textContent = langDato(r.dato);
      hva.textContent = r.sted + ' · ' + r.type;
      knapp.type = 'button'; knapp.textContent = 'Fjern';
      knapp.setAttribute('aria-label', 'Fjern ' + r.sted + ' ' + langDato(r.dato));
      knapp.addEventListener('click', function () { fjern(r, knapp); });
      tekst.appendChild(dag); tekst.appendChild(hva); li.appendChild(tekst); li.appendChild(knapp); liste.appendChild(li);
    });
    vis($('tom'), !rader.length);

    // Forslag til steder som er brukt før, så samme sted skrives likt hver gang
    var forslag = $('steder'); forslag.textContent = '';
    Object.keys(steder).sort().forEach(function (s) { var o = document.createElement('option'); o.value = s; forslag.appendChild(o); });
  };

  // ——— Skjemaet ———
  var lesSkjema = function () {
    var hva = valgt('hva') || $('annet').value.replace(/\s+/g, ' ').trim();
    var anledning = valgt('anledning');
    return {
      type: anledning && hva ? anledning + ' · ' + hva : (hva || anledning),
      sted: $('sted').value.replace(/\s+/g, ' ').trim(),
      dato: $('dato').value
    };
  };
  var oppdaterVisning = function () {
    vis($('annetfelt'), valgt('hva') === '');
    var b = lesSkjema();
    vis($('visning'), !!(b.sted && b.dato));
    $('vistype').textContent = b.type || '–';
    $('vissted').textContent = b.sted;
    $('visdato').textContent = b.dato ? langDato(b.dato) : '';
  };

  var leggTil = function (e) {
    e.preventDefault();
    var b = lesSkjema(), knapp = $('lagre');
    if (!b.type) return melding($('melding'), 'Skriv hva slags oppdrag det er.', 'feil');
    if (!b.sted) { $('sted').focus(); return melding($('melding'), 'Skriv inn stedet.', 'feil'); }
    if (!b.dato) { $('dato').focus(); return melding($('melding'), 'Velg en dato.', 'feil'); }
    if (b.dato < idag()) return melding($('melding'), 'Datoen har allerede vært. Sjekk dato og år.', 'feil');
    knapp.disabled = true; knapp.textContent = 'Lagrer …'; melding($('melding'), '');
    spor('POST', { handling: 'legg-til', type: b.type, sted: b.sted, dato: b.dato }).then(function (s) {
      knapp.disabled = false; knapp.textContent = 'Legg til booking';
      if (s.status === 401) return loggUt('Passordet er ikke riktig lenger. Logg inn på nytt.');
      if (!s.ok) return melding($('melding'), feiltekst(s), 'feil');
      $('sted').value = ''; $('dato').value = ''; oppdaterVisning();
      tegnListe(s.data.bookinger);
      melding($('melding'), 'Lagt inn: ' + b.sted + ', ' + langDato(b.dato).toLowerCase() + '. Den vises på djtiny.no om et par minutter.', 'ok');
    });
  };

  var fjern = function (r, knapp) {
    if (!window.confirm('Vil du fjerne denne bookingen?\n\n' + r.sted + '\n' + langDato(r.dato))) return;
    knapp.disabled = true; knapp.textContent = 'Fjerner …';
    spor('POST', { handling: 'fjern', type: r.type, sted: r.sted, dato: r.dato }).then(function (s) {
      if (s.status === 401) return loggUt('Passordet er ikke riktig lenger. Logg inn på nytt.');
      if (!s.ok) { knapp.disabled = false; knapp.textContent = 'Fjern'; return melding($('listemelding'), feiltekst(s), 'feil'); }
      tegnListe(s.data.bookinger);
      melding($('listemelding'), 'Fjernet: ' + r.sted + ', ' + langDato(r.dato).toLowerCase() + '. Den forsvinner fra djtiny.no om et par minutter.', 'ok');
    });
  };

  // ——— Inn og ut ———
  var hentOgVis = function () {
    return spor('GET').then(function (s) {
      if (s.ok) { try { localStorage.setItem(NOKKEL, passord); } catch (e) { } return visSkjema(s.data.bookinger); }
      try { localStorage.removeItem(NOKKEL); } catch (e) { }
      var tekst = s.status === 401 ? 'Feil passord. Prøv en gang til.' : feiltekst(s);
      passord = '';
      visInnlogging(tekst);
    });
  };
  var loggUt = function (tekst) {
    passord = ''; try { localStorage.removeItem(NOKKEL); } catch (e) { }
    $('passord').value = '';
    visInnlogging(typeof tekst === 'string' ? tekst : '');
  };

  $('innform').addEventListener('submit', function (e) {
    e.preventDefault();
    passord = $('passord').value;
    if (!passord) return;
    $('innknapp').disabled = true; $('innknapp').textContent = 'Logger inn …'; melding($('innfeil'), '');
    hentOgVis();
  });
  $('loggut').addEventListener('click', loggUt);
  $('ny').addEventListener('submit', leggTil);
  $('ny').addEventListener('input', oppdaterVisning);
  $('ny').addEventListener('change', oppdaterVisning);
  $('dato').min = idag();
  oppdaterVisning();

  if (passord) hentOgVis(); else visInnlogging('');
})();
