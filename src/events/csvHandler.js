/**
 * Boutons d'export CSV du registre et des revenus annuels
 */

import { csvRegistre, csvRevenus } from '../export/csv.js';
import { telecharger } from './exportHandler.js';
import { proprietesSelectionnees } from '../ui/registre.js';
import { state } from '../core/state.js';
import { logger, LOG_CATEGORIES } from '../utils/logger.js';

/** Même question que pour l'export du tableau : une copie va quitter la page */
export const AVERTISSEMENT_CSV = 'Le fichier produit contiendra ces chiffres en clair, sans aucune protection.\n\nContinuer ?';

/**
 * Nom daté du fichier
 * @param {string} sujet - « registre » ou « revenus »
 * @param {Date} [date] - Moment de l'export
 * @returns {string} Nom de fichier
 */
export function nomCsv(sujet, date = new Date()) {
    const jour = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map(n => String(n).padStart(2, '0'))
        .join('-');

    return `bricks-${sujet}-${jour}.csv`;
}

/**
 * Branche un bouton sur un document à produire
 * @param {string} id - Identifiant du bouton
 * @param {string} sujet - Sujet, repris dans le nom du fichier
 * @param {Function} produire - Rend le document CSV
 */
function brancher(id, sujet, produire) {
    document.getElementById(id)?.addEventListener('click', () => {
        if (!confirm(AVERTISSEMENT_CSV)) {
            return;
        }

        telecharger(produire(), nomCsv(sujet), 'text/csv;charset=utf-8');
        logger.info(LOG_CATEGORIES.EVENT, 'CSV exported', { sujet });
    });
}

/**
 * Configure les exports CSV
 */
export function setupCsv() {
    // Le registre part tel qu'il est filtré et trié, toutes pages comprises
    brancher('csvRegistreBtn', 'registre', () => csvRegistre(proprietesSelectionnees()));
    brancher('csvRevenusBtn', 'revenus', () => csvRevenus(state.get('lastResults').revenusReels));
}
