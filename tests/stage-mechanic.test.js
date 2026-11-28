import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { argentFlowSkills } from '../tools/data/argent-flow-rotation-profile.js';

const preset = { id: 'heavy-armor-b', initialVulnerability: 4, initialArtsStacks: 4, firstElement: 'electric' };
const fresh = { id: 'heavy-armor-b', initialVulnerability: 0, initialArtsStacks: 0, firstElement: null };
const infliction = (key, stacks = 1) => ({ id: key, appliesEffect: key, name: key,
    visible: true, persistsForCombo: true, stackable: true, maxStacks: 4, stacksApplied: stacks });
const physical = (status, mode = 'consume') => ({ statusEffect: status, vulnerableEffect: 'vulnerable',
    vulnerabilityMode: mode, vulnerableApplication: { stacksApplied: 1, maxStacks: 4 } });
const fixture = JSON.parse(fs.readFileSync('tests/fixtures/slot-conditional-effects.json', 'utf8'));

function context(settings = fresh) {
    const c = vm.createContext({ console, window: { addEventListener() {} },
        uiSettings: { stageMechanic: settings }, selectedTeam: [27, 34, 5, 11], rotation: [] });
    for (const file of ['data/buffRegistry.js', 'data/debuffRegistry.js', 'logic/reactionEngine.js',
        'logic/stageMechanicEngine.js', 'logic/comboEngine.js', 'logic/inflictionEngine.js',
        'logic/battlefieldResourceEngine.js', 'ui/rotationGrid.js', 'ui/skillsPanel.js']) {
        vm.runInContext(fs.readFileSync(`endfield/js/${file}`, 'utf8'), c);
    }
    c.ARTS_REACTIONS = [
        { triggerEffect: 'nature_infliction', requiresAny: ['electric_infliction', 'heat_infliction', 'cryo_infliction'], appliesEffect: 'arts_reaction', reactionEffect: 'corrosion' },
        { triggerEffect: 'electric_infliction', requiresAny: ['nature_infliction', 'heat_infliction', 'cryo_infliction'], appliesEffect: 'arts_reaction', reactionEffect: 'electrification' },
        { triggerEffect: 'heat_infliction', requiresAny: ['nature_infliction', 'electric_infliction', 'cryo_infliction'], appliesEffect: 'arts_reaction', reactionEffect: 'combustion' }
    ];
    return c;
}

function apply(c, skill, state, meta = {}) {
    c.initializeStageMechanicState(state, meta);
    const before = { stacks: { ...state }, meta: { ...meta } };
    const resolved = c.resolveSlotModeSkillData(skill, state);
    c.consumeSlotModeSkillDebuffs(resolved, state, meta);
    c.applySkillDebuffsAndGetActiveState(resolved, {}, {}, state, meta, {}, {}, {}, before);
    return c.getStageMechanicLastResult(state);
}

test('stage settings are opt-in, bounded, and never guess an unestablished first element', () => {
    const c = context();
    assert.equal(c.normalizeStageMechanicSettings(null).id, 'none');
    const invalid = c.normalizeStageMechanicSettings({ id: 'heavy-armor-b', initialVulnerability: 99,
        initialArtsStacks: 99, firstElement: 'physical' });
    assert.equal(invalid.initialVulnerability, 4);
    assert.equal(invalid.initialArtsStacks, 0);
    assert.equal(invalid.firstElement, null);
    c.uiSettings.stageMechanic = { id: 'none' };
    const state = { vulnerable: 4 }, before = { ...state };
    delete state.vulnerable;
    assert.equal(c.resolveStageMechanicAfterSkill({ consumeDebuffs: ['vulnerable'] }, before, state), null);
    assert.deepEqual(state, {});
});

test('four-stack consumption and absorption alternate once with 40 SP each', () => {
    const c = context(preset), state = {}, meta = {};
    c.initializeStageMechanicState(state, meta);
    assert.equal(state.vulnerable, 4);
    assert.equal(state.electric_infliction, 4);
    const first = apply(c, { physicalStatusResolution: physical('crush') }, state, meta);
    assert.equal(first.spRecovery, 40);
    assert.equal(state.vulnerable, undefined);
    assert.equal(state.electric_infliction, 4);
    const second = apply(c, { consumeInflictionToBuff: { infliction: 'electric_infliction', grantBuff: 'absorbed', maxStacks: 4 } }, state, meta);
    assert.equal(second.spRecovery, 40);
    assert.equal(second.totalSpRecovery, 80);
    assert.equal(state.vulnerable, 4);
    assert.equal(state.electric_infliction, undefined);
    assert.equal(apply(c, { name: 'World Splitter', type: 'Battle Skill', debuffs: [] }, state, meta).spRecovery, 0);
    assert.equal(state.vulnerable, 4);
});

test('first actually applied Arts Infliction stays locked across later elements', () => {
    const c = context(), state = {}, meta = {};
    apply(c, { debuffs: [infliction('heat_infliction')] }, state, meta);
    apply(c, { debuffs: [infliction('electric_infliction')] }, state, meta);
    assert.equal(c.getStageMechanicState(state).firstElement, 'heat');
    state.vulnerable = 4;
    const result = apply(c, { physicalStatusResolution: physical('breach') }, state, meta);
    assert.equal(result.firstElement, 'heat');
    assert.equal(state.heat_infliction, 4);
    assert.equal(result.spRecovery, 40);
});

test('Corrosion consumes four old Electric stacks, not a fifth incoming Nature stack', () => {
    const c = context(preset), state = {}, meta = {};
    const result = apply(c, { debuffs: [infliction('nature_infliction')] }, state, meta);
    assert.equal(result.consumedEffects.electric_infliction, 4);
    assert.equal(result.consumedEffects.nature_infliction, undefined);
    assert.equal(result.spRecovery, 40);
    assert.equal(state.vulnerable, 4);
    assert.equal(state.electric_infliction, undefined);
    assert.equal(state.nature_infliction, undefined);
    assert.equal(state.corrosion, 1);
});

test('same-action reapplication cannot hide consumption and caps do not reduce the refund', () => {
    const c = context(fresh), state = { electric_infliction: 1, vulnerable: 4 };
    c.initializeStageMechanicState(state);
    const result = c.resolveStageMechanicAfterSkill({ consumeDebuffs: ['electric_infliction'] },
        { electric_infliction: 4, vulnerable: 4 }, state);
    assert.equal(result.spRecovery, 40);
    assert.equal(result.appliedEffects.vulnerable, 0);
    assert.equal(state.vulnerable, 4);
    assert.equal(state.electric_infliction, 1);
    const partial = c.resolveStageMechanicAfterSkill({}, { electric_infliction: 4 }, { electric_infliction: 2 }, {},
        { state: c.getStageMechanicState(state) });
    assert.equal(partial.spRecovery, 20);
});

function staggerSkills() {
    const saved = id => structuredClone(fixture.skills.find(skill => skill.id === id));
    return [
        { id: 2702, operatorId: 27, name: 'Cloudtrapper', type: 'Battle Skill', qingboMove: 1, nextQingboMove: 2, spCost: 100, spRecovery: 50 },
        { id: 2703, operatorId: 27, name: 'Fists of No Regrets', type: 'Combo Skill', nextQingboMove: 2,
            debuffs: [{ id: 'physical_susceptibility', appliesEffect: 'physical_susceptibility', persistsForCombo: true, visible: true }] },
        { id: 2704, operatorId: 27, name: 'Pile of No Mercy', type: 'Ultimate', nextQingboMove: 2, physicalStatusResolution: physical('lift', 'stack') },
        { ...saved(2705), qingboMove: 2, nextQingboMove: 3, fallbackQingboMove: 1, requiresConsumedVulnerableStacks: 3, spCost: 50 },
        { id: 2706, operatorId: 27, name: 'World Splitter', type: 'Battle Skill', qingboMove: 3, nextQingboMove: 1, spCost: 50 },
        { id: 1102, operatorId: 11, name: 'Gravity Mode', type: 'Battle Skill', spCost: 100, debuffs: [infliction('nature_infliction')] },
        { id: 1103, operatorId: 11, name: 'Matrix Displacement', type: 'Combo Skill', physicalStatusResolution: physical('lift', 'stack') },
        saved(1104),
        { id: 504, operatorId: 5, name: 'Razorclaw Ambuscade', type: 'Ultimate', debuffs: [infliction('heat_infliction')] },
        ...structuredClone(argentFlowSkills)
    ];
}

const staggerIds = [2703, 2705, 1104, 504, 3404, 2706, 1102, 1103, 2704, 2705, 2706];
function setupStagger(c) {
    const skills = staggerSkills();
    c.operators = [27, 34, 5, 11].map(id => ({ id, skills: skills.filter(skill => skill.operatorId === id) }));
    c.getSkillById = id => skills.find(skill => skill.id === Number(id));
    c.getOperatorBySkillId = id => c.operators.find(operator => operator.skills.some(skill => skill.id === Number(id)));
    c.rotation = staggerIds.map(id => ({ type: 'skill', id }));
    return skills;
}

test('the full eleven-step stagger rotation keeps both World Splitters when replayed and imported', () => {
    const c = context(preset);
    setupStagger(c);
    const normalized = c.resolveQingboRotationMoveState(true);
    assert.equal(normalized.changed, false);
    assert.deepEqual(Array.from(c.rotation, entry => entry.id), staggerIds);
    const state = c.collectPersistentEffectsFromRotationUpToIndex(staggerIds.length - 1);
    assert.equal(c.getStageMechanicState(state).firstElement, 'electric');
    assert.equal(state.electric_infliction, 4);
    assert.equal(c.getStageMechanicState(state).totalSpRecovery, 210);
});

test('Slot and Simulation consume the same stacks, and World Splitter never receives a fake refund', () => {
    const c = context(preset);
    setupStagger(c);
    const state = {}, meta = {};
    const slotRefunds = staggerIds.map(id => apply(c, c.getSkillById(id), state, meta)?.spRecovery || 0);
    const events = c.enrichSimulationSkillEventsWithEffects(staggerIds.map((id, index) => ({ kind: 'manual',
        time: index / 10, order: index, sourceOperatorId: c.getSkillById(id).operatorId, skillData: c.getSkillById(id) })));
    const manual = events.filter(event => event.kind === 'manual');
    assert.deepEqual(Array.from(manual, event => event.stageMechanicState?.spRecovery || 0), slotRefunds);
    assert.equal(slotRefunds[1], 40);
    assert.equal(slotRefunds[9], 40);
    assert.equal(slotRefunds[5], 0);
    assert.equal(slotRefunds[10], 0);
    assert.equal(manual.at(-1).activeDebuffs.find(effect => effect.id === 'electric_infliction').currentStacks, 4);
});

test('stage SP is added to operator recovery and the existing SP cap still applies', () => {
    const c = context(preset);
    const skill = { type: 'Combo Skill', spRecovery: 35 };
    const event = { time: 0, order: 0, skillData: skill, stageMechanicState: { spRecovery: 40 } };
    assert.equal(c.getSimulationSkillSpRecovery(skill, event), 75);
    const enrichedEvents = c.enrichSimulationSkillEventsWithSp([event, { ...event, order: 1 }]);
    const enriched = enrichedEvents[0];
    assert.equal(enriched.spRecoveryState.recovery, 75);
    assert.equal(enrichedEvents[1].spRecoveryState.after, enriched.spRecoveryState.max);
});

test('Simulation immediately unlocks Combos from returned stacks and their following consumption', () => {
    const c = context({ ...preset, initialVulnerability: 0 });
    const absorb = { id: 102, operatorId: 1, type: 'Battle Skill', name: 'Absorb Electric',
        consumeInflictionToBuff: { infliction: 'electric_infliction', grantBuff: 'absorbed', maxStacks: 4 } };
    const crush = { id: 203, operatorId: 2, type: 'Combo Skill', comboTrigger: 'vulnerable', cooldown: 10,
        physicalStatusResolution: physical('crush') };
    const artsCombo = { id: 303, operatorId: 3, type: 'Combo Skill', comboTrigger: 'electric_infliction', cooldown: 10 };
    c.selectedTeam = [1, 2, 3];
    c.operators = [absorb, crush, artsCombo].map(skill => ({ id: skill.operatorId, skills: [skill] }));
    c.getSkillById = id => [absorb, crush, artsCombo].find(skill => skill.id === id);
    c.getOperatorBySkillId = id => c.operators.find(operator => operator.skills.some(skill => skill.id === id));
    const events = c.collectSimulationFinalStrikeComboSkills(1, [], [{ time: 0, order: 0, sourceOperatorId: 1, skillData: absorb }]);
    assert.deepEqual(Array.from(events.filter(event => event.kind === 'auto'), event => event.skillData.id), [203, 303]);
});

test('absorbing stacks does not turn an old reaction into a new Arts Reaction Combo trigger', () => {
    const c = context({ ...preset, initialVulnerability: 0 });
    c.ARTS_REACTIONS = [];
    const oldReaction = { id: 204, operatorId: 2, name: 'Earlier reaction', type: 'Ultimate',
        debuffs: [{ id: 'arts_reaction', appliesEffect: 'arts_reaction', persistsForCombo: true }] };
    const absorb = { id: 102, operatorId: 1, name: 'Absorb Electric', type: 'Battle Skill',
        consumeInflictionToBuff: { infliction: 'electric_infliction', grantBuff: 'absorbed', maxStacks: 4 } };
    const combo = { id: 203, operatorId: 2, type: 'Combo Skill', comboTrigger: 'arts_reaction', cooldown: 10 };
    c.selectedTeam = [1, 2];
    c.operators = [{ id: 1, skills: [absorb] }, { id: 2, skills: [oldReaction, combo] }];
    c.getSkillById = id => [oldReaction, absorb, combo].find(skill => skill.id === id);
    c.getOperatorBySkillId = id => c.operators.find(operator => operator.skills.some(skill => skill.id === id));
    const events = c.collectSimulationFinalStrikeComboSkills(1, [], [
        { time: 0, order: 0, sourceOperatorId: 2, skillData: oldReaction },
        { time: 1, order: 1, sourceOperatorId: 1, skillData: absorb }
    ]);
    assert.deepEqual(Array.from(events.filter(event => event.kind === 'auto'), event => event.skillData.id), []);
});

test('an actual Corrosion reaction unlocks the Arts Reaction Combo immediately', () => {
    const c = context({ ...preset, initialVulnerability: 0 });
    const nature = { id: 102, operatorId: 1, name: 'Nature hit', type: 'Battle Skill', debuffs: [infliction('nature_infliction')] };
    const combo = { id: 203, operatorId: 2, type: 'Combo Skill', comboTrigger: 'arts_reaction', cooldown: 10 };
    c.selectedTeam = [1, 2];
    c.operators = [{ id: 1, skills: [nature] }, { id: 2, skills: [combo] }];
    c.getSkillById = id => [nature, combo].find(skill => skill.id === id);
    c.getOperatorBySkillId = id => c.operators.find(operator => operator.skills.some(skill => skill.id === id));
    const events = c.collectSimulationFinalStrikeComboSkills(1, [], [
        { time: 0, order: 0, sourceOperatorId: 1, skillData: nature }
    ]);
    assert.deepEqual(Array.from(events.filter(event => event.kind === 'auto'), event => event.skillData.id), [203]);
});

test('returning Arts stacks at the cap still counts as a new Infliction application for Combos', () => {
    const c = context(preset);
    const crush = { id: 102, operatorId: 1, name: 'Crush', type: 'Battle Skill', physicalStatusResolution: physical('crush') };
    const combo = { id: 203, operatorId: 2, type: 'Combo Skill', comboTriggers: [{ effect: 'electric_infliction', minStacks: 2 }], cooldown: 10 };
    c.selectedTeam = [1, 2];
    c.operators = [{ id: 1, skills: [crush] }, { id: 2, skills: [combo] }];
    c.getSkillById = id => [crush, combo].find(skill => skill.id === id);
    c.getOperatorBySkillId = id => c.operators.find(operator => operator.skills.some(skill => skill.id === id));
    const events = c.collectSimulationFinalStrikeComboSkills(1, [], [
        { time: 0, order: 0, sourceOperatorId: 1, skillData: crush }
    ]);
    assert.deepEqual(Array.from(events.filter(event => event.kind === 'auto'), event => event.skillData.id), [203]);
});

test('Slot auto-insertion exposes reaction consumption to a Heat-consumed Combo trigger', () => {
    const c = context({ ...preset, initialVulnerability: 0, firstElement: 'heat' });
    const nature = { id: 102, operatorId: 1, type: 'Battle Skill', debuffs: [infliction('nature_infliction')] };
    const combo = { id: 203, operatorId: 2, type: 'Combo Skill', comboTrigger: 'heat_infliction_consumed',
        comboEventTriggers: ['heat_infliction_consumed'], cooldown: 10 };
    c.selectedTeam = [1, 2];
    c.operators = [{ id: 1, skills: [nature] }, { id: 2, skills: [combo] }];
    c.getSkillById = id => [nature, combo].find(skill => skill.id === id);
    c.getOperatorBySkillId = id => c.operators.find(operator => operator.skills.some(skill => skill.id === id));
    c.crypto = { randomUUID: () => 'stage-test' };
    c.rotation = [{ id: 102 }];
    c.insertComboChain(102, 0);
    assert.deepEqual(Array.from(c.rotation, entry => entry.id), [102, 203]);
});

function loadProductionDebuffWrapper(c) {
    const source = fs.readFileSync('endfield/js/main.js', 'utf8');
    vm.runInContext('window = globalThis; const originalApplySkillDebuffsAndGetActiveState = applySkillDebuffsAndGetActiveState;', c);
    vm.runInContext(source.slice(source.indexOf('function getVisibleTransientDebuffsForCurrentSkill('),
        source.indexOf('\nasync function initApp()')), c);
}

test('the production main.js wrapper preserves consumption snapshots and both World refunds stay zero', () => {
    const c = context(preset);
    setupStagger(c);
    loadProductionDebuffWrapper(c);
    const state = {}, meta = {};
    const slotRefunds = staggerIds.map(id => apply(c, c.getSkillById(id), state, meta)?.spRecovery || 0);
    const events = c.enrichSimulationSkillEventsWithEffects(staggerIds.map((id, index) => ({ kind: 'manual',
        time: index / 10, order: index, sourceOperatorId: c.getSkillById(id).operatorId, skillData: c.getSkillById(id) })));
    const manual = events.filter(event => event.kind === 'manual');
    assert.deepEqual(Array.from(manual, event => event.stageMechanicState?.spRecovery || 0), slotRefunds);
    assert.equal(slotRefunds[1], 40);
    assert.equal(slotRefunds[9], 40);
    assert.equal(slotRefunds[5], 0);
    assert.equal(slotRefunds[10], 0);
    assert.equal(manual.at(-1).activeDebuffs.find(effect => effect.id === 'electric_infliction').currentStacks, 4);
});

test('returned Arts stacks use hydrated expiry, refresh at cap, and expiration never refunds SP', () => {
    const c = context({ ...preset, initialArtsStacks: 0 });
    vm.runInContext('INFLICTION_MECHANICS.electric_infliction = { durationSeconds: 20, maxStacks: 4, verified: true };', c);
    const crush = { id: 1, type: 'Battle Skill', physicalStatusResolution: physical('crush') };
    const noop = { id: 2, type: 'Ultimate', debuffs: [] };
    const event = (skillData, time, order = time) => ({ kind: 'manual', time, order, skillData });
    const expired = c.enrichSimulationSkillEventsWithEffects([event(crush, 0), event(noop, 25)])
        .filter(item => item.kind === 'manual');
    assert.equal(expired[0].activeDebuffs.find(effect => effect.id === 'electric_infliction').durationSeconds, 20);
    assert.equal(expired[1].activeDebuffs.some(effect => effect.id === 'electric_infliction'), false);
    assert.equal(expired[1].stageMechanicState.spRecovery, 0);
    const refreshed = c.enrichSimulationSkillEventsWithEffects([
        event(crush, 0), event({ id: 3, type: 'Ultimate', debuffs: [infliction('vulnerable', 4)] }, 10),
        event(crush, 10.1), event(noop, 25), event(noop, 31)
    ]).filter(item => item.kind === 'manual');
    assert.equal(refreshed[2].stageMechanicState.appliedEffects.electric_infliction, 0);
    assert.equal(refreshed[3].activeDebuffs.find(effect => effect.id === 'electric_infliction').currentStacks, 4);
    assert.equal(refreshed[4].activeDebuffs.some(effect => effect.id === 'electric_infliction'), false);
    assert.equal(refreshed[4].stageMechanicState.spRecovery, 0);
});
