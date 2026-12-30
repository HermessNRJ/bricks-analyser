/**
 * L'application entière, de la page réelle au localStorage
 *
 * Les gestionnaires d'événements n'étaient tenus que par le smoke test, qui ne
 * charge aucun fichier et ne voit jamais la modale. C'est là que se logeait une
 * collecte écrasée par la précédente. Ici, le vrai index.html est monté dans
 * jsdom et piloté comme le ferait quelqu'un ; seuls le réseau et Chart.js sont
 * remplacés.
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('../src/data/projectStatusClient.js', async (original) => ({
    ...(await original()),
    fetchProjectStatuses: vi.fn()
}));

const { fetchProjectStatuses } = await import('../src/data/projectStatusClient.js');
const { loadFromLocalStorage, lireRelevePrecedent, clearLocalStorage } = await import('../src/data/storage.js');
const { state } = await import('../src/core/state.js');

const PAGE = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

const el = (id) => document.getElementById(id);
const visible = (id) => !el(id).classList.contains('hidden');

const projet = (id, ownedBricks) => ({
    id,
    name: { fr: `Projet ${id}` },
    address: { fr: '1 rue X, 69003 Lyon' },
    ownedBricks,
    brickPrice: 1000,
    yearlyTotalRentabilityPercentage: 10,
    investmentHorizonInMonths: 24,
    funding: { revenueStartDate: '2024-01' }
});

const brut = (...projets) => ({
    financed: [{ yearMonthDate: '2024-01', projects: projets }],
    projets: { ongoing: { projects: [] }, upcoming: { projects: [] } },
    alertes: [],
    revenus: { revenuesByYearAndMonth: [], revenuesTotal: {} },
    transactions: []
});

const fichier = (genereLe, ...projets) => new File([JSON.stringify({
    format: 'bricks-analyser/collecte', version: 1, signaleLesManques: true, genereLe, brut: brut(...projets)
})], 'bricks.json', { type: 'application/json' });

function deposer(...fichiers) {
    const evenement = new Event('drop', { cancelable: true });
    evenement.dataTransfer = { types: ['Files'], files: fichiers };
    document.dispatchEvent(evenement);
}

const briques = () => Object.fromEntries(
    (loadFromLocalStorage()?.data || []).flatMap(m => m.projects).map(p => [p.id, p.ownedBricks])
);

/** Une vérification qu'on termine à la main, une par appel */
let verifications;
const terminer = (rang, statuts = {}) => verifications[rang].resolve({
    ...Object.fromEntries(verifications[rang].ids.map(id => [id, { id, suivi: false }])), ...statuts
});
const cibles = (rang) => verifications[rang].ids;
const verificationLancee = (rang) => vi.waitFor(() => expect(verifications.length, el('error').textContent).toBeGreaterThan(rang));
const verificationFinie = () => vi.waitFor(() => expect(el('refreshStatusBtn').disabled).toBe(false));

beforeAll(async () => {
    document.body.innerHTML = new DOMParser().parseFromString(PAGE, 'text/html').body.innerHTML;

    // Ni réseau ni canevas : la page doit démarrer quand même
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('hors ligne'); }));
    vi.stubGlobal('Chart', class {
        static defaults = { font: {}, plugins: { legend: { labels: {} }, tooltip: {} }, scale: { grid: {}, ticks: {} } };
        static register() {}
        destroy() {}
        resize() {}
        update() {}
    });
    HTMLCanvasElement.prototype.getContext = () => null;

    localStorage.clear();
    await import('../src/events/appInitializer.js');
});

beforeEach(() => {
    clearLocalStorage();
    state.set('allData', []);
    state.set('lastResults', null);
    verifications = [];
    fetchProjectStatuses.mockReset().mockImplementation(ids => new Promise(resolve => {
        verifications.push({ ids, resolve });
    }));
    vi.stubGlobal('confirm', vi.fn(() => true));
    el('error').classList.add('hidden');
});

/** Pose un premier portefeuille, vérification comprise */
async function premierChargement(date, ...projets) {
    deposer(fichier(date, ...projets));
    await verificationLancee(0);
    terminer(0);
    await verificationFinie();
    verifications.length = 0;
}

describe('chargement d\'un fichier', () => {
    it('affiche, enregistre et date le portefeuille du jour de la collecte', async () => {
        await premierChargement('2026-06-01T09:00:00.000Z', projet('A', 3));

        expect(briques()).toEqual({ A: 3 });
        expect(loadFromLocalStorage().savedAt).toBe('2026-06-01T09:00:00.000Z');
        expect(visible('results')).toBe(true);
        expect(document.querySelectorAll('#propertiesList .property-card')).toHaveLength(1);
        expect(visible('error')).toBe(false);
    });

    it('demande avant de revenir à une collecte plus ancienne', async () => {
        await premierChargement('2026-06-01T09:00:00.000Z', projet('A', 3));
        confirm.mockReturnValueOnce(false);

        deposer(fichier('2026-03-01T09:00:00.000Z', projet('A', 1)));
        await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
        await vi.waitFor(() => expect(visible('apiLoadingMessage')).toBe(false));

        expect(confirm.mock.calls[0][0]).toContain('1 mars 2026');
        expect(briques()).toEqual({ A: 3 });
    });

    it('refuse un fichier étranger sans toucher aux données', async () => {
        await premierChargement('2026-06-01T09:00:00.000Z', projet('A', 3));

        deposer(new File(['pas du json'], 'photo.json'));
        await vi.waitFor(() => expect(el('error').textContent).toContain('photo.json'));

        deposer(new File(['{}'], 'autre.json'));
        await vi.waitFor(() => expect(el('error').textContent).toContain('favori de collecte'));

        expect(briques()).toEqual({ A: 3 });
    });

    it('ne prend pas un lien tiré sur la page pour un fichier', () => {
        const evenement = new Event('drop', { cancelable: true });
        evenement.dataTransfer = { types: ['text/uri-list'], files: [] };
        document.dispatchEvent(evenement);

        expect(evenement.defaultPrevented).toBe(false);
    });
});

describe('une collecte où un projet a disparu', () => {
    beforeEach(async () => {
        await premierChargement('2026-06-01T09:00:00.000Z', projet('A', 1), projet('B', 1));
        deposer(fichier('2026-07-01T09:00:00.000Z', projet('A', 9), projet('C', 5)));
        await vi.waitFor(() => expect(state.get('modal').isOpen).toBe(true));
    });

    it('attend la réponse avant de vérifier les statuts', async () => {
        await new Promise(r => { setTimeout(r, 30); });
        expect(verifications).toHaveLength(0);
        expect(el('deletionList').textContent).toBe('Projet B');

        el('confirmDeleteBtn').click();
        await verificationLancee(0);

        expect(cibles(0).sort()).toEqual(['A', 'C']);
        terminer(0);
        await verificationFinie();
    });

    it('garde la nouvelle collecte une fois les statuts vérifiés', async () => {
        el('confirmDeleteBtn').click();
        await verificationLancee(0);
        terminer(0, { C: { id: 'C', suivi: true, statut: 'defaulted', impayees: 2 } });
        await verificationFinie();

        expect(briques()).toEqual({ A: 9, C: 5 });
        expect(loadFromLocalStorage().statuts.C.impayees).toBe(2);
        expect(loadFromLocalStorage().savedAt).toBe('2026-07-01T09:00:00.000Z');
    });

    it('garde aussi le projet disparu si on le demande', async () => {
        el('keepItemsBtn').click();
        await verificationLancee(0);
        terminer(0);
        await verificationFinie();

        expect(briques()).toEqual({ A: 9, B: 1, C: 5 });
    });

    it('dit ce qui a changé depuis la collecte précédente', async () => {
        el('confirmDeleteBtn').click();
        await verificationLancee(0);
        terminer(0);
        await verificationFinie();

        expect(visible('evolutionSection')).toBe(true);
        expect(document.querySelector('[data-evolution="nouveaux"]').nextElementSibling.textContent).toBe('Projet C');
        expect(document.querySelector('[data-evolution="disparus"]').nextElementSibling.textContent).toBe('Projet B');
    });
});

describe('une collecte chargée pendant une vérification', () => {
    it('n\'est pas écrasée, et ses nouveaux projets sont vérifiés à leur tour', async () => {
        deposer(fichier('2026-06-01T09:00:00.000Z', projet('A', 1)));
        await verificationLancee(0);

        deposer(fichier('2026-07-01T09:00:00.000Z', projet('A', 9), projet('C', 5)));
        await vi.waitFor(() => expect(briques()).toEqual({ A: 9, C: 5 }));

        terminer(0, { A: { id: 'A', suivi: false } });
        await verificationLancee(1);
        expect(cibles(1)).toEqual(['C']);
        terminer(1, { C: { id: 'C', suivi: false } });
        await verificationFinie();

        expect(briques()).toEqual({ A: 9, C: 5 });
        expect(Object.keys(loadFromLocalStorage().statuts).sort()).toEqual(['A', 'C']);
    });
});

describe('le relevé précédent', () => {
    it('survit au rechargement du même fichier, et s\'efface avec le reste', async () => {
        await premierChargement('2026-06-01T09:00:00.000Z', projet('A', 1));
        expect(lireRelevePrecedent()).toBeNull();

        await premierChargement('2026-07-01T09:00:00.000Z', projet('A', 2));
        await premierChargement('2026-07-01T09:00:00.000Z', projet('A', 2));
        expect(lireRelevePrecedent().date).toBe('2026-06-01T09:00:00.000Z');

        clearLocalStorage();
        expect(lireRelevePrecedent()).toBeNull();
    });
});

describe('le cookie de session', () => {
    const charger = (valeur) => {
        el('apiTokenInput').value = valeur;
        el('fetchApiDataBtn').click();
    };
    const COOKIE = 'cf_clearance=x; __Secure-better-auth.session_token=y';

    it('dit ce qui manque plutôt que d\'appeler Bricks', () => {
        fetch.mockClear();

        charger('');
        expect(el('error').textContent).toContain('coller votre cookie');
        charger('autre=1');
        expect(el('error').textContent).toContain('session_token');

        expect(fetch).not.toHaveBeenCalled();
    });

    it('rend le bouton et montre l\'erreur quand Bricks ne répond pas', async () => {
        charger(COOKIE);
        expect(el('fetchApiDataBtn').disabled).toBe(true);

        await vi.waitFor(() => expect(el('fetchApiDataBtn').disabled).toBe(false));
        expect(visible('error')).toBe(true);
        expect(visible('apiLoadingMessage')).toBe(false);
    });

    it('charge le portefeuille, puis oublie le cookie', async () => {
        const reponses = {
            '/projects/financed': brut(projet('A', 4)).financed,
            '/projects': brut().projets,
            '/investor/portfolio/properties/highlighted-updates': [],
            '/investor/portfolio/revenue': brut().revenus,
            '/wallet-transactions': { data: [] }
        };
        fetch.mockImplementation(async (url) => {
            const chemin = new URL(url, 'http://x').pathname.replace('/api', '');
            return new Response(JSON.stringify(reponses[chemin]), {
                status: 200, headers: { 'Content-Type': 'application/json' }
            });
        });

        charger(COOKIE);
        await verificationLancee(0);
        terminer(0);
        await verificationFinie();

        expect(briques()).toEqual({ A: 4 });
        expect(el('apiTokenInput').value).toBe('');
        fetch.mockImplementation(async () => { throw new Error('hors ligne'); });
    });
});

describe('les commandes de la page', () => {
    beforeEach(() => premierChargement('2026-06-01T09:00:00.000Z', projet('A', 3), projet('B', 1)));

    it('filtre le registre depuis un menu, une tuile et la recherche', async () => {
        const fiches = () => document.querySelectorAll('#propertiesList .property-card').length;

        el('propertyFilter').value = 'refunded';
        el('propertyFilter').dispatchEvent(new Event('change'));
        expect(fiches()).toBe(0);
        document.querySelector('[data-action="reinitialiser"]').click();
        expect(fiches()).toBe(2);

        document.querySelector('[data-risque="procedure"]').click();
        expect(el('propertyWarningFilter').value).toBe('risk-procedure');
        document.querySelector('[data-action="reinitialiser"]').click();

        el('propertySearch').value = 'Projet A';
        el('propertySearch').dispatchEvent(new Event('input'));
        await vi.waitFor(() => expect(fiches()).toBe(1));
        el('propertySearch').value = '';
        el('propertySearch').dispatchEvent(new Event('input'));
        await vi.waitFor(() => expect(fiches()).toBe(2));
    });

    it('rejoue la simulation à chaque hypothèse, capital rendu compris', () => {
        const saisir = (id, valeur) => {
            el(id).value = valeur;
            el(id).dispatchEvent(new Event('input'));
        };
        saisir('simHorizon', 10);
        const avant = el('simResultats').textContent;

        el('simReplacer').checked = false;
        el('simReplacer').dispatchEvent(new Event('change'));

        expect(el('simResultats').textContent).not.toBe(avant);
        expect(el('simResultats').textContent).toContain('encore placé');

        el('simReplacer').checked = true;
        el('simReset').click();
        expect(el('simResultats').textContent).not.toContain('encore placé');
    });

    it('n\'exporte en CSV qu\'après accord, et seulement ce qui est filtré', async () => {
        let contenu = null;
        URL.createObjectURL = vi.fn(blob => { contenu = blob; return 'blob:x'; });
        URL.revokeObjectURL = vi.fn();
        const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        confirm.mockReturnValueOnce(false);
        el('csvRegistreBtn').click();
        expect(contenu).toBeNull();

        el('csvRegistreBtn').click();
        const texte = await contenu.text();
        expect(texte).toContain('Projet A');
        expect(texte).toContain('Projet B');
        expect(clic).toHaveBeenCalledOnce();
        clic.mockRestore();
    });

    it('n\'efface les données qu\'après accord', () => {
        confirm.mockReturnValueOnce(false);
        el('resetCacheBtn').click();

        expect(briques()).toEqual({ A: 3, B: 1 });
    });

    it('montre le retour en haut une fois la page descendue', () => {
        window.scrollTo = vi.fn();
        document.documentElement.scrollTop = 300;
        window.dispatchEvent(new Event('scroll'));
        expect(el('scrollToTopBtn').style.display).toBe('block');

        el('scrollToTopBtn').click();
        expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));

        document.documentElement.scrollTop = 0;
        window.dispatchEvent(new Event('scroll'));
        expect(el('scrollToTopBtn').style.display).toBe('none');
    });
});
