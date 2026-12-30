import { describe, it, expect, beforeEach } from 'vitest';
import { releverPortefeuille, comparerAuReleve } from '../src/business/evolution.js';
import { afficherEvolution } from '../src/ui/evolution.js';

const p = (id, niveauRisque = 'sain', reste = {}) =>
    ({ id, name: `Projet ${id}`, investment: 100, isRefunded: false, niveauRisque, suivi: { id }, ...reste });

const comparer = (avant, apres) =>
    comparerAuReleve(JSON.parse(JSON.stringify(releverPortefeuille(avant, '2026-01-10T08:00:00.000Z'))), apres);

const ids = (liste) => liste.map(e => e.id);

describe('comparerAuReleve', () => {
    it('range chaque projet dans une seule rubrique', () => {
        const evolution = comparer(
            [p('pire', 'impaye'), p('mieux', 'procedure'), p('solde'), p('parti'), p('stable', 'impaye')],
            [p('pire', 'procedure'), p('mieux', 'signale'), p('solde', 'sain', { isRefunded: true }),
                p('neuf'), p('stable', 'impaye')]
        );

        expect(ids(evolution.aggraves)).toEqual(['pire']);
        expect(ids(evolution.ameliores)).toEqual(['mieux']);
        expect(ids(evolution.soldes)).toEqual(['solde']);
        expect(ids(evolution.nouveaux)).toEqual(['neuf']);
        expect(ids(evolution.disparus)).toEqual(['parti']);
    });

    it('ne prend pas un simple signalement pour un incident', () => {
        expect(comparer([p('a', 'sain')], [p('a', 'signale')]).aggraves).toEqual([]);
    });

    it('ne compare pas un niveau officiel à un niveau déduit des alertes', () => {
        const evolution = comparer([p('a', 'sain', { suivi: null })], [p('a', 'procedure')]);

        expect(evolution.aggraves).toEqual([]);
    });

    it('ne dit rien d\'un projet soldé depuis longtemps', () => {
        const solde = p('a', 'sain', { isRefunded: true });

        expect(comparer([solde], [solde]).soldes).toEqual([]);
        expect(comparer([solde], []).disparus).toEqual([]);
    });

    it('rend null sans relevé', () => {
        expect(comparerAuReleve(null, [p('a')])).toBeNull();
    });
});

describe('afficherEvolution', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <section id="evolutionSection" class="hidden">
                <p id="evolutionResume"></p><dl id="evolutionListe"></dl>
            </section>`;
    });

    it('nomme les projets concernés, échappés', () => {
        afficherEvolution(comparer([p('a')], [p('a', 'procedure', { name: '<b>Villa</b>' })]));

        expect(document.querySelector('dt').textContent).toBe('Incident nouveau ou aggravé (1)');
        expect(document.querySelector('.evolution-projet').textContent).toBe('<b>Villa</b>');
        expect(document.getElementById('evolutionResume').textContent).toContain('10 janvier 2026');
    });

    it('dit que rien n\'a changé plutôt que de se taire', () => {
        afficherEvolution(comparer([p('a')], [p('a')]));

        expect(document.getElementById('evolutionSection').classList.contains('hidden')).toBe(false);
        expect(document.getElementById('evolutionResume').textContent).toContain('aucun projet n\'a changé');
    });

    it('se cache sans relevé précédent', () => {
        afficherEvolution(null);

        expect(document.getElementById('evolutionSection').classList.contains('hidden')).toBe(true);
    });
});
