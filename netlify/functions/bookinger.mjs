// Lagrer bookinger fra skjemaet på /admin. Adresse: /.netlify/functions/bookinger
//
// Skjemaet sender passordet med hver forespørsel. Er det riktig, henter funksjonen
// bookinger.json fra GitHub, legger til eller fjerner én dato og lagrer fila som en
// vanlig commit på main. Netlify bygger da nettsiden på nytt, og bookingen er ute
// etter et par minutter. Funksjonen kan ikke endre noe annet enn bookinger.json.
//
// Må settes under Environment variables hos Netlify (ikke i koden, repoet er offentlig):
//   BOOKING_PASSORD       passordet kunden skriver inn i skjemaet (minst 10 tegn)
//   BOOKING_GITHUB_TOKEN  GitHub-nøkkel (fine-grained) med «Contents: Read and write»
//                         for bare dette repoet
import crypto from 'node:crypto';
import { rydd, leggTil, fjern, etikett, iDagOslo, tilFil } from '../../lib/bookinger.mjs';

const REPO = process.env.BOOKING_REPO || 'nemodafish/Djtiny';
const GREN = process.env.BOOKING_GREN || 'main';
const FIL = 'bookinger.json';
const API = `https://api.github.com/repos/${REPO}/contents/${FIL}`;

const svar = (status, data) => ({
    statusCode: status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
    body: JSON.stringify(data),
});
const vent = (ms) => new Promise((r) => setTimeout(r, ms));
const sammeTekst = (a, b) => {
    const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
    return crypto.timingSafeEqual(h(a), h(b));
};

class GitHubFeil extends Error { constructor(status, tekst) { super(`GitHub svarte ${status}: ${tekst.slice(0, 300)}`); this.status = status; } }

const github = async (token, metode, url, data) => {
    const r = await fetch(url, {
        method: metode,
        headers: {
            authorization: `Bearer ${token}`, accept: 'application/vnd.github+json',
            'x-github-api-version': '2022-11-28', 'user-agent': 'djtiny-bookingskjema',
            ...(data ? { 'content-type': 'application/json' } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
    });
    if (!r.ok) throw new GitHubFeil(r.status, await r.text());
    return r.json();
};

const hent = async (token) => {
    const f = await github(token, 'GET', `${API}?ref=${encodeURIComponent(GREN)}`);
    return { sha: f.sha, liste: JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')) };
};

export const handler = async (event) => {
    const passord = process.env.BOOKING_PASSORD, token = process.env.BOOKING_GITHUB_TOKEN;
    if (!passord || passord.length < 10 || !token) return svar(503, { feil: 'Skjemaet er ikke satt opp ennå. Ta kontakt med den som lagde nettsiden.' });

    const hode = event.headers?.authorization || event.headers?.Authorization || '';
    if (!hode.startsWith('Bearer ') || !sammeTekst(hode.slice(7), passord)) {
        await vent(1500); // gjør det tregt å prøve seg frem
        return svar(401, { feil: 'Feil passord.' });
    }

    const idag = iDagOslo();
    try {
        if (event.httpMethod === 'GET') return svar(200, { bookinger: rydd((await hent(token)).liste, idag) });
        if (event.httpMethod !== 'POST') return svar(405, { feil: 'Ukjent forespørsel.' });

        let inn;
        try { inn = JSON.parse((event.body || '').length > 2000 ? '' : event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body); }
        catch { return svar(400, { feil: 'Kunne ikke lese skjemaet. Prøv igjen.' }); }
        const endre = { 'legg-til': leggTil, fjern }[inn?.handling];
        if (!endre) return svar(400, { feil: 'Ukjent handling.' });

        // Har noen andre lagret i mellomtiden, sier GitHub 409. Da hentes fila på nytt.
        for (let forsok = 1; ; forsok++) {
            const { sha, liste } = await hent(token);
            let ny;
            try { ny = endre(liste, inn, idag); } catch (feil) { return svar(400, { feil: feil.message }); }
            const hva = `${String(inn.type).trim()}, ${String(inn.sted).trim()} ${etikett(inn.dato, idag)}`;
            try {
                await github(token, 'PUT', API, {
                    message: `Bookinger: ${hva} (${inn.handling === 'fjern' ? 'fjernet' : 'lagt inn'} via skjemaet)`,
                    content: Buffer.from(tilFil(ny), 'utf8').toString('base64'), sha, branch: GREN,
                });
            } catch (feil) {
                if (feil instanceof GitHubFeil && feil.status === 409 && forsok < 3) continue;
                throw feil;
            }
            return svar(200, { bookinger: ny });
        }
    } catch (feil) {
        console.error(feil);
        return svar(502, { feil: 'Fikk ikke lagret akkurat nå. Prøv igjen om litt.' });
    }
};
