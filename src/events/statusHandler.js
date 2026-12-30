/**
 * Récupération du suivi officiel des projets
 *
 * Une requête par projet détenu : l'API de suivi n'expose pas de vue
 * d'ensemble. Les appels sont donc bornés en parallélisme, la progression est
 * affichée, et le résultat est conservé pour qu'un simple rechargement de page
 * ne relance pas la série.
 */

import { fetchProjectStatuses } from '../data/projectStatusClient.js';
import { loadFromLocalStorage, saveToLocalStorage, ECHEC_ENREGISTREMENT } from '../data/storage.js';
import { finalizeProcessing } from '../business/processor.js';
import { state } from '../core/state.js';
import { logger, LOG_CATEGORIES } from '../utils/logger.js';
import { showError, ajouterMessage } from '../ui/modals.js';

let enCours = false;

/**
 * Écrit l'état d'avancement à l'écran
 * @param {string} texte - Message à afficher, vide pour masquer
 */
function afficherProgression(texte) {
    const element = document.getElementById('statusProgress');

    if (!element) {
        return;
    }

    element.textContent = texte;
    element.classList.toggle('hidden', !texte);
}

/**
 * Complète une vérification par ce qu'on savait déjà
 *
 * Un appel en échec ne prouve rien : le remplacer par une absence ferait passer
 * un défaut connu pour un projet sans histoire. Même règle pour le contentieux
 * et les actualités, lus à part et qui peuvent manquer seuls.
 *
 * @param {string[]} cibles - Projets interrogés
 * @param {Object} obtenus - Statuts lus à l'instant
 * @param {Object} [connus] - Statuts enregistrés auparavant
 * @returns {Object} Statuts indexés par identifiant
 */
function garderLesConnus(cibles, obtenus, connus = {}) {
    const statuts = {};

    cibles.forEach(id => {
        const ancien = connus?.[id];
        const lu = obtenus[id];

        if (!lu) {
            if (ancien) statuts[id] = ancien;
            return;
        }

        statuts[id] = { ...lu };

        ['contentieux', 'actualites'].forEach(cle => {
            if (lu[cle] === null) {
                statuts[id][cle] = ancien?.[cle] ?? null;
            }
        });
    });

    return statuts;
}

/**
 * Projets à interroger, d'après le portefeuille affiché en ce moment
 *
 * Seules les propriétés encore détenues portent un risque : interroger les
 * projets soldés serait autant d'appels pour rien.
 *
 * @returns {string[]} Identifiants
 */
function ciblesCourantes() {
    return (state.get('lastResults')?.properties || [])
        .filter(p => !p.isRefunded)
        .map(p => p.id);
}

/**
 * Attend que la modale de suppression ait reçu sa réponse
 *
 * Tant qu'elle est ouverte, la collecte qui vient d'arriver n'est enregistrée
 * nulle part ailleurs que dans la modale : rejouer l'analyse à ce moment-là
 * partirait du portefeuille d'avant, et refermerait la modale en la perdant.
 *
 * @returns {Promise<void>}
 */
function attendreDecision() {
    if (!state.get('modal')?.isOpen) {
        return Promise.resolve();
    }

    return new Promise(resolve => {
        const seDesabonner = state.subscribe('modal', modale => {
            if (!modale.isOpen) {
                seDesabonner();
                resolve();
            }
        });
    });
}

/**
 * Récupère le statut officiel des propriétés détenues et rejoue l'analyse
 *
 * La vérification dure parfois plusieurs minutes, pendant lesquelles une autre
 * collecte peut être chargée. Le portefeuille est donc relu au moment d'écrire,
 * jamais gardé depuis le départ : l'ancien écraserait le nouveau, sous la date
 * du nouveau. Les projets apparus entre-temps font l'objet d'une passe de plus.
 *
 * @param {Object} [options]
 * @param {boolean} [options.silencieux] - Ne rien afficher pendant la course
 * @returns {Promise<Object>} Statuts obtenus, indexés par identifiant
 */
export async function rafraichirStatuts({ silencieux = false } = {}) {
    if (enCours) {
        return {};
    }

    enCours = true;
    const bouton = document.getElementById('refreshStatusBtn');
    if (bouton) bouton.disabled = true;

    try {
        await attendreDecision();

        if (!loadFromLocalStorage()?.data?.length) {
            return {};
        }

        const obtenus = {};
        const interroges = new Set();
        let restants = ciblesCourantes();

        while (restants.length > 0) {
            restants.forEach(id => interroges.add(id));

            Object.assign(obtenus, await fetchProjectStatuses(restants, {
                onProgress: (faits, total, phase) => {
                    if (!silencieux) {
                        afficherProgression(`Vérification des projets — ${phase}… ${faits} / ${total}`);
                    }
                },
                onPause: (secondes) => {
                    if (!silencieux) {
                        afficherProgression(`Bricks limite le nombre d'appels par minute : reprise dans ${secondes} s…`);
                    }
                }
            }));

            await attendreDecision();
            restants = ciblesCourantes().filter(id => !interroges.has(id));
        }

        // Relu ici et sans attente jusqu'à l'écriture : voir l'en-tête.
        const stockage = loadFromLocalStorage();
        const cibles = ciblesCourantes();

        if (!stockage?.data?.length || cibles.length === 0) {
            return {};
        }

        const statuts = garderLesConnus(cibles, obtenus, stockage.statuts);
        const manques = cibles.filter(id => !obtenus[id]).length;

        // Deux cents requêtes viennent d'être passées : si le résultat ne
        // s'enregistre pas, il faudra tout recommencer au prochain chargement,
        // et personne ne peut le deviner. Le portefeuille, lui, n'est pas perdu
        // — c'est la version précédente qui reste en place.
        if (!saveToLocalStorage(stockage.data, stockage.warnings, { statuts })) {
            showError(`${ECHEC_ENREGISTREMENT} Les statuts vérifiés sont affichés, mais il faudra les revérifier au prochain chargement de la page.`);
        }

        // Rejouer l'analyse : les tuiles d'incident reposent désormais sur le
        // statut officiel plutôt que sur le texte des alertes.
        await finalizeProcessing(stockage.data, stockage.warnings, { statuts });

        if (manques > 0) {
            ajouterMessage(`${manques} projet${manques > 1 ? 's' : ''} sur ${cibles.length} n'${manques > 1 ? 'ont' : 'a'}`
                + ` pas pu être vérifié${manques > 1 ? 's' : ''} auprès de Bricks. Le dernier statut connu est conservé.`
                + ' Relancez « Vérifier les statuts » dans quelques minutes.');
        }

        logger.info(LOG_CATEGORIES.API, 'Project statuses refreshed', {
            demandes: cibles.length,
            obtenus: Object.keys(obtenus).length
        });

        return statuts;

    } catch (err) {
        logger.error(LOG_CATEGORIES.API, 'Failed to refresh project statuses', err);
        afficherProgression('Impossible de vérifier le statut des projets.');
        return {};

    } finally {
        // La règle voit une variable réécrite après un await et suppose un
        // entrelacement. C'est précisément ce que ce drapeau empêche : le garde
        // en tête de fonction renvoie tout appel concurrent avant d'arriver ici.
        // eslint-disable-next-line require-atomic-updates
        enCours = false;
        if (bouton) bouton.disabled = false;

        // Laisser le dernier compteur visible un instant, puis effacer
        if (!silencieux) {
            setTimeout(() => afficherProgression(''), 4000);
        }
    }
}

/**
 * Configure le bouton de vérification des statuts
 */
export function setupStatusHandler() {
    const bouton = document.getElementById('refreshStatusBtn');

    if (!bouton) {
        return;
    }

    bouton.addEventListener('click', () => rafraichirStatuts());

    logger.debug(LOG_CATEGORIES.EVENT, 'Status handler configured');
}
