/**
 * Affichage de l'échéancier des remboursements
 */

import { formatCurrency, formatNumber, formatMonthName } from '../utils/formatters.js';
import { getCurrentMonthYYYYMM } from '../utils/dateHelpers.js';
import { escapeHtml } from '../utils/html.js';
import { construireEcheancier, ecartEnMois } from '../business/echeancier.js';
import { pluriel } from './libelles.js';

/** Projets nommés sur une ligne ; les autres sont comptés */
const NOMS_AFFICHES = 2;

/**
 * Nomme les plus gros projets d'une ligne et compte les autres
 * @param {Array} projets - Projets de la ligne, du plus gros au plus petit
 * @returns {string} Texte échappé
 */
function nommer(projets) {
    const noms = projets.slice(0, NOMS_AFFICHES).map(p => escapeHtml(p.nom)).join(', ');
    const reste = projets.length - NOMS_AFFICHES;

    return reste > 0 ? `${noms} et ${reste} autre${pluriel(reste)}` : noms;
}

/**
 * Compose une ligne du tableau
 * @param {string} libelle - Mois ou regroupement
 * @param {Object} groupe - { capital, enDifficulte, projets }
 * @param {number|null} cumul - Cumul atteint, null hors calendrier
 * @returns {string} Ligne HTML
 */
function ligne(libelle, groupe, cumul) {
    const tous = groupe.projets.map(p => p.nom).join(', ');

    return `
        <tr>
            <th scope="row">${escapeHtml(libelle)}</th>
            <td class="echeancier-projets" title="${escapeHtml(tous)}">${nommer(groupe.projets)}</td>
            <td>${formatCurrency(groupe.capital)}</td>
            <td>${groupe.enDifficulte > 0 ? formatCurrency(groupe.enDifficulte) : '—'}</td>
            <td>${cumul === null ? '—' : formatCurrency(cumul)}</td>
        </tr>
    `;
}

/**
 * Affiche le calendrier des remboursements annoncés
 * @param {Array} properties - Liste des propriétés
 */
export function afficherEcheancier(properties) {
    const section = document.getElementById('echeancierSection');
    const corps = document.getElementById('echeancierCorps');

    if (!section || !corps) {
        return;
    }

    const courant = getCurrentMonthYYYYMM();
    const { mois, depassees, sansDate, total } = construireEcheancier(properties, courant);

    section.classList.toggle('hidden', total === 0);

    let cumul = 0;
    const lignes = mois.map(m => {
        cumul += m.capital;
        return ligne(formatMonthName(m.mois), m, cumul);
    });

    if (depassees.projets.length > 0) {
        lignes.unshift(ligne('Date dépassée', depassees, null));
    }

    if (sansDate.projets.length > 0) {
        lignes.push(ligne('Sans date annoncée', sansDate, null));
    }

    corps.innerHTML = lignes.join('');

    const resume = document.getElementById('echeancierResume');

    if (resume) {
        const annee = mois.filter(m => ecartEnMois(courant, m.mois) < 12);
        const nombre = annee.reduce((somme, m) => somme + m.projets.length, 0);
        const phrases = [nombre > 0
            ? `${formatCurrency(annee.reduce((somme, m) => somme + m.capital, 0))} annoncés sur douze mois,`
              + ` ${formatNumber(nombre)} projet${pluriel(nombre)}.`
            : 'Aucun remboursement annoncé sur douze mois.'];

        if (depassees.projets.length > 0) {
            const n = depassees.projets.length;
            phrases.push(`${formatCurrency(depassees.capital)} auraient déjà dû revenir,`
                + ` sur ${formatNumber(n)} projet${pluriel(n)} dont la date est dépassée.`);
        }

        resume.textContent = phrases.join(' ');
    }
}
