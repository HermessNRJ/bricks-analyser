/**
 * Graphique Treemap - Vue complète du portefeuille
 * Affiche TOUTES les propriétés avec taille proportionnelle à l'investissement
 */

import { state } from '../core/state.js';
import { logger, LOG_CATEGORIES } from '../utils/logger.js';
import { formatCurrency, truncate, formatPercentage } from '../utils/formatters.js';
import { couleur } from './theme.js';

/**
 * Lit une couleur « #rrggbb »
 * @param {string} hexa - Couleur résolue depuis la feuille de style
 * @returns {number[]} [r, g, b]
 */
const composantes = (hexa) => [1, 3, 5].map(i => parseInt(hexa.slice(i, i + 2), 16));

/**
 * Luminance relative, au sens des règles de contraste
 * @param {number[]} rvb - [r, g, b]
 * @returns {number} Entre 0 et 1
 */
function luminance(rvb) {
    const [r, v, b] = rvb.map(canal => {
        const c = canal / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * r + 0.7152 * v + 0.0722 * b;
}

/**
 * Teinte d'une tuile, et l'encre qui s'y lit
 *
 * Une seule teinte, de plus en plus dense : le rendement est une quantité.
 * L'ancien dégradé allait du rouge au vert et peignait en alerte des projets
 * sains, alors que le rouge est réservé au risque partout ailleurs — et qu'un
 * taux élevé n'est pas une bonne nouvelle en soi.
 *
 * @param {number} taux - Rendement annuel
 * @param {number} min - Rendement minimum du portefeuille
 * @param {number} max - Rendement maximum du portefeuille
 * @returns {{fond: string, encre: string}} Couleurs utilisables par Chart.js
 */
export function teinteRendement(taux, min, max) {
    const position = max > min ? Math.max(0, Math.min(1, (taux - min) / (max - min))) : 0.5;
    const bas = composantes(couleur('--rendement-bas'));
    const haut = composantes(couleur('--rendement-haut'));
    const rvb = bas.map((canal, i) => Math.round(canal + position * (haut[i] - canal)));

    const fond = luminance(rvb);
    const surBlanc = 1.05 / (fond + 0.05);
    const surNoir = (fond + 0.05) / 0.05;

    return { fond: `rgb(${rvb.join(', ')})`, encre: surBlanc >= surNoir ? '#ffffff' : '#000000' };
}

/**
 * Raccourcit un nom à la largeur de sa tuile
 *
 * Mesuré, et non compté en caractères : le plugin centre un texte trop long et
 * en coupait le début, si bien qu'on lisait « mmeuble Trois Fontaines ».
 *
 * @param {CanvasRenderingContext2D} ctx - Contexte de dessin
 * @param {string} nom - Nom complet
 * @param {number} largeur - Place disponible, en pixels
 * @returns {string} Nom entier, raccourci, ou vide s'il n'en resterait rien
 */
function ajuster(ctx, nom, largeur) {
    if (ctx.measureText(nom).width <= largeur) {
        return nom;
    }

    let taille = nom.length;

    while (taille > 0 && ctx.measureText(`${nom.slice(0, taille).trimEnd()}…`).width > largeur) {
        taille--;
    }

    // « Mais… » ou « Divi… » ne désignent personne : l'infobulle dira le nom
    return taille >= 8 ? `${nom.slice(0, taille).trimEnd()}…` : '';
}

/**
 * Délais des redessins qui suivent le tracé, en millisecondes
 *
 * Le treemap est construit avant que la section des résultats soit dévoilée :
 * son canevas n'a alors aucune dimension, et le plugin place les étiquettes
 * dans un rectangle vide. Les redessins qui suivent l'affichage remettent les
 * libellés en place.
 */
const REDESSINS_DIFFERES = [50, 200, 500];

// Redessins encore en attente : ils doivent être annulés quand le graphique
// est remplacé. Réveiller une instance détruite lève une exception dans
// Chart.js — `update()` y rattache ses écouteurs à un canevas devenu null —
// et trois lignes rouges par affichage rendaient la console illisible.
let redessinsEnAttente = [];

/**
 * Annule les redessins encore en attente
 */
function annulerRedessins() {
    redessinsEnAttente.forEach(clearTimeout);
    redessinsEnAttente = [];
}

/**
 * Programme les redessins qui suivent l'affichage
 *
 * Le garde-fou sur le canevas double l'annulation : une destruction venue
 * d'ailleurs (destroyAllCharts) ne passe pas par ce module.
 *
 * @param {Object} chart - Instance Chart.js fraîchement tracée
 */
function programmerRedessins(chart) {
    redessinsEnAttente = REDESSINS_DIFFERES.map(delai => setTimeout(() => {
        if (chart.canvas) {
            chart.update('none');
        }
    }, delai));
}

/**
 * Chiffre les deux bouts de la légende
 * @param {number} min - Rendement minimum du portefeuille
 * @param {number} max - Rendement maximum du portefeuille
 */
function ecrireBornes(min, max) {
    const ecrire = (id, taux) => {
        const element = document.getElementById(id);
        if (element) element.textContent = formatPercentage(taux);
    };

    ecrire('rendementMin', min);
    ecrire('rendementMax', max);
}

/**
 * Crée le graphique Treemap
 * @param {Array} properties - Liste des propriétés
 */
export function createTreemapChart(properties) {
    const ctx = document.getElementById('treemapChart')?.getContext('2d');
    if (!ctx) {
        logger.error(LOG_CATEGORIES.CHART, 'Canvas treemapChart not found');
        return;
    }

    annulerRedessins();

    // Détruire l'instance existante
    const charts = state.get('charts');
    if (charts.treemap) {
        charts.treemap.destroy();
        charts.treemap = null;
    }

    const chartContainer = ctx.canvas.closest('div');

    // Vérifier si on a des données
    if (!properties || properties.length === 0) {
        logger.info(LOG_CATEGORIES.CHART, 'No data for treemap chart, hiding');
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        if (chartContainer) chartContainer.style.display = 'none';
        return;
    }

    if (chartContainer) chartContainer.style.display = 'block';

    // Filtrer les propriétés non remboursées uniquement
    const activeProperties = properties.filter(p => !p.isRefunded && p.investment > 0);

    if (activeProperties.length === 0) {
        logger.warn(LOG_CATEGORIES.CHART, 'No active properties for treemap');
        if (chartContainer) chartContainer.style.display = 'none';
        return;
    }

    // Calculer les rendements min/max pour le gradient
    const yields = activeProperties.map(p => p.yearlyReturn || 0);
    const minYield = Math.min(...yields);
    const maxYield = Math.max(...yields);

    logger.debug(LOG_CATEGORIES.CHART, 'Yield range for color gradient', {
        minYield: minYield.toFixed(2),
        maxYield: maxYield.toFixed(2)
    });

    // Préparer les données pour le treemap
    const treemapData = activeProperties.map(property => ({
        name: property.name,
        value: property.investment,
        property: property, // Stocker toute la propriété pour le tooltip
        teinte: teinteRendement(property.yearlyReturn || 0, minYield, maxYield)
    }));

    // Trier par investissement décroissant pour un meilleur rendu
    treemapData.sort((a, b) => b.value - a.value);

    // La propriété derrière une tuile ; rien pour les autres contextes du plugin
    const tuile = contexte => (contexte.type === 'data' ? treemapData[contexte.dataIndex] : null);

    ecrireBornes(minYield, maxYield);

    try {
        const chart = new Chart(ctx, {
            type: 'treemap',
            data: {
                datasets: [{
                    label: 'Investissement par Propriété',
                    tree: treemapData,
                    key: 'value',
                    groups: ['name'],
                    spacing: 1,
                    borderWidth: 2,
                    // Le joint entre tuiles reprend le fond de la carte : en
                    // thème sombre, un liseré blanc découpait la surface en
                    // grille lumineuse et mangeait les petites parcelles.
                    borderColor: couleur('--surface'),
                    backgroundColor: contexte => tuile(contexte)?.teinte.fond ?? 'transparent',
                    hoverBackgroundColor: contexte => tuile(contexte)?.teinte.fond ?? 'transparent',
                    hoverBorderColor: couleur('--ink'),
                    labels: {
                        display: true,
                        align: 'center',
                        position: 'middle',
                        color: contexte => tuile(contexte)?.teinte.encre ?? 'transparent',
                        font: {
                            size: 11,
                            weight: '600'
                        },
                        padding: 4,
                        formatter: (contexte) => {
                            const donnees = tuile(contexte);
                            const element = contexte.chart.getDatasetMeta(contexte.datasetIndex)
                                .data[contexte.dataIndex];

                            if (!donnees || !(element?.width > 0)) {
                                return '';
                            }

                            const { ctx: dessin } = contexte.chart;
                            dessin.save();
                            dessin.font = `600 11px ${Chart.defaults.font.family}`;
                            const nom = ajuster(dessin, donnees.name, element.width - 12);
                            dessin.restore();

                            if (!nom || element.height < 20) {
                                return '';
                            }

                            return element.height < 36 ? nom : [nom, formatCurrency(donnees.value, 0)];
                        }
                    }
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        backgroundColor: couleur('--graph-infobulle'),
                        padding: 15,
                        titleFont: { size: 14, weight: 'bold' },
                        bodyFont: { size: 13 },
                        bodySpacing: 6,
                        callbacks: {
                            title: (tooltipItems) => {
                                if (tooltipItems.length === 0) return '';
                                const item = tooltipItems[0];
                                const data = item.dataset.tree[item.dataIndex];
                                return data ? data.name : '';
                            },
                            label: (context) => {
                                const data = context.dataset.tree[context.dataIndex];
                                if (!data || !data.property) return '';

                                const prop = data.property;
                                const total = activeProperties.reduce((sum, p) => sum + p.investment, 0);
                                const percentage = ((prop.investment / total) * 100).toFixed(1);

                                return [
                                    `Investissement : ${formatCurrency(prop.investment)}`,
                                    `Part du portefeuille : ${formatPercentage(Number(percentage))}`,
                                    `Briques : ${prop.ownedBricks.toLocaleString('fr-FR')}`,
                                    `Rendement annuel : ${formatPercentage(prop.yearlyReturn)}`,
                                    `Revenus nets par mois : ${formatCurrency(prop.monthlyRevenue)}`,
                                    `Adresse : ${truncate(prop.address, 40)}`
                                ];
                            }
                        }
                    }
                }
            }
        });

        // Sauvegarder dans l'état
        charts.treemap = chart;
        state.set('charts', charts);

        programmerRedessins(chart);

        logger.info(LOG_CATEGORIES.CHART, 'Treemap chart created', {
            properties: activeProperties.length,
            totalInvestment: activeProperties.reduce((sum, p) => sum + p.investment, 0)
        });

    } catch (err) {
        logger.error(LOG_CATEGORIES.CHART, 'Error creating treemap chart', err);
    }
}
