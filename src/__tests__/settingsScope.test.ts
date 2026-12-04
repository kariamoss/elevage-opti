import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPECIES_MAKINA_POLICY,
  applySpeciesMakinaPolicyPatch,
  applySpeciesSettingsPatch,
  buildSharedSettingsPatch,
  computeSettingsScopeState,
  getEffectiveMakinaPolicy,
  hydratePersistedState,
  migrateMakinaPolicyFields,
} from '../store/useBreedingStore';
import { SpeciesId, SpeciesMakinaPolicy, SpeciesSettings } from '../types/breeding';

function makeSettings(overrides?: Partial<SpeciesSettings>): SpeciesSettings {
  return {
    parentLevel: 40,
    enclosureCount: 6,
    targetNodeId: null,
    targetGeneration: null,
    salvageOddSterile5050: false,
    ...overrides,
  };
}

function makePolicy(overrides?: Partial<SpeciesMakinaPolicy>): SpeciesMakinaPolicy {
  return {
    ...DEFAULT_SPECIES_MAKINA_POLICY,
    ...overrides,
  };
}

describe('settings scope and per-species Makina policy', () => {
  it('treats all three species as unified when shared settings and Makina policies match, ignoring targetNodeId', () => {
    const scopeState = computeSettingsScopeState(
      {
        dragodinde: makeSettings({ targetNodeId: 'ebene_rousse' }),
        muldo: makeSettings({ targetGeneration: null }),
        volkorne: makeSettings({ targetGeneration: 10 }),
      },
      {
        dragodinde: makePolicy(),
        muldo: makePolicy(),
        volkorne: makePolicy(),
      }
    );

    expect(scopeState.isAllUnified).toBe(true);
    expect(scopeState.parentLevelMixed).toBe(false);
    expect(scopeState.targetGenMixed).toBe(false);
    expect(scopeState.salvageMixed).toBe(false);
    expect(scopeState.optimakinaMinGenMixed).toBe(false);
    expect(scopeState.optimakinaMaxBaseRateMixed).toBe(false);
    expect(scopeState.oddG5OptimakinaMixed).toBe(false);
    expect(scopeState.animakinaOnBlockMixed).toBe(false);
    expect(scopeState.overrides).toEqual({
      dragodinde: false,
      muldo: false,
      volkorne: false,
    });
  });

  it('flags only the outlier species when Makina policy differs on one species', () => {
    const scopeState = computeSettingsScopeState(
      {
        dragodinde: makeSettings(),
        muldo: makeSettings(),
        volkorne: makeSettings(),
      },
      {
        dragodinde: makePolicy(),
        muldo: makePolicy(),
        volkorne: makePolicy({ optimakinaMinGen: 9, enableOddG5Optimakina: false }),
      }
    );

    expect(scopeState.isAllUnified).toBe(false);
    expect(scopeState.optimakinaMinGenMixed).toBe(true);
    expect(scopeState.oddG5OptimakinaMixed).toBe(true);
    expect(scopeState.optimakinaMaxBaseRateMixed).toBe(false);
    expect(scopeState.animakinaOnBlockMixed).toBe(false);
    expect(scopeState.overrides).toEqual({
      dragodinde: false,
      muldo: false,
      volkorne: true,
    });
  });

  it('flags all three species when every species has distinct settings or policies', () => {
    const scopeState = computeSettingsScopeState(
      {
        dragodinde: makeSettings({ parentLevel: 40 }),
        muldo: makeSettings({ parentLevel: 100 }),
        volkorne: makeSettings({ parentLevel: 200 }),
      },
      {
        dragodinde: makePolicy(),
        muldo: makePolicy({ optimakinaMaxBaseRate: 90 }),
        volkorne: makePolicy({ enableAnimakinaOnBlock: false }),
      }
    );

    expect(scopeState.isAllUnified).toBe(false);
    expect(scopeState.overrides).toEqual({
      dragodinde: true,
      muldo: true,
      volkorne: true,
    });
  });

  it('applies settings and Makina patches to all three species on "all" without changing activeSpecies', () => {
    const draft = {
      activeSpecies: 'muldo' as SpeciesId,
      settings: {
        dragodinde: makeSettings({ parentLevel: 40, targetNodeId: 'indigo' }),
        muldo: makeSettings({ parentLevel: 100, targetNodeId: 'aigue_marine' }),
        volkorne: makeSettings({ parentLevel: 167 }),
      },
      makinaPolicyBySpecies: {
        dragodinde: makePolicy({ optimakinaMinGen: 5 }),
        muldo: makePolicy({ optimakinaMinGen: 7 }),
        volkorne: makePolicy({ optimakinaMinGen: 9 }),
      },
      sessionLines: {
        dragodinde: [] as never[],
        muldo: [] as never[],
        volkorne: [] as never[],
      },
    };

    applySpeciesSettingsPatch(
      draft,
      { parentLevel: 167, salvageOddSterile5050: true },
      'all'
    );
    applySpeciesMakinaPolicyPatch(
      draft,
      { optimakinaMinGen: 8, enableAnimakinaOnBlock: false },
      'all'
    );

    expect(draft.activeSpecies).toBe('muldo');
    expect(draft.settings.dragodinde.parentLevel).toBe(167);
    expect(draft.settings.muldo.parentLevel).toBe(167);
    expect(draft.settings.volkorne.parentLevel).toBe(167);
    expect(draft.settings.dragodinde.targetNodeId).toBe('indigo');
    expect(draft.makinaPolicyBySpecies.dragodinde.optimakinaMinGen).toBe(8);
    expect(draft.makinaPolicyBySpecies.muldo.optimakinaMinGen).toBe(8);
    expect(draft.makinaPolicyBySpecies.volkorne.enableAnimakinaOnBlock).toBe(false);
    expect(draft.sessionLines).toEqual({
      dragodinde: null,
      muldo: null,
      volkorne: null,
    });
  });

  it('edits only the targeted species Makina policy without touching others', () => {
    const untouchedLines = [] as never[];
    const draft = {
      activeSpecies: 'muldo' as SpeciesId,
      makinaPolicyBySpecies: {
        dragodinde: makePolicy(),
        muldo: makePolicy(),
        volkorne: makePolicy(),
      },
      sessionLines: {
        dragodinde: untouchedLines,
        muldo: untouchedLines,
        volkorne: untouchedLines,
      },
    };

    applySpeciesMakinaPolicyPatch(draft, { optimakinaMaxBaseRate: 100 }, 'volkorne');

    expect(draft.activeSpecies).toBe('muldo');
    expect(draft.makinaPolicyBySpecies.volkorne.optimakinaMaxBaseRate).toBe(100);
    expect(draft.makinaPolicyBySpecies.dragodinde.optimakinaMaxBaseRate).toBe(85);
    expect(draft.makinaPolicyBySpecies.muldo.optimakinaMaxBaseRate).toBe(85);
    expect(draft.sessionLines.volkorne).toBeNull();
    expect(draft.sessionLines.dragodinde).toBe(untouchedLines);
    expect(draft.sessionLines.muldo).toBe(untouchedLines);
  });

  it('migrates legacy global makinaPolicy into per-species policies and global almanaxBonusActive', () => {
    const migrated = migrateMakinaPolicyFields({
      makinaPolicy: {
        optimakinaMinGen: 9,
        enableOddG5Optimakina: false,
        optimakinaMaxBaseRate: 90,
        enableAnimakinaOnBlock: false,
        almanaxBonusActive: true,
      },
    });

    expect(migrated.almanaxBonusActive).toBe(true);
    for (const id of ['dragodinde', 'muldo', 'volkorne'] as SpeciesId[]) {
      expect(migrated.makinaPolicyBySpecies[id]).toEqual({
        optimakinaMinGen: 9,
        enableOddG5Optimakina: false,
        optimakinaMaxBaseRate: 90,
        enableAnimakinaOnBlock: false,
      });
    }

    const hydrated = hydratePersistedState({
      version: 1,
      activeSpecies: 'dragodinde',
      makinaPolicy: {
        optimakinaMinGen: 5,
        enableOddG5Optimakina: true,
        optimakinaMaxBaseRate: 75,
        enableAnimakinaOnBlock: true,
        almanaxBonusActive: true,
      },
    });

    expect(hydrated.version).toBe(2);
    expect(hydrated.almanaxBonusActive).toBe(true);
    expect(getEffectiveMakinaPolicy(hydrated, 'muldo')).toEqual({
      optimakinaMinGen: 5,
      enableOddG5Optimakina: true,
      optimakinaMaxBaseRate: 75,
      enableAnimakinaOnBlock: true,
      almanaxBonusActive: true,
    });
  });

  it('builds shared settings patch without leaking targetNodeId', () => {
    const patch = buildSharedSettingsPatch(
      makeSettings({
        parentLevel: 167,
        targetGeneration: 7,
        salvageOddSterile5050: true,
        targetNodeId: 'amethyste_ebene',
      })
    );

    expect(patch).toEqual({
      parentLevel: 167,
      targetGeneration: 7,
      salvageOddSterile5050: true,
    });
    expect('targetNodeId' in patch).toBe(false);
  });
});
