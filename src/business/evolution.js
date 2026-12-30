/**
 * Ce qui a changé depuis la collecte précédente
 *
 * Une collecte remplace la précédente : un projet passé en défaut entre les
 * deux se fondait dans les compteurs, et il fallait se souvenir des anciens
 * pour s'en apercevoir. On garde donc du relevé précédent le strict nécessaire
 * à la comparaison — un nom, un niveau de risque, un montant par projet.
 */

import { NIVEAUX_RISQUE } from './riskAnalysis.js';

const { SAIN, SIGNALE, IMPAYE, PROCEDURE } = NIVEAUX_RISQUE;

/** Du plus bénin au plus grave. Un simple signalement n'est pas un incident. */
const GRAVITE = { [SAIN]: 0, [SIGNALE]: 0, [IMPAYE]: 1, [PROCEDURE]: 2 };

/**
 * Réduit un portefeuille à ce que la comparaison demande
 * @param {Array} properties - Propriétés calculées
 * @param {string|null} date - Date ISO de la collecte
 * @returns {{date: string|null, projets: Object}} Relevé, prêt à enregistrer
 */
export function releverPortefeuille(properties, date) {
    const projets = {};

    (properties || []).forEach(p => {
        projets[p.id] = {
            nom: p.name,
            capital: p.investment,
            solde: Boolean(p.isRefunded),
            risque: p.niveauRisque,
            // Avec ou sans suivi officiel, le niveau ne se déduit pas de la même
            // source : les comparer inventerait des incidents.
            suivi: Boolean(p.suivi)
        };
    });

    return { date, projets };
}

/**
 * Compare le portefeuille affiché au relevé précédent
 *
 * @param {Object|null} releve - Sortie de releverPortefeuille
 * @param {Array} properties - Propriétés affichées
 * @returns {Object|null} Listes de { id, nom }, null sans relevé à comparer
 */
export function comparerAuReleve(releve, properties) {
    if (!releve?.projets) {
        return null;
    }

    const evolution = {
        date: releve.date,
        aggraves: [],
        ameliores: [],
        soldes: [],
        nouveaux: [],
        disparus: []
    };
    const presents = new Set();

    (properties || []).forEach(p => {
        const avant = releve.projets[p.id];
        const entree = { id: p.id, nom: p.name };
        presents.add(p.id);

        if (!avant) {
            evolution.nouveaux.push(entree);
            return;
        }

        if (p.isRefunded) {
            if (!avant.solde) {
                evolution.soldes.push(entree);
            }
            return;
        }

        if (avant.solde || avant.suivi !== Boolean(p.suivi)) {
            return;
        }

        const ecart = (GRAVITE[p.niveauRisque] ?? 0) - (GRAVITE[avant.risque] ?? 0);

        if (ecart > 0) {
            evolution.aggraves.push(entree);
        } else if (ecart < 0) {
            evolution.ameliores.push(entree);
        }
    });

    Object.entries(releve.projets).forEach(([id, avant]) => {
        if (!presents.has(id) && !avant.solde) {
            evolution.disparus.push({ id, nom: avant.nom });
        }
    });

    return evolution;
}
