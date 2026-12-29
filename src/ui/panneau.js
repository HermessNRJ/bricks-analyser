/**
 * Panneau de chargement, replié puis rouvert
 *
 * Une fois le tableau affiché, les étapes de collecte n'ont plus à occuper
 * l'écran. Mais elles resservent à chaque mise à jour : un bouton les rouvre,
 * et un chargement réussi les replie.
 */

import { logger, LOG_CATEGORIES } from '../utils/logger.js';

const COMMANDES = ['majDonneesBtn', 'refreshStatusBtn', 'exportBtn', 'resetCacheBtn'];

/**
 * Découvre des commandes qui n'ont de sens qu'avec des données
 * @param {Array<string>} [identifiants] - Commandes à montrer, toutes par défaut
 */
export function montrerCommandes(identifiants = COMMANDES) {
    identifiants.forEach(id => document.getElementById(id)?.classList.remove('hidden'));
}

/**
 * Ouvre ou referme les étapes de collecte sous les commandes
 * @param {boolean} ouvert - État voulu
 */
export function ouvrirPanneau(ouvert) {
    document.getElementById('uploadSection')?.classList.toggle('est-rouverte', ouvert);
    document.getElementById('majDonneesBtn')?.setAttribute('aria-expanded', String(ouvert));
}

/**
 * Branche le bouton de mise à jour
 */
export function setupPanneau() {
    const bouton = document.getElementById('majDonneesBtn');

    // Absent de la vitrine, qui n'a rien à mettre à jour
    if (!bouton) {
        return;
    }

    bouton.addEventListener('click', () => {
        ouvrirPanneau(bouton.getAttribute('aria-expanded') !== 'true');
    });

    logger.debug(LOG_CATEGORIES.EVENT, 'Update panel configured');
}
