/**
 * Bandeau « Depuis la collecte précédente »
 */

import { escapeHtml } from '../utils/html.js';
import { focusProperty } from './registre.js';

/** Dans l'ordre où l'on veut les lire : ce qui va mal d'abord */
const RUBRIQUES = [
    ['aggraves', 'Incident nouveau ou aggravé'],
    ['ameliores', 'Situation améliorée'],
    ['soldes', 'Remboursé'],
    ['nouveaux', 'Entré au portefeuille'],
    ['disparus', 'Sorti du portefeuille']
];

/**
 * Compose une rubrique, chaque projet menant à sa fiche
 * @param {string} cle - Clé de l'évolution
 * @param {string} libelle - Libellé de la rubrique
 * @param {Array} projets - Projets { id, nom }
 * @returns {string} HTML de la rubrique
 */
function rubrique(cle, libelle, projets) {
    // Un projet sorti du portefeuille n'a plus de fiche où aller
    const noms = projets.map(p => (cle === 'disparus'
        ? `<span>${escapeHtml(p.nom)}</span>`
        : `<button type="button" class="evolution-projet" data-property-id="${escapeHtml(p.id)}">${escapeHtml(p.nom)}</button>`));

    return `<dt data-evolution="${cle}">${libelle} (${projets.length})</dt><dd>${noms.join(', ')}</dd>`;
}

/**
 * Affiche ce qui a changé, ou dit que rien n'a changé
 * @param {Object|null} evolution - Sortie de comparerAuReleve
 */
export function afficherEvolution(evolution) {
    const section = document.getElementById('evolutionSection');
    const liste = document.getElementById('evolutionListe');
    const resume = document.getElementById('evolutionResume');

    if (!section || !liste || !resume) {
        return;
    }

    section.classList.toggle('hidden', !evolution);

    if (!evolution) {
        liste.innerHTML = '';
        return;
    }

    const changees = RUBRIQUES.filter(([cle]) => evolution[cle].length > 0);
    const date = evolution.date
        ? `Par rapport au relevé du ${new Date(evolution.date).toLocaleDateString('fr-FR', { dateStyle: 'long' })}`
        : 'Par rapport au relevé précédent';

    resume.textContent = changees.length > 0 ? `${date}.` : `${date}, aucun projet n'a changé d'état.`;
    liste.innerHTML = changees.map(([cle, libelle]) => rubrique(cle, libelle, evolution[cle])).join('');
    liste.classList.toggle('hidden', changees.length === 0);

    if (liste.dataset.listenerAttached !== 'true') {
        liste.addEventListener('click', (evenement) => {
            const projet = evenement.target.closest('[data-property-id]');

            if (projet) {
                focusProperty(projet.dataset.propertyId);
            }
        });
        liste.dataset.listenerAttached = 'true';
    }
}
