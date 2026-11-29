import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { argentFlowSkills, argentFlowForm, argentFlowFormVariant } from '../tools/data/argent-flow-rotation-profile.js';
import { buildArgentFlowSkillsSql } from '../tools/build-argent-flow-skills.js';

const byId = id => structuredClone(argentFlowSkills.find(skill => skill.id === id));
function context() {
  const ctx = {
    console, window: { addEventListener() {} }, selectedTeam: [34, 1, null, null],
    operators: [{ id: 34, skills: structuredClone(argentFlowSkills) }],
    operatorForms: [{ operatorId: 34, formKey: argentFlowForm.form_key, name: 'Bolt Rush', activationSkillId: 3403, durationSeconds: 20, enabled: true }],
    operatorFormActionVariants: [{ operatorId: 34, formKey: argentFlowForm.form_key, actionKey: 'skill:3402', actionOverride: argentFlowFormVariant.action_override }],
    ARTS_REACTIONS: [], rotation: [], getSkillById: id => byId(id)
  };
  vm.createContext(ctx);
  for (const file of ['logic/comboEngine.js', 'logic/operatorStateEngine.js', 'ui/rotationGrid.js']) {
    vm.runInContext(fs.readFileSync(`endfield/js/${file}`, 'utf8'), ctx);
  }
  return ctx;
}

test('Argent Flow ships six actions, local source icons and reproducible guarded SQL', () => {
  assert.equal(argentFlowSkills.length, 6);
  assert.equal(new Set(argentFlowSkills.map(skill => skill.id)).size, 6);
  for (const skill of argentFlowSkills) {
    assert.ok(fs.existsSync(`endfield/${skill.iconSmall}`), skill.name);
    assert.match(skill.simulationLimitations, /Sunderization/);
  }
  const sql = buildArgentFlowSkillsSql();
  assert.equal(fs.readFileSync('supabase/argent_flow_skill_update.sql', 'utf8'), sql);
  assert.match(sql, /raise exception 'Argent Flow skills already exist/);
  assert.match(sql, /lock table public\.operators, public\.operator_skills, public\.operator_forms/);
  assert.match(sql, /insert into public\.operator_form_action_variants/);
  assert.doesNotMatch(sql, /on conflict|delete from/i);
});

test('Stars Shifted replaces the Battle Skill only within its 20-second form', () => {
  const ctx = context(), base = byId(3402);
  const intervals = ctx.buildOperatorFormIntervals([{ time: 5, sourceOperatorId: 34, skillData: byId(3403) }], 40);
  assert.equal(ctx.resolveOperatorFormAction(base, 34, 4, intervals).name, 'Darkness Cowed');
  const transformed = ctx.resolveOperatorFormAction(base, 34, 6, intervals);
  assert.equal(transformed.name, 'Bolt Rush');
  assert.equal(transformed.damageProfile.atkMultiplier, 7);
  assert.equal(transformed.damageProfile.element, 'electric');
  assert.equal(transformed.physicalStatusResolution, null);
  assert.equal(ctx.resolveOperatorFormAction(base, 34, 25, intervals).name, 'Darkness Cowed');
  assert.equal(ctx.resolveOperatorFormAction(base, 1, 6, intervals).name, 'Darkness Cowed');
  assert.equal(base.name, 'Darkness Cowed');
});

test('an explicitly selected Bolt Rush obeys the same Combo window without rewriting its stored ID', () => {
  const ctx = context();
  const entry = {uid: 'existing-bs2', id: 3405};
  const intervals = ctx.buildOperatorFormIntervals([{time: 5, sourceOperatorId: 34, skillData: byId(3403)}], 40);
  for (const [time, expected] of [[4, 3402], [5, 3405], [24.9, 3405], [25, 3402]]) {
    assert.equal(ctx.resolveOperatorFormAction(byId(entry.id), 34, time, intervals).id, expected);
    assert.equal(entry.id, 3405);
  }
  assert.equal(ctx.resolveOperatorFormAction(byId(entry.id), 34, 6, []).id, 3402);
  assert.equal(ctx.resolveOperatorFormAction(byId(entry.id), 1, 6, []).id, 3405);
  assert.equal(ctx.resolveOperatorFormAction(byId(3404), 34, 6, intervals).id, 3404);
});

function panelContext(simulation = false) {
  const ctx = context();
  ctx.operators[0].name = 'Argent Flow';
  ctx.selectedSkill = {id: 3402};
  ctx.isSimulationTimelineMode = () => simulation;
  ctx.getTimelineSecondsPerSlot = () => 1;
  ctx.getTimelineBasicAttackData = () => null;
  vm.runInContext(fs.readFileSync('endfield/js/ui/skillsPanel.js', 'utf8'), ctx);
  ctx.renderSkills = () => {};
  ctx.syncQingboMoveStateFromRotation = () => {};
  return ctx;
}

test('one Argent Flow Battle Skill source switches variants and selection without editing the rotation', () => {
  const ctx = panelContext(), op = ctx.operators[0];
  ctx.rotation = [{uid: 'saved-skill', id: 3402}, {uid: 'saved-bs2', id: 3405}];
  const before = JSON.stringify(ctx.rotation);
  let displayed = ctx.getDisplaySkillsForOperator(op);
  assert.equal(displayed.length, 5);
  assert.equal(displayed.filter(item => item.battleSkillVariants).length, 1);
  assert.equal(displayed.find(item => item.battleSkillVariants).skill.id, 3402);
  ctx.cycleArgentFlowBattleSkill(op, 3402);
  displayed = ctx.getDisplaySkillsForOperator(op);
  assert.equal(displayed.find(item => item.battleSkillVariants).skill.id, 3405);
  assert.equal(ctx.selectedSkill.id, 3405);
  assert.equal(JSON.stringify(ctx.rotation), before);
  ctx.cycleArgentFlowBattleSkill(op, 3405);
  assert.equal(ctx.selectedSkill.id, 3402);
  const miFu = {id: 27, skills: [{id: 2702}, {id: 2705}, {id: 2706}]};
  assert.equal(ctx.getDisplaySkillsForOperator(miFu)[0].switchGroup.length, 3);
});

test('rotation edits refresh the BS preview after Combo, at expiry and after deleting the Combo', () => {
  const ctx = panelContext(true), op = ctx.operators[0];
  const active = () => ctx.getDisplaySkillsForOperator(op).find(item => item.battleSkillVariants).skill.id;
  ctx.rotation = [{id: 3403, time: 5}, {id: 3405, time: 24.9}];
  ctx.refreshSkillsAfterRotationChange();
  assert.equal(active(), 3405);
  ctx.rotation[1].time = 25;
  ctx.refreshSkillsAfterRotationChange();
  assert.equal(active(), 3402);
  ctx.rotation.splice(0, 1);
  ctx.refreshSkillsAfterRotationChange();
  assert.equal(active(), 3402);
  const slots = panelContext();
  slots.rotation = [{id: 3403}, ...Array.from({length: 30}, () => ({id: 3404}))];
  assert.equal(slots.getArgentFlowBattleSkillFromRotation(slots.operators[0]).id, 3405);
});

test('the variant button stops touch propagation and switches without placing a skill', () => {
  const ctx = panelContext(), events = {};
  ctx.document = {createElement: () => ({dataset: {}, setAttribute() {}, addEventListener: (name, listener) => {events[name] = listener;}})};
  const button = ctx.createBattleSkillVariantSwitch(ctx.operators[0], byId(3402));
  let prevented = 0, stopped = 0;
  const event = {preventDefault: () => prevented++, stopPropagation: () => stopped++};
  events.pointerdown(event); events.pointerup(event); events.click(event);
  assert.equal(button.textContent, '1');
  assert.equal(prevented, 3); assert.equal(stopped, 3);
  assert.equal(ctx.selectedSkill.id, 3405);
  assert.equal(ctx.rotation.length, 0);
});

test('share imports and mode changes refresh the preview while a manual choice survives an unchanged render', () => {
  const ctx = panelContext(), op = ctx.operators[0];
  const active = () => ctx.getDisplaySkillsForOperator(op).find(item => item.battleSkillVariants).skill.id;
  assert.equal(active(), 3402);
  ctx.cycleArgentFlowBattleSkill(op, 3402);
  assert.equal(active(), 3405);
  assert.equal(active(), 3405);
  ctx.rotation = [{id: 3403, time: 0}, {id: 3404, time: 21}];
  assert.equal(active(), 3405);
  ctx.isSimulationTimelineMode = () => true;
  assert.equal(active(), 3402);
  assert.equal(ctx.selectedSkill.id, 3402);
  ctx.rotation = [{id: 3403, time: 10}, {id: 3405, time: 15}];
  assert.equal(active(), 3405);
  ctx.rotation = [];
  assert.equal(active(), 3402);
});

test('Bolt Rush forces Electrification, consumes Electric Infliction and conditionally applies Vulnerability', () => {
  const ctx = context(), original = byId(3405);
  const empty = ctx.resolveSlotModeSkillData(original, {});
  assert.equal(empty.forcedArtsStatusState.statusLevel, 1);
  assert.equal(empty.debuffs.some(effect => effect.id === 'vulnerable'), false);
  const three = ctx.resolveSlotModeSkillData(original, { electric_infliction: 3 });
  assert.equal(three.forcedArtsStatusState.statusLevel, 4);
  assert.equal(three.debuffs.find(effect => effect.id === 'electrification').statusLevel, 4);
  assert.equal(three.debuffs.filter(effect => effect.id === 'vulnerable').length, 1);
  assert.equal(ctx.resolveSlotModeSkillData(three, { electric_infliction: 3 }).debuffs.filter(effect => effect.id === 'vulnerable').length, 1);
  const state = { electric_infliction: 3 };
  ctx.applySkillEffectsToComboMap(original, state, true, false, { ...state });
  assert.equal(state.electric_infliction, undefined);
  assert.equal(state.electrification, 1);
  assert.equal(state.vulnerable, 1);
  assert.equal(ctx.collectEffectsFromSkill(original, { electric_infliction: 3 }).electric_infliction_consumed, 3);
  assert.equal(original.debuffs, undefined);
});

test('physical actions follow existing Lift and Crush rules, and the Ultimate records charge assumptions', () => {
  const ctx = context();
  const lift = ctx.collectEffectsFromSkill(byId(3402), { vulnerable: 1 });
  assert.equal(lift.lift, 1);
  assert.equal(lift.vulnerable, 1);
  const noVulnerability = ctx.resolveSlotModeSkillData(byId(3402), {});
  assert.equal(noVulnerability.physicalStatusState.convertedToVulnerable, true);
  const ultimate = byId(3404);
  assert.equal(ultimate.energy, 80);
  assert.equal(ultimate.damageSequences.reduce((total, sequence) => total + sequence.atkMultiplier, 0), 14.25);
  assert.match(ultimate.description, /stop the charge early/);
  assert.equal(ctx.resolveSlotModeSkillData(ultimate, { vulnerable: 2 }).physicalStatusState.consumedStacks, 2);
});

test('automatic Stars Shifted activates Bolt Rush for later actions without replacing its trigger retroactively', () => {
  const ctx = context();
  ctx.BUFF_REGISTRY = {}; ctx.DEBUFF_REGISTRY = {};
  ctx.window.__simulationOperatorFormIntervals = [];
  const events = [
    { kind: 'manual', time: 1, order: 0, sourceOperatorId: 34, skillData: byId(3402) },
    { kind: 'manual', time: 2, order: 1, sourceOperatorId: 34, skillData: byId(3402) }
  ];
  const automatic = ctx.collectSimulationFinalStrikeComboSkills(34, [], events);
  assert.equal(automatic.find(event => event.kind === 'auto')?.skillData.id, 3403);
  const intervals = ctx.window.__simulationOperatorFormIntervals;
  const resolved = ctx.resolveSimulationEventsWithOperatorForms(events, intervals);
  assert.equal(resolved[0].skillData.name, 'Darkness Cowed');
  assert.equal(resolved[1].skillData.name, 'Bolt Rush');
  assert.equal(ctx.resolveOperatorFormAction(byId(3402), 34, 21, intervals).name, 'Darkness Cowed');
});
