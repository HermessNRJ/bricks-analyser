import { describe, it, expect } from 'vitest';
import { cellule, csvRegistre, csvRevenus } from '../src/export/csv.js';
import { nomCsv } from '../src/events/csvHandler.js';

const lignes = (csv) => csv.replace('\uFEFF', '').trimEnd().split('\r\n').map(l => l.split(';'));

describe('cellule', () => {
    it('écrit les nombres à la française, signe compris', () => {
        expect(cellule(1234.567)).toBe('1234,57');
        expect(cellule(-5)).toBe('-5');
        expect(cellule(0)).toBe('0');
    });

    it('protège séparateurs, guillemets et sauts de ligne', () => {
        expect(cellule('a;b')).toBe('"a;b"');
        expect(cellule('dit "le Mas"')).toBe('"dit ""le Mas"""');
        expect(cellule('a\nb')).toBe('"a\nb"');
    });

    it('désamorce un texte qu\'un tableur prendrait pour une formule', () => {
        for (const texte of ['=1+1', '+33', '-2', '@SUM(A1)', ' =1']) {
            expect(cellule(texte)).toBe(`'${texte}`);
        }
    });

    it('laisse vide ce qui n\'est pas connu', () => {
        expect([null, undefined, NaN].map(cellule)).toEqual(['', '', '']);
    });
});

describe('csvRegistre', () => {
    it('écrit une ligne par propriété, autant de colonnes que d\'en-têtes', () => {
        const [entetes, active, soldee] = lignes(csvRegistre([
            { name: 'Villa', address: '1 rue X, Lyon', country: 'France', geo: { region: 'Rhône-Alpes', departement: '69' },
                projectStatus: 'financed', niveauRisque: 'sain', ownedBricks: 3, investment: 27.5, yearlyReturn: 9.5,
                monthlyRevenue: 0.15, revenueStartDate: '2024-01', refundDate: '2026-01' },
            { name: 'Loft', isRefunded: true, niveauRisque: 'procedure', investment: 0 }
        ]));

        expect(active).toHaveLength(entetes.length);
        expect(soldee).toHaveLength(entetes.length);
        expect(active).toContain('27,5');
        expect(active).toContain('Active');
        expect(soldee).toContain('Remboursée');
        expect(soldee.join()).not.toContain('défaut');
    });

    it('commence par la marque qui annonce l\'UTF-8', () => {
        expect(csvRegistre([]).charCodeAt(0)).toBe(0xFEFF);
    });
});

describe('csvRevenus', () => {
    const parAnnee = {
        2025: { coupons: 20, etranger: 2, impot: 5, impotAVenir: 1, parrainage: 3, boost: 0.5, capital: 0, apport: 0 },
        2024: { coupons: 10, etranger: 0, impot: 3, impotAVenir: 0, parrainage: 0, boost: 0, capital: 4, apport: 100 }
    };

    it('range les années dans l\'ordre', () => {
        const [, a, b] = lignes(csvRevenus({ parAnnee, capital: {}, apports: {} }));

        expect(a).toEqual(['2024', '10', '0', '3', '0', '0', '0', '4', '100']);
        expect(b[0]).toBe('2025');
    });

    it('laisse vide ce que le journal n\'a pas dit, plutôt que zéro', () => {
        const [, a] = lignes(csvRevenus({ parAnnee, capital: null, apports: null }));

        expect(a.slice(-2)).toEqual(['', '']);
    });
});

it('date le nom du fichier', () => {
    expect(nomCsv('registre', new Date(2026, 0, 5))).toBe('bricks-registre-2026-01-05.csv');
});
