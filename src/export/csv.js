/**
 * Export CSV du registre et des revenus annuels
 *
 * Point-virgule et virgule décimale : c'est ce qu'attend un tableur réglé en
 * français, qui lirait sinon « 1.5 » comme un 1er mai. La marque d'ordre des
 * octets en tête lui dit que le fichier est en UTF-8, accents compris.
 */

import { LIBELLES_RISQUE } from '../business/riskAnalysis.js';

const SEPARATEUR = ';';

/**
 * Écrit une cellule
 *
 * Un texte commençant par « = », « + », « - » ou « @ » serait exécuté comme une
 * formule à l'ouverture. Les noms et adresses viennent de l'API : une apostrophe
 * les ramène à du texte. Les nombres, eux, passent tels quels, signe compris.
 *
 * @param {*} valeur - Nombre, texte, null ou undefined
 * @returns {string} Cellule prête à joindre
 */
export function cellule(valeur) {
    if (valeur === null || valeur === undefined) {
        return '';
    }

    if (typeof valeur === 'number') {
        return Number.isFinite(valeur) ? String(Math.round(valeur * 100) / 100).replace('.', ',') : '';
    }

    const texte = String(valeur);
    const sur = /^[\s]*[=+\-@]/.test(texte) ? `'${texte}` : texte;

    return /[";\r\n]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur;
}

/**
 * Assemble un document CSV
 * @param {string[]} entetes - Titres des colonnes
 * @param {Array<Array>} lignes - Valeurs
 * @returns {string} Document complet
 */
function assembler(entetes, lignes) {
    return '\uFEFF' + [entetes, ...lignes]
        .map(ligne => ligne.map(cellule).join(SEPARATEUR))
        .join('\r\n') + '\r\n';
}

const STATUTS = { financed: 'Active', ongoing: 'En financement', upcoming: 'À venir' };

/**
 * Registre des propriétés
 * @param {Array} properties - Propriétés à écrire, dans l'ordre voulu
 * @returns {string} Document CSV
 */
export function csvRegistre(properties) {
    return assembler(
        ['Nom', 'Adresse', 'Pays', 'Région', 'Département', 'Statut', 'Suivi', 'Briques',
            'Capital engagé (€)', 'Rendement annuel brut (%)', 'Revenu mensuel net attendu (€)',
            'Premier versement', 'Remboursement annoncé'],
        properties.map(p => [
            p.name, p.address, p.country, p.geo?.region, p.geo?.departement,
            p.isRefunded ? 'Remboursée' : (STATUTS[p.projectStatus] || p.projectStatus),
            p.isRefunded ? '' : LIBELLES_RISQUE[p.niveauRisque],
            p.ownedBricks, p.investment, p.yearlyReturn, p.monthlyRevenue,
            p.revenueStartDate, p.refundDate
        ])
    );
}

/**
 * Revenus par année civile
 *
 * Une source qui n'a pas été lue laisse ses cellules vides : un zéro dirait
 * qu'il n'y a rien eu, ce que personne n'a vérifié.
 *
 * @param {Object} revenusReels - Revenus calculés, avec parAnnee
 * @returns {string} Document CSV
 */
export function csvRevenus(revenusReels) {
    const { parAnnee, capital, apports } = revenusReels;

    return assembler(
        ['Année', 'Coupons versés (€)', 'dont coupons étrangers (€)', 'Impôt prélevé (€)',
            'Impôt à venir estimé (€)', 'Parrainage brut (€)', 'Solde boosté brut (€)',
            'Capital remboursé (€)', 'Versé de votre poche (€)'],
        Object.keys(parAnnee).sort().map(annee => {
            const a = parAnnee[annee];
            return [
                annee, a.coupons, a.etranger, a.impot, a.impotAVenir, a.parrainage, a.boost,
                capital ? a.capital : null, apports ? a.apport : null
            ];
        })
    );
}
