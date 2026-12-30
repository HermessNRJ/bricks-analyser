import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/business/collecte.js', () => ({
    validerEnveloppe: vi.fn(() => ({ valide: true })),
    traiterCollecte: vi.fn(async () => ({ manquantes: [] })),
    decrireManques: vi.fn(() => ''),
    dateCollecte: vi.fn(),
    FAVORI_ANCIEN: 'favori ancien'
}));
vi.mock('../src/events/statusHandler.js', () => ({ rafraichirStatuts: vi.fn() }));
vi.mock('../src/business/processor.js', () => ({}));

import { traiterCollecte } from '../src/business/collecte.js';
import { setupPanneau, montrerCommandes, ouvrirPanneau } from '../src/ui/panneau.js';
import { setupFichierHandler } from '../src/events/fichierHandler.js';

const section = () => document.getElementById('uploadSection');
const bouton = () => document.getElementById('majDonneesBtn');

beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = `
        <section id="uploadSection" class="est-repliee">
            <button id="majDonneesBtn" class="hidden" aria-expanded="false"></button>
            <button id="resetCacheBtn" class="hidden"></button>
            <div id="error" class="hidden"></div>
            <input type="file" id="collecteFichier">
        </section>
        <main id="ailleurs"></main>`;
});

describe('le panneau de chargement', () => {
    it('se rouvre et se referme par son bouton, qui annonce son état', () => {
        setupPanneau();

        bouton().click();
        expect(section().classList.contains('est-rouverte')).toBe(true);
        expect(bouton().getAttribute('aria-expanded')).toBe('true');

        bouton().click();
        expect(section().classList.contains('est-rouverte')).toBe(false);
    });

    it('ne découvre que les commandes demandées', () => {
        montrerCommandes(['resetCacheBtn']);

        expect(document.getElementById('resetCacheBtn').classList.contains('hidden')).toBe(false);
        expect(bouton().classList.contains('hidden')).toBe(true);
    });
});

describe('le dépôt d\'un fichier', () => {
    const deposer = (types, files) => {
        const evenement = new Event('drop', { bubbles: true, cancelable: true });
        evenement.dataTransfer = { types, files };
        document.getElementById('ailleurs').dispatchEvent(evenement);
        return evenement;
    };

    it('vaut sur toute la page, replie le panneau et nomme un favori ancien', async () => {
        setupFichierHandler();
        ouvrirPanneau(true);

        const evenement = deposer(['Files'], [{ name: 'bricks.json', text: async () => '{"brut":{}}' }]);

        expect(evenement.defaultPrevented).toBe(true);
        await vi.waitFor(() => expect(section().classList.contains('est-rouverte')).toBe(false));
        expect(traiterCollecte).toHaveBeenCalledTimes(1);
        expect(document.getElementById('error').textContent).toBe('favori ancien');
    });

    it('ignore ce qui n\'est pas un fichier, comme le lien du favori', () => {
        const avant = traiterCollecte.mock.calls.length;
        const evenement = deposer(['text/uri-list'], []);

        expect(evenement.defaultPrevented).toBe(false);
        expect(traiterCollecte.mock.calls.length).toBe(avant);
    });
});
