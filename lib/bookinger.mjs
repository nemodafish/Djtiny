// Felles regler for bookinger.json. Brukes av bygg.mjs (lager kortene på nettsiden)
// og av netlify/functions/bookinger.mjs (skjemaet på /admin lagrer gjennom den).
//
// bookinger.json er en liste med ett kort per sted:
//   { "type": "Julebord · DJ", "sted": "Scandic Lillestrøm", "datoer": ["2026-12-13"] }
// «type» er den lille overskriften på kortet. Inneholder den ordet «Musikkbingo»,
// vises kortet også på musikkbingosiden.

export const MAKS_TYPE = 40, MAKS_STED = 80, MAKS_KORT = 80, MAKS_DATOER = 300;
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

// Dagens dato i Norge som "2026-12-02" (Netlify sine maskiner går på UTC)
export const iDagOslo = (naa = new Date()) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(naa);

export const gyldigDato = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [aa, m, d] = s.split('-').map(Number);
    const t = new Date(Date.UTC(aa, m - 1, d));
    return t.getUTCFullYear() === aa && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

// "2026-12-13" -> "13. des". Året tas med når det ikke er inneværende år.
export const etikett = (dato, idag = iDagOslo()) => {
    const [aa, m, d] = dato.split('-').map(Number);
    return `${d}. ${MND[m - 1]}${String(aa) === idag.slice(0, 4) ? '' : ' ' + aa}`;
};

// Fjerner styretegn og overflødige mellomrom
export const rensTekst = (s) => String(s ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
const lik = (a, b) => a.localeCompare(b, 'nb', { sensitivity: 'accent' }) === 0;

// Sjekker hele lista og gir den tilbake ryddet: datoer som har passert er borte, datoene
// står i rekkefølge, og kortene er sortert etter første dato. Kaster feil med norsk tekst.
export const rydd = (liste, idag = iDagOslo()) => {
    if (!Array.isArray(liste)) throw new Error('bookinger.json må være en liste.');
    const ut = [];
    for (const [i, k] of liste.entries()) {
        const hvor = `Kort ${i + 1}`;
        if (!k || typeof k !== 'object' || Array.isArray(k)) throw new Error(`${hvor}: må være et objekt med type, sted og datoer.`);
        const type = rensTekst(k.type), sted = rensTekst(k.sted);
        if (!type || type.length > MAKS_TYPE) throw new Error(`${hvor}: «type» mangler eller er lengre enn ${MAKS_TYPE} tegn.`);
        if (!sted || sted.length > MAKS_STED) throw new Error(`${hvor}: «sted» mangler eller er lengre enn ${MAKS_STED} tegn.`);
        if (!Array.isArray(k.datoer)) throw new Error(`${hvor} (${sted}): «datoer» må være en liste.`);
        for (const d of k.datoer) if (!gyldigDato(d)) throw new Error(`${hvor} (${sted}): «${d}» er ikke en gyldig dato. Skriv år-måned-dag, f.eks. 2026-12-13.`);
        const datoer = [...new Set(k.datoer)].filter((d) => d >= idag).sort();
        if (!datoer.length) continue;
        const fra = ut.find((u) => lik(u.type, type) && lik(u.sted, sted));
        if (fra) fra.datoer = [...new Set([...fra.datoer, ...datoer])].sort();
        else ut.push({ type, sted, datoer });
    }
    if (ut.length > MAKS_KORT || ut.reduce((n, k) => n + k.datoer.length, 0) > MAKS_DATOER) throw new Error('For mange bookinger i lista.');
    return ut.sort((a, b) => a.datoer[0].localeCompare(b.datoer[0]));
};

// Legger én dato til riktig kort (eller lager et nytt kort). Gir ny, ryddet liste.
export const leggTil = (liste, ny, idag = iDagOslo()) => {
    const type = rensTekst(ny?.type), sted = rensTekst(ny?.sted), dato = ny?.dato;
    if (!type) throw new Error('Velg hva slags oppdrag det er.');
    if (type.length > MAKS_TYPE) throw new Error(`Typen kan ikke være lengre enn ${MAKS_TYPE} tegn.`);
    if (!sted) throw new Error('Skriv inn stedet.');
    if (sted.length > MAKS_STED) throw new Error(`Stedet kan ikke være lengre enn ${MAKS_STED} tegn.`);
    if (!gyldigDato(dato)) throw new Error('Velg en dato.');
    if (dato < idag) throw new Error('Datoen har allerede vært.');
    if (Number(dato.slice(0, 4)) > Number(idag.slice(0, 4)) + 3) throw new Error('Datoen er for langt frem i tid. Sjekk året.');
    const ryddet = rydd(liste, idag);
    const kort = ryddet.find((k) => lik(k.type, type) && lik(k.sted, sted));
    if (kort?.datoer.includes(dato)) throw new Error('Denne bookingen ligger allerede inne.');
    if (kort) kort.datoer.push(dato); else ryddet.push({ type, sted, datoer: [dato] });
    return rydd(ryddet, idag);
};

// Fjerner én dato. Kortet forsvinner når den siste datoen er borte.
export const fjern = (liste, bort, idag = iDagOslo()) => {
    const type = rensTekst(bort?.type), sted = rensTekst(bort?.sted), dato = bort?.dato;
    const ryddet = rydd(liste, idag);
    const kort = ryddet.find((k) => lik(k.type, type) && lik(k.sted, sted));
    if (!kort || !kort.datoer.includes(dato)) throw new Error('Fant ikke bookingen. Den kan være fjernet allerede.');
    kort.datoer = kort.datoer.filter((d) => d !== dato);
    return rydd(ryddet, idag);
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// HTML for kortene, slik de sto håndskrevet i index.html før. «innrykk» er mellomrommene foran <article>.
export const kortHtml = (liste, { bareMusikkbingo = false, idag = iDagOslo(), innrykk = '        ', nl = '\n' } = {}) =>
    rydd(liste, idag)
        .filter((k) => !bareMusikkbingo || /musikkbingo/i.test(k.type))
        .map((k) => [
            `<article class="sted">`,
            `  <p class="stag">${esc(k.type)}</p>`,
            `  <h3>${esc(k.sted)}</h3>`,
            `  <div class="chips">`,
            ...k.datoer.map((d) => `    <span data-dato="${d}">${etikett(d, idag)}</span>`),
            `  </div>`,
            `</article>`,
        ].join(nl + innrykk))
        .join(nl + innrykk);

// Teksten som lagres i bookinger.json: ett kort per linje, lett å lese og rette for hånd
export const tilFil = (liste) =>
    '[\n' + liste.map((k) => `  { "type": ${JSON.stringify(k.type)}, "sted": ${JSON.stringify(k.sted)}, "datoer": [${k.datoer.map((d) => JSON.stringify(d)).join(', ')}] }`).join(',\n') + '\n]\n';
