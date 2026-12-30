/**
 * Quand le capital encore engagé est censé revenir
 *
 * Chaque projet annonce une durée : ajoutée au premier versement, elle donne le
 * mois de son remboursement. C'est la date déjà écrite sur chaque fiche ; ici
 * elle est mise bout à bout, pour voir ce qui revient et quand.
 *
 * C'est un calendrier annoncé, pas une prévision. Bricks rembourse parfois
 * avant l'horizon, un projet en défaut remboursera après, ou moins. Trois
 * choses sont donc comptées à part plutôt que fondues dans le total : les
 * échéances déjà passées, les projets sans date, et le capital en difficulté.
 *
 * Le montant est le capital ENCORE engagé, posé en entier au dernier mois. Une
 * part revient en réalité au fil des coupons, au rythme de l'amortissement.
 */

import { getCurrentMonthYYYYMM, isValidYYYYMM } from '../utils/dateHelpers.js';
import { NIVEAUX_RISQUE } from './riskAnalysis.js';

const EN_DIFFICULTE = [NIVEAUX_RISQUE.PROCEDURE, NIVEAUX_RISQUE.IMPAYE];

/** Regroupement vide, prêt à recevoir des projets */
const groupe = () => ({ capital: 0, enDifficulte: 0, projets: [] });

/**
 * Ajoute un projet à un regroupement
 * @param {Object} cible - Regroupement à compléter
 * @param {Object} propriete - Propriété détenue
 */
function ajouter(cible, propriete) {
    cible.capital += propriete.investment;
    cible.projets.push({ id: propriete.id, nom: propriete.name, capital: propriete.investment });

    if (EN_DIFFICULTE.includes(propriete.niveauRisque)) {
        cible.enDifficulte += propriete.investment;
    }
}

/**
 * Range le capital engagé selon son mois de remboursement annoncé
 *
 * @param {Array} properties - Propriétés, porteuses de refundDate
 * @param {string} [moisCourant] - Mois de référence, YYYY-MM
 * @returns {{mois: Array, depassees: Object, sansDate: Object, total: number}}
 *   Mois à venir dans l'ordre, puis ce qui n'a pas pu y être rangé
 */
export function construireEcheancier(properties, moisCourant = getCurrentMonthYYYYMM()) {
    const parMois = {};
    const depassees = groupe();
    const sansDate = groupe();
    let total = 0;

    (properties || []).forEach(p => {
        if (p.isRefunded || !(p.investment > 0)) {
            return;
        }

        total += p.investment;

        if (!isValidYYYYMM(p.refundDate)) {
            ajouter(sansDate, p);
        } else if (p.refundDate < moisCourant) {
            ajouter(depassees, p);
        } else {
            ajouter(parMois[p.refundDate] ||= groupe(), p);
        }
    });

    const parCapital = (a, b) => b.capital - a.capital;
    [depassees, sansDate, ...Object.values(parMois)].forEach(g => g.projets.sort(parCapital));

    return {
        mois: Object.keys(parMois).sort().map(mois => ({ mois, ...parMois[mois] })),
        depassees,
        sansDate,
        total
    };
}

/**
 * Nombre de mois entre deux mois
 * @param {string} debut - YYYY-MM
 * @param {string} fin - YYYY-MM
 * @returns {number} Écart, négatif si fin précède debut
 */
export function ecartEnMois(debut, fin) {
    const [a1, m1] = debut.split('-').map(Number);
    const [a2, m2] = fin.split('-').map(Number);

    return (a2 - a1) * 12 + (m2 - m1);
}

/**
 * Traduit l'échéancier en rangs de mois pour le simulateur
 *
 * Le premier mois simulé est le prochain : une échéance du mois en cours y
 * tombe aussi. Ce qui est dépassé ou sans date n'a pas de rang, et reste engagé
 * tout au long de la simulation.
 *
 * @param {Object} echeancier - Sortie de construireEcheancier
 * @param {string} [moisCourant] - Mois de référence, YYYY-MM
 * @returns {Object} Capital rendu, { rang: euros }
 */
export function remboursementsParRang(echeancier, moisCourant = getCurrentMonthYYYYMM()) {
    const parRang = {};

    echeancier.mois.forEach(({ mois, capital }) => {
        const rang = Math.max(1, ecartEnMois(moisCourant, mois));
        parRang[rang] = (parRang[rang] || 0) + capital;
    });

    return parRang;
}
