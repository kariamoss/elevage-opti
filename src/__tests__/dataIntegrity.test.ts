import { describe, expect, it } from 'vitest';
import { DRAGODINDES, MULDOS, SPECIES_REGISTRY, VOLKORNES, resolveMountNodeId } from '../data';

describe('Dofus 3.7 Mount Species & Recipes Integrity', () => {
  it('has exact counts: 66 Dragodindes, 120 Muldos, 120 Volkornes', () => {
    expect(DRAGODINDES).toHaveLength(66);
    expect(MULDOS).toHaveLength(120);
    expect(VOLKORNES).toHaveLength(120);
  });

  it('has exact generation breakdown for Dragodindes', () => {
    const byGen = (g: number) => DRAGODINDES.filter((n) => n.generation === g).length;
    expect(byGen(1)).toBe(3);
    expect(byGen(2)).toBe(3);
    expect(byGen(3)).toBe(2);
    expect(byGen(4)).toBe(7);
    expect(byGen(5)).toBe(2);
    expect(byGen(6)).toBe(11);
    expect(byGen(7)).toBe(2);
    expect(byGen(8)).toBe(15);
    expect(byGen(9)).toBe(2);
    expect(byGen(10)).toBe(19);
  });

  it('has exact generation breakdown for Muldos and Volkornes', () => {
    const muldoGen = (g: number) => MULDOS.filter((n) => n.generation === g).length;
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(muldoGen)).toEqual([
      5, 10, 2, 11, 2, 15, 2, 19, 4, 50,
    ]);

    const volkGen = (g: number) => VOLKORNES.filter((n) => n.generation === g).length;
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(volkGen)).toEqual([
      4, 6, 4, 22, 2, 17, 1, 10, 4, 50,
    ]);
  });

  it('validates DAG acyclicity and valid parent IDs across all 306 mounts', () => {
    for (const speciesKey of ['dragodinde', 'muldo', 'volkorne'] as const) {
      const meta = SPECIES_REGISTRY[speciesKey];
      for (const node of meta.nodes) {
        if (node.generation === 1) {
          expect(node.recipes).toHaveLength(0);
        } else {
          expect(node.recipes.length).toBeGreaterThanOrEqual(1);
          for (const [pA, pB] of node.recipes) {
            const parentA = meta.byId[pA];
            const parentB = meta.byId[pB];
            expect(parentA, `Missing parent ${pA} for ${speciesKey}:${node.id}`).toBeDefined();
            expect(parentB, `Missing parent ${pB} for ${speciesKey}:${node.id}`).toBeDefined();
            expect(parentA.generation).toBeLessThan(node.generation);
            expect(parentB.generation).toBeLessThan(node.generation);
          }
        }
      }
    }
  });

  it('resolves dragodinde.fr and reversed bicolor aliases accurately', () => {
    expect(resolveMountNodeId('dragodinde', 'amande_doree')).toBe('amande_doree');
    expect(resolveMountNodeId('dragodinde', 'doree_amande')).toBe('amande_doree');
    expect(resolveMountNodeId('muldo', 'dore_pourpre')).toBe('dore_pourpre');
    expect(resolveMountNodeId('muldo', 'pourpre_dore')).toBe('dore_pourpre');
    expect(resolveMountNodeId('muldo', 'aigue-marine et doré')).toBe('aigue_marine_dore');
    expect(resolveMountNodeId('volkorne', 'améthyste_ébène')).toBe('amethyste_ebene');
  });

  it('orders bicolor mount names according to official Dofus color precedence', () => {
    // Dragodindes
    expect(SPECIES_REGISTRY.dragodinde.byId['ebene_rousse'].name).toBe('Ébène-Rousse');
    expect(SPECIES_REGISTRY.dragodinde.byId['orchidee_pourpre'].name).toBe('Orchidée-Pourpre');
    expect(SPECIES_REGISTRY.dragodinde.byId['amande_prune'].name).toBe('Prune-Amande');

    // Muldos
    expect(SPECIES_REGISTRY.muldo.byId['dore_roux'].name).toBe('Roux-Doré');
    expect(SPECIES_REGISTRY.muldo.byId['ebene_orchidee'].name).toBe('Ébène-Orchidée');
    expect(SPECIES_REGISTRY.muldo.byId['aigue_marine_prune'].name).toBe('Aigue-marine-Prune');

    // Volkornes
    expect(SPECIES_REGISTRY.volkorne.byId['ebene_orchidee'].name).toBe('Orchidée-Ébène');
    expect(SPECIES_REGISTRY.volkorne.byId['ebene_indigo'].name).toBe('Indigo-Ébène');
    expect(SPECIES_REGISTRY.volkorne.byId['dore_prune'].name).toBe('Doré-Prune');
    expect(SPECIES_REGISTRY.volkorne.byId['amethyste_ebene'].name).toBe('Améthyste-Ébène');
  });

  it('assigns species-specific official hex colors to mounts', () => {
    expect(SPECIES_REGISTRY.dragodinde.byId['indigo'].colors).toEqual(['#4b0082']);
    expect(SPECIES_REGISTRY.muldo.byId['indigo'].colors).toEqual(['#757fcb']);
    expect(SPECIES_REGISTRY.volkorne.byId['indigo'].colors).toEqual(['#5d00a2']);
    expect(SPECIES_REGISTRY.volkorne.byId['ebene_orchidee'].colors).toEqual(['#eab1e8', '#392a30']);
  });

  it('defines concise display and double-/zaap copy capture commands for all species', () => {
    expect(SPECIES_REGISTRY.dragodinde.captureZone).toBe('Territoire des dragodindes sauvages');
    expect(SPECIES_REGISTRY.dragodinde.captureTravel).toEqual({
      display: '/zaap -16,1;/travel -16,-2',
      copy: '/zaap -16,1;/zaap -16,1;/travel -16,-2',
    });
    expect(SPECIES_REGISTRY.muldo.captureZone).toBe('Bassin des Muldos');
    expect(SPECIES_REGISTRY.muldo.captureTravel).toEqual({
      display: '/zaap 10,22;/travel 19,18',
      copy: '/zaap 10,22;/zaap 10,22;/travel 19,18',
    });
    expect(SPECIES_REGISTRY.volkorne.captureZone).toBe('Haras de Brâkmar');
    expect(SPECIES_REGISTRY.volkorne.captureTravel).toEqual({
      display: '/zaap -26,37;/travel -26,41',
      copy: '/zaap -26,37;/zaap -26,37;/travel -26,41',
    });
    for (const speciesKey of ['dragodinde', 'muldo', 'volkorne'] as const) {
      expect(SPECIES_REGISTRY[speciesKey].captureZone.length).toBeGreaterThan(0);
      expect(SPECIES_REGISTRY[speciesKey].captureTravel.display).toMatch(
        /^\/zaap -?\d+,-?\d+;\/travel -?\d+,-?\d+$/
      );
      expect(SPECIES_REGISTRY[speciesKey].captureTravel.copy).toMatch(
        /^(\/zaap -?\d+,-?\d+);\1;\/travel -?\d+,-?\d+$/
      );
    }
  });
});
