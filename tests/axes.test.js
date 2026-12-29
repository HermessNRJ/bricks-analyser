import { describe, it, expect } from 'vitest';
import { nommerMois, eurosAxe, titreMois, entreesLegende } from '../src/charts/axes.js';
import { teinteRendement } from '../src/charts/treemapChart.js';
import { reperesAxe } from '../src/charts/forecastChart.js';

const espaces = texte => texte.replace(/\s/g, ' ');

describe('axes des graphiques', () => {
    it('écrit les mois en français', () => {
        expect(nommerMois('2025-09')).toBe('sept. 25');
        expect(nommerMois('2025-09', 'long')).toBe('septembre 2025');
        expect(nommerMois('3 ans')).toBe('3 ans');
        expect(titreMois([])).toBe('');
    });

    it('ne montre des centimes que s\'il y en a', () => {
        expect(espaces(eurosAxe(600))).toBe('600 €');
        expect(espaces(eurosAxe(2.5))).toBe('2,50 €');
    });

    it('donne à chaque entrée de légende une couleur de texte', () => {
        const chart = {
            config: { type: 'line' },
            data: { datasets: [
                { label: 'Perçu (€)', borderColor: '#111111' },
                { label: 'Attendu', borderColor: '#222222', borderDash: [6, 4] }
            ] },
            isDatasetVisible: () => true
        };
        const [plein, pointille] = entreesLegende(chart);

        expect(plein).toMatchObject({ text: 'Perçu', fillStyle: '#111111', hidden: false });
        expect(plein.fontColor).toBeTruthy();
        expect(pointille).toMatchObject({ fillStyle: 'transparent', strokeStyle: '#222222' });
    });

    it('nomme au plus une dizaine de repères, le dernier compris', () => {
        const mois = Array.from({ length: 51 }, (_, i) => i * 12);
        const reperes = reperesAxe(mois, 600);

        expect(reperes.size).toBeLessThanOrEqual(11);
        expect(reperes.has(600)).toBe(true);
        expect(reperesAxe([0, 6, 12, 18, 24, 30, 36], 36)).toEqual(new Set([0, 12, 24, 36]));
    });

    it('garde une encre lisible du plus faible au plus fort rendement', () => {
        expect(teinteRendement(7, 7, 13)).toEqual({ fond: 'rgb(220, 235, 226)', encre: '#000000' });
        expect(teinteRendement(13, 7, 13)).toEqual({ fond: 'rgb(31, 111, 74)', encre: '#ffffff' });
        // Un seul taux dans le portefeuille : pas de division par zéro
        expect(teinteRendement(10, 10, 10).fond).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    });
});
