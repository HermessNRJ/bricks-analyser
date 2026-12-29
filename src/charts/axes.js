/**
 * Ce que tous les graphiques partagent : mois, montants, légende, proportions
 *
 * Chaque module écrivait les siens. On lisait « 600€ » à côté de « 140,00 € »,
 * et des mois en « 2025-09 », penchés faute de place.
 */

import { couleur } from './theme.js';

/** En deçà de cette largeur de fenêtre, un graphique plat devient illisible */
const LARGEUR_TELEPHONE = 640;

/**
 * Écrit un mois comme on le dit
 * @param {string} mois - Mois au format YYYY-MM
 * @param {'court'|'long'} [forme] - « sept. 25 » sur un axe, « septembre 2025 » ailleurs
 * @returns {string} Mois lisible, ou la valeur reçue si ce n'est pas un mois
 */
export function nommerMois(mois, forme = 'court') {
    if (!/^\d{4}-\d{2}$/.test(mois)) {
        return mois;
    }

    const [annee, index] = mois.split('-').map(Number);

    return new Date(annee, index - 1, 1).toLocaleDateString('fr-FR', forme === 'long'
        ? { month: 'long', year: 'numeric' }
        : { month: 'short', year: '2-digit' });
}

/**
 * Montant d'une graduation : sans décimales tant qu'elles seraient nulles
 * @param {number} montant - Valeur de la graduation
 * @returns {string} Montant en euros
 */
export function eurosAxe(montant) {
    const decimales = Number.isInteger(montant) ? 0 : 2;

    return montant.toLocaleString('fr-FR', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: decimales,
        maximumFractionDigits: decimales
    });
}

/**
 * Montant d'une infobulle, au centime
 * @param {number} montant - Valeur exacte
 * @returns {string} Montant en euros
 */
export function euros(montant) {
    return montant.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
}

/**
 * Axe des mois : horizontal, sans trait vertical
 *
 * Chart.js espace les étiquettes lui-même ; les tenir droites l'oblige à en
 * retirer plutôt qu'à les pencher.
 *
 * @returns {Object} Options de l'axe x
 */
export function axeMois() {
    return {
        grid: { display: false },
        ticks: {
            autoSkip: true,
            autoSkipPadding: 14,
            maxRotation: 0,
            callback(valeur) {
                return nommerMois(this.getLabelForValue(valeur));
            }
        }
    };
}

/**
 * Axe des montants
 * @returns {Object} Options de l'axe y
 */
export function axeEuros() {
    return {
        beginAtZero: true,
        border: { display: false },
        ticks: { maxTicksLimit: 7, callback: eurosAxe }
    };
}

/**
 * Titre d'infobulle : le mois en toutes lettres
 * @param {Array} articles - Points survolés
 * @returns {string} Titre
 */
export function titreMois(articles) {
    return articles.length > 0 ? nommerMois(articles[0].label, 'long') : '';
}

/**
 * Rapport largeur / hauteur : plus haut sur un téléphone, où la légende et les
 * axes ne laissaient qu'une centaine de pixels au tracé
 * @returns {number} Rapport attendu par Chart.js
 */
export function proportion() {
    return globalThis.innerWidth < LARGEUR_TELEPHONE ? 1.1 : 4 / 3;
}

/**
 * Entrées de légende, de la même forme que celles du mur
 *
 * Un carré plein pour une série, un carré évidé pour une série en pointillé. La
 * couleur du texte est donnée ici : Chart.js ne l'ajoute pas aux entrées qu'on
 * fabrique soi-même, et le canevas retombe alors sur du noir.
 *
 * @param {Object} chart - Instance Chart.js
 * @returns {Array<Object>} Entrées de légende
 */
export function entreesLegende(chart) {
    return chart.data.datasets.map((serie, i) => {
        const ligne = chart.config.type === 'line';
        const teinte = ligne ? serie.borderColor : serie.backgroundColor;

        return {
            text: serie.label.replace(/ \(€\)$/, ''),
            fontColor: couleur('--ink-muted'),
            fillStyle: serie.borderDash ? 'transparent' : teinte,
            strokeStyle: teinte,
            lineWidth: serie.borderDash ? 2 : 0,
            borderRadius: 2,
            hidden: !chart.isDatasetVisible(i),
            datasetIndex: i
        };
    });
}
