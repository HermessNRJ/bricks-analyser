/**
 * Orchestration du traitement des données
 * Point central pour processData et finalizeProcessing
 */

import { state } from '../core/state.js';
import { logger, LOG_CATEGORIES } from '../utils/logger.js';
import {
    saveToLocalStorage, loadFromLocalStorage, lireRelevePrecedent, ecrireRelevePrecedent, ECHEC_ENREGISTREMENT
} from '../data/storage.js';
import { afficherAgeDonnees } from '../ui/dataAge.js';
import { validateBricksData } from '../data/fileParser.js';
import { mergeDatasets, identifyMissingProjects, removeProjectsById } from './dataProcessor.js';
import { calculateInvestmentStats } from './calculations.js';
import { releverPortefeuille, comparerAuReleve } from './evolution.js';
import { updateUI, showResults } from '../ui/uiUpdater.js';
// Cycle assumé : modals.js importe d'ici les deux gestionnaires de la modale de
// suppression. Les deux sens ne sont appelés qu'à l'exécution, jamais à
// l'évaluation du module, et les liaisons sont donc en place quand elles servent.
import { showError } from '../ui/modals.js';
import { createCharts } from '../charts/chartManager.js';
import { updateForecastContext } from '../events/forecastHandler.js';

/**
 * Traite les données importées (fichier ou API)
 * Gère la fusion avec les données existantes et la modal de suppression
 * @param {Array} fileData - Données brutes importées
 * @param {Array|null} warnings - Liste des warnings ; null si elle n'a pas pu
 *   être lue, auquel cas celle du cache est réutilisée
 * @param {Object} [options]
 * @param {boolean} [options.projetsPartiels] - La liste des projets en cours n'a
 *   pas été lue : une absence n'y prouve rien, aucune suppression n'est proposée
 * @param {Object} [options.revenus] - Historique des revenus réellement versés
 * @param {Object} [options.capital] - Remboursements de capital
 * @param {Object} [options.apports] - Versements personnels
 * @param {string} [options.dateRecuperation] - Date ISO de la lecture chez
 *   Bricks ; maintenant par défaut
 * @returns {Promise<void>}
 */
export async function processData(fileData, warnings = [], {
    revenus, capital, apports, projetsPartiels = false,
    // Un appel direct à l'API vient d'avoir lieu ; un fichier, lui, porte sa date
    dateRecuperation = new Date().toISOString()
} = {}) {

    const alertes = warnings ?? loadFromLocalStorage()?.warnings ?? [];

    try {
        logger.info(LOG_CATEGORIES.DATA_MERGE, 'Processing imported data', {
            entries: fileData.length
        });

        // Validation basique des données
        if (!Array.isArray(fileData) || fileData.length === 0) {
            throw new Error('Le fichier de données est vide ou invalide.');
        }

        // Validation de la structure
        const validation = validateBricksData(fileData);
        if (!validation.valid) {
            throw new Error(`Format de données invalide:\n${validation.errors.join('\n')}`);
        }

        // Récupérer les données existantes depuis l'état
        const existingData = state.get('allData') || [];

        // Fusionner les données
        const mergedData = mergeDatasets(existingData, fileData);

        // Identifier les projets manquants (dans existingData mais pas dans fileData)
        const missingProjectIds = projetsPartiels
            ? []
            : identifyMissingProjects(existingData, fileData);

        if (missingProjectIds.length > 0) {
            logger.info(LOG_CATEGORIES.DATA_MERGE, 'Missing projects detected, will show modal', {
                count: missingProjectIds.length,
                ids: missingProjectIds
            });

            // Stocker dans l'état pour la modal (incluant warnings)
            state.update('modal', {
                isOpen: true,
                projectIdsToRemove: missingProjectIds,
                dataContext: mergedData,
                warnings: alertes,
                dateRecuperation,
                revenus,
                capital,
                apports
            });

            // La modal s'occupera d'appeler finalizeProcessing ou handleConfirmDelete
            // On ne fait rien de plus ici, la modal gère la suite
        } else {
            logger.info(LOG_CATEGORIES.DATA_MERGE, 'No missing projects, proceeding to finalize');
            await finalizeProcessing(mergedData, alertes, { dateRecuperation, revenus, capital, apports });
        }

    } catch (err) {
        logger.error(LOG_CATEGORIES.DATA_MERGE, 'Error processing data', err);
        throw err; // Re-throw pour que le gestionnaire d'événement puisse afficher l'erreur
    }
}

/**
 * Met de côté le portefeuille enregistré avant qu'une collecte ne le remplace
 *
 * Recalculé depuis le cache et non repris de l'écran : derrière « ?demo », c'est
 * un portefeuille inventé qui est affiché.
 *
 * Recharger la même collecte ne doit pas effacer la comparaison, et revenir à
 * une collecte plus ancienne la rendrait absurde.
 *
 * @param {Object|null} cache - Ce qui est enregistré avant la collecte
 * @param {string} dateRecuperation - Date ISO de la nouvelle collecte
 */
function garderRelevePrecedent(cache, dateRecuperation) {
    if (!cache?.data?.length || cache.savedAt === dateRecuperation) {
        return;
    }

    if (cache.savedAt && cache.savedAt > dateRecuperation) {
        ecrireRelevePrecedent(null);
        return;
    }

    const { properties } = calculateInvestmentStats(
        cache.data, cache.warnings, cache.statuts, cache.revenus, cache.capital, cache.apports
    );

    ecrireRelevePrecedent(releverPortefeuille(properties, cache.savedAt));
}

/**
 * Finalise le traitement après validation/fusion
 * Calcule les stats, met à jour l'UI, sauvegarde dans localStorage
 * @param {Array} finalData - Données finales à traiter
 * @param {Array} warnings - Liste des warnings (optionnel)
 * @param {Object} [options]
 * @param {string} [options.dateRecuperation] - Date ISO si les données viennent
 *   d'être récupérées ; omise, l'âge affiché reste celui du dernier appel API
 * @param {Object} [options.statuts] - Suivis officiels de projet
 * @param {Object} [options.revenus] - Historique des revenus réellement versés ;
 *   omis, celui du cache est réutilisé
 * @param {Object} [options.capital] - Remboursements de capital ; omis, celui
 *   du cache est réutilisé
 * @param {Object} [options.apports] - Versements personnels ; omis, ceux du
 *   cache sont réutilisés
 * @param {boolean} [options.persister=true] - À false, rien n'est écrit dans le
 *   localStorage et rien n'y est relu : le portefeuille de démonstration
 *   s'affiche sans effacer celui de la personne, et sans emprunter ses statuts
 * @returns {Promise<Object>} Résultats des calculs
 */
export async function finalizeProcessing(finalData, warnings = [], options = {}) {
    const persister = options.persister !== false;

    logger.info(LOG_CATEGORIES.DATA_MERGE, 'Finalizing data processing', {
        entries: finalData.length,
        persister
    });

    try {
        // Mettre à jour l'état global
        state.set('allData', finalData);

        // Un affichage éphémère ne doit rien emprunter au cache : croiser des
        // données de démonstration avec les statuts officiels d'un vrai
        // portefeuille donnerait un tableau qui n'est celui de personne.
        const cache = persister ? loadFromLocalStorage() : null;

        // Le suivi officiel des projets prime sur la lecture des alertes
        const statuts = options.statuts || cache?.statuts || {};

        // L'état de compte Bricks prime sur les revenus estimés depuis les taux
        const revenus = options.revenus || cache?.revenus || null;

        // Le journal des mouvements dit ce qui relève du capital rendu
        const capital = options.capital || cache?.capital || null;

        // Le même journal dit ce qui vient de votre poche
        const apports = options.apports || cache?.apports || null;

        const results = calculateInvestmentStats(finalData, warnings, statuts, revenus, capital, apports);

        if (persister) {
            if (options.dateRecuperation) {
                garderRelevePrecedent(cache, options.dateRecuperation);
            }

            results.evolution = comparerAuReleve(lireRelevePrecedent(), results.properties);
        }

        // Le rafraîchissement des statuts a besoin de la liste des propriétés
        state.set('lastResults', results);

        logger.info(LOG_CATEGORIES.CALC_STATS, 'Statistics calculated successfully', {
            totalInvestment: results.totalInvestment,
            totalBricks: results.totalBricks,
            properties: results.properties.length
        });

        // Sauvegarder dans localStorage (avec warnings)
        if (persister) {
            const saved = saveToLocalStorage(finalData, warnings, options);

            if (saved) {
                afficherAgeDonnees(loadFromLocalStorage()?.savedAt || null);
            } else {
                // Le calcul continue : ce qui est à l'écran est juste, et le
                // retirer par-dessus le marché n'aiderait personne. Mais ça ne
                // survivra pas au rechargement, et ça doit se lire.
                showError(`${ECHEC_ENREGISTREMENT} Les chiffres ci-dessous sont justes, mais ils seront perdus au prochain chargement de la page. Pour libérer de la place : « Effacer les données locales », puis rechargez votre fichier.`);
                logger.warn(LOG_CATEGORIES.STORAGE, 'Failed to save to localStorage, but continuing');
            }
        }

        // Mettre à jour l'interface utilisateur
        updateUI(results);
        createCharts(results);
        updateForecastContext(results);
        showResults();

        // Mettre à jour l'état UI
        state.update('ui', {
            resultsVisible: true,
            loading: false,
            error: null
        });

        // Réinitialiser l'état de la modal
        state.update('modal', {
            isOpen: false,
            projectIdsToRemove: [],
            dataContext: null
        });

        logger.info(LOG_CATEGORIES.DATA_MERGE, 'Processing finalized successfully');

        return results;

    } catch (err) {
        logger.error(LOG_CATEGORIES.DATA_MERGE, 'Error finalizing processing', err);
        throw err;
    }
}

/**
 * Gestionnaire pour la confirmation de suppression depuis la modal
 * @param {Array<string>} projectIdsToRemove - IDs des projets à supprimer
 * @returns {Promise<Object>} Résultats des calculs
 */
export async function handleConfirmDelete(projectIdsToRemove) {
    logger.info(LOG_CATEGORIES.DATA_MERGE, 'User confirmed deletion', {
        count: projectIdsToRemove.length
    });

    // Récupérer le contexte de données depuis l'état de la modal
    const modalState = state.get('modal');
    const dataContext = modalState.dataContext;
    const warnings = modalState.warnings || [];

    if (!dataContext) {
        logger.error(LOG_CATEGORIES.DATA_MERGE, 'No data context found in modal state');
        throw new Error('Erreur: contexte de données manquant pour la suppression');
    }

    // Supprimer les projets
    const cleanedData = removeProjectsById(dataContext, projectIdsToRemove);

    // Finaliser avec les données nettoyées (et les warnings)
    return await finalizeProcessing(cleanedData, warnings, {
        dateRecuperation: modalState.dateRecuperation,
        revenus: modalState.revenus,
        capital: modalState.capital,
        apports: modalState.apports
    });
}

/**
 * Gestionnaire pour garder tous les éléments (annuler la suppression)
 * @returns {Promise<Object>} Résultats des calculs
 */
export async function handleKeepAllItems() {
    logger.info(LOG_CATEGORIES.DATA_MERGE, 'User chose to keep all items');

    // Récupérer le contexte de données depuis l'état de la modal
    const modalState = state.get('modal');
    const dataContext = modalState.dataContext;
    const warnings = modalState.warnings || [];

    if (!dataContext) {
        logger.error(LOG_CATEGORIES.DATA_MERGE, 'No data context found in modal state');
        throw new Error('Erreur: contexte de données manquant');
    }

    // Finaliser avec toutes les données (aucune suppression et les warnings)
    return await finalizeProcessing(dataContext, warnings, {
        dateRecuperation: modalState.dateRecuperation,
        revenus: modalState.revenus,
        capital: modalState.capital,
        apports: modalState.apports
    });
}
