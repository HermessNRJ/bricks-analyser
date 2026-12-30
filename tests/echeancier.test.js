import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { construireEcheancier, ecartEnMois, remboursementsParRang } from '../src/business/echeancier.js';
import { afficherEcheancier } from '../src/ui/echeancier.js';

const p = (id, refundDate, investment, reste = {}) =>
    ({ id, name: `Projet ${id}`, refundDate, investment, isRefunded: false, niveauRisque: 'sain', ...reste });

const portefeuille = [
    p('a', '2026-03', 100),
    p('b', '2026-03', 300, { niveauRisque: 'procedure' }),
    p('c', '2027-06', 50),
    p('d', '2025-01', 70, { niveauRisque: 'impaye' }),
    p('e', null, 30),
    p('f', '2026-04', 0, { isRefunded: true })
];

describe('construireEcheancier', () => {
    const echeancier = construireEcheancier(portefeuille, '2026-01');

    it('range les mois dans l\'ordre et cumule leur capital', () => {
        expect(echeancier.mois.map(m => [m.mois, m.capital])).toEqual([['2026-03', 400], ['2027-06', 50]]);
        expect(echeancier.mois[0].projets.map(x => x.id)).toEqual(['b', 'a']);
        expect(echeancier.mois[0].enDifficulte).toBe(300);
    });

    it('met à part les dates dépassées et absentes, sans rien perdre du total', () => {
        expect(echeancier.depassees.capital).toBe(70);
        expect(echeancier.sansDate.capital).toBe(30);
        expect(echeancier.total).toBe(550);
    });

    it('garde le mois en cours parmi les mois à venir', () => {
        expect(construireEcheancier([p('a', '2026-01', 10)], '2026-01').mois).toHaveLength(1);
    });

    it('traduit les mois en rangs de simulation, le mois en cours tombant au premier', () => {
        expect(remboursementsParRang(echeancier, '2026-01')).toEqual({ 2: 400, 17: 50 });
        expect(remboursementsParRang(construireEcheancier([p('a', '2026-01', 10)], '2026-01'), '2026-01'))
            .toEqual({ 1: 10 });
        expect(ecartEnMois('2025-11', '2026-02')).toBe(3);
    });
});

describe('afficherEcheancier', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 0, 15));
        document.body.innerHTML = `
            <section id="echeancierSection" class="hidden">
                <p id="echeancierResume"></p><table><tbody id="echeancierCorps"></tbody></table>
            </section>`;
    });
    afterEach(() => vi.useRealTimers());

    it('écrit une ligne par mois, encadrée de ce qui n\'a pas de date à venir', () => {
        afficherEcheancier(portefeuille);

        const entetes = [...document.querySelectorAll('tbody th')].map(e => e.textContent);
        expect(entetes).toEqual(['Date dépassée', 'Mars 2026', 'Juin 2027', 'Sans date annoncée']);
        expect(document.getElementById('echeancierSection').classList.contains('hidden')).toBe(false);

        const resume = document.getElementById('echeancierResume').textContent;
        expect(resume).toContain('400,00');
        expect(resume).toContain('70,00');
    });

    it('échappe les noms venus de l\'API', () => {
        afficherEcheancier([p('x', '2026-05', 10, { name: '<img src=x onerror=alert(1)>' })]);

        expect(document.querySelector('tbody img')).toBeNull();
    });

    it('se cache quand aucun capital n\'est engagé', () => {
        afficherEcheancier([]);

        expect(document.getElementById('echeancierSection').classList.contains('hidden')).toBe(true);
    });
});
