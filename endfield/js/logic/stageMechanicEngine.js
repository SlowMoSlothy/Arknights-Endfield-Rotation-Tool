// Optional encounter rules. Operator-owned resources and ordinary reactions stay
// separate; conversions are committed once, after the action has resolved.
const STAGE_MECHANIC_INFLICTIONS = [
    "electric_infliction", "heat_infliction", "cryo_infliction", "nature_infliction"
];
const STAGE_MECHANIC_TRACKED_EFFECTS = ["vulnerable", ...STAGE_MECHANIC_INFLICTIONS];
const stageMechanicStates = new WeakMap();

function normalizeStageMechanicSettings(value) {
    const input = value && typeof value === "object" ? value : {};
    const id = input.id === "heavy-armor-b" ? "heavy-armor-b" : "none";
    const clampStacks = amount => Math.max(0, Math.min(4, Math.floor(Number(amount) || 0)));
    const element = String(input.firstElement || "").trim().toLowerCase().replace(/_infliction$/, "");
    const firstElement = ["electric", "heat", "cryo", "nature"].includes(element) ? element : null;
    return {
        id,
        initialVulnerability: id === "none" ? 0 : clampStacks(input.initialVulnerability),
        initialArtsStacks: id === "none" || !firstElement ? 0 : clampStacks(input.initialArtsStacks),
        firstElement: id === "none" ? null : firstElement
    };
}

function getActiveStageMechanicSettings() {
    return normalizeStageMechanicSettings(typeof uiSettings !== "undefined" ? uiSettings?.stageMechanic : null);
}

function createStageMechanicState(settings = getActiveStageMechanicSettings()) {
    const config = normalizeStageMechanicSettings(settings);
    return { settings: config, firstElement: config.firstElement, totalSpRecovery: 0,
        initialized: false, lastAppliedInflictions: [], lastResult: null };
}

function getStageMechanicEffectKey(value) {
    return String(typeof value === "string" ? value : value?.appliesEffect || value?.effect || value?.id || value?.name || "")
        .trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function getStageMechanicStackCount(map, key) {
    return Math.max(0, Math.floor(Number(map?.[key]) || 0));
}

function addStageMechanicStacks(key, count, stackMap, metaMap = {}, time = null) {
    const before = getStageMechanicStackCount(stackMap, key);
    const requested = Math.max(0, Math.floor(Number(count) || 0));
    if (!requested) return 0;
    const after = Math.min(4, before + requested);
    stackMap[key] = after;
    const registry = typeof DEBUFF_REGISTRY !== "undefined" ? DEBUFF_REGISTRY?.[key] : null;
    const mechanic = typeof getInflictionMechanic === "function" ? getInflictionMechanic(key) : null;
    const previousMeta = metaMap[key] || {};
    const previousTimes = Array.isArray(previousMeta.appliedStackTimes) ? previousMeta.appliedStackTimes : [];
    const order = typeof getNextRotationEffectOrder === "function"
        ? getNextRotationEffectOrder(stackMap)
        : Math.max(0, ...Object.values(metaMap).map(effect => Number(effect?.lastAppliedOrder) || 0)) + 1;
    metaMap[key] = {
        ...(registry || {}), ...previousMeta, id: key, appliesEffect: key,
        name: registry?.name || (key === "vulnerable" ? "Vulnerable" : `${key.split("_")[0]} Infliction`),
        visible: true, persistsForCombo: true, stackable: true, maxStacks: 4,
        durationSeconds: Number(mechanic?.durationSeconds) || previousMeta.durationSeconds || registry?.durationSeconds,
        verified: mechanic ? mechanic.verified === true : previousMeta.verified,
        sourceUrl: mechanic?.sourceUrl || previousMeta.sourceUrl || registry?.sourceUrl,
        lastAppliedOrder: order, stageMechanic: "heavy-armor-b",
        ...(Number.isFinite(time) ? { appliedAt: time, appliedStackTimes: mechanic
            ? Array(after).fill(time)
            : [...previousTimes, ...Array(requested).fill(time)].slice(-4) } : {})
    };
    return after - before;
}

function initializeStageMechanicState(stackMap, metaMap = {}, state = null) {
    if (!stackMap || typeof stackMap !== "object") return null;
    let current = state || stageMechanicStates.get(stackMap);
    if (!current) current = createStageMechanicState();
    stageMechanicStates.set(stackMap, current);
    if (!current.initialized) {
        current.initialized = true;
        if (current.settings.id === "heavy-armor-b") {
            // Explicit caller-provided stacks are authoritative; seeding only
            // fills absent effects, never doubles an existing setup.
            if (!Object.prototype.hasOwnProperty.call(stackMap, "vulnerable")) {
                addStageMechanicStacks("vulnerable", current.settings.initialVulnerability, stackMap, metaMap, 0);
            }
            if (current.firstElement && !STAGE_MECHANIC_INFLICTIONS.some(key => Object.prototype.hasOwnProperty.call(stackMap, key))) {
                addStageMechanicStacks(`${current.firstElement}_infliction`, current.settings.initialArtsStacks, stackMap, metaMap, 0);
            }
        }
    }
    return current;
}

function beginStageMechanicAction(stackMap, metaMap = {}) {
    const state = initializeStageMechanicState(stackMap, metaMap);
    if (state) state.lastAppliedInflictions = [];
    return { ...stackMap };
}

function recordStageMechanicInflictionApplication(stackMap, effect) {
    const state = stageMechanicStates.get(stackMap);
    if (state?.settings.id !== "heavy-armor-b") return;
    const key = getStageMechanicEffectKey(effect);
    if (!STAGE_MECHANIC_INFLICTIONS.includes(key)) return;
    if (!state.firstElement) state.firstElement = key.replace(/_infliction$/, "");
    state.lastAppliedInflictions.push(key);
}

function getStageMechanicState(stackMap) {
    return stageMechanicStates.get(stackMap) || null;
}

function getStageMechanicLastResult(stackMap) {
    return getStageMechanicState(stackMap)?.lastResult || null;
}

function didStageMechanicArtsReactionResolve(beforeReaction, afterReaction, skillData) {
    if (skillData?.forcedArtsStatusState?.statusEffect || skillData?.forcedArtsStatus?.statusEffect) return true;
    return STAGE_MECHANIC_INFLICTIONS.some(key => getStageMechanicStackCount(beforeReaction, key)
        > getStageMechanicStackCount(afterReaction, key));
}

function getStageMechanicExplicitConsumption(skillData, key, before) {
    const entries = [
        ...(Array.isArray(skillData?.consumeDebuffs) ? skillData.consumeDebuffs : []),
        ...(Array.isArray(skillData?.absorbDebuffs) ? skillData.absorbDebuffs : [])
    ];
    const entry = entries.find(value => getStageMechanicEffectKey(value) === key);
    if (entry !== undefined) {
        const required = Number(typeof entry === "object"
            ? entry.minStacks ?? entry.requiredStacks ?? entry.requiresStacks ?? 1 : 1);
        if (before < required) return 0;
        if (key === "vulnerable" && Number.isFinite(Number(skillData?.physicalStatusState?.consumedStacks))) {
            return Math.min(before, Math.max(0, Number(skillData.physicalStatusState.consumedStacks)));
        }
        const count = typeof entry === "object" ? Number(entry.count ?? entry.amount) : NaN;
        return Number.isFinite(count) ? Math.min(before, Math.max(0, count)) : before;
    }
    return getStageMechanicEffectKey(skillData?.consumeInflictionToBuff?.infliction) === key ? before : 0;
}

function resolveStageMechanicAfterSkill(skillData, beforeMap, stackMap, metaMap = {}, options = {}) {
    const state = options.state || initializeStageMechanicState(stackMap, metaMap);
    if (state?.settings.id !== "heavy-armor-b") return null;
    const consumedEffects = {};
    // Only stacks present before the action are eligible. An incoming Nature
    // application triggering Corrosion is not a fifth pre-existing Arts stack.
    STAGE_MECHANIC_TRACKED_EFFECTS.forEach(key => {
        const before = getStageMechanicStackCount(beforeMap, key);
        if (!before) return;
        const removed = Math.max(0, before - getStageMechanicStackCount(stackMap, key));
        const explicitlyConsumed = getStageMechanicExplicitConsumption(skillData, key, before);
        const count = Math.min(before, Math.max(removed, explicitlyConsumed));
        if (count > 0) consumedEffects[key] = count;
    });
    const artsConsumed = STAGE_MECHANIC_INFLICTIONS.reduce((total, key) => total + (consumedEffects[key] || 0), 0);
    const vulnerableConsumed = consumedEffects.vulnerable || 0;
    const appliedEffects = {};
    const returnedEffects = {};
    if (artsConsumed > 0) {
        returnedEffects.vulnerable = artsConsumed;
        appliedEffects.vulnerable = addStageMechanicStacks("vulnerable", artsConsumed, stackMap, metaMap, options.time);
    }
    if (vulnerableConsumed > 0 && state.firstElement) {
        const key = `${state.firstElement}_infliction`;
        returnedEffects[key] = vulnerableConsumed;
        appliedEffects[key] = addStageMechanicStacks(key, vulnerableConsumed, stackMap, metaMap, options.time);
    }
    const spRecovery = (artsConsumed + vulnerableConsumed) * 10;
    state.totalSpRecovery += spRecovery;
    state.lastResult = {
        id: "heavy-armor-b", firstElement: state.firstElement, consumedEffects, appliedEffects, returnedEffects,
        spRecovery, totalSpRecovery: state.totalSpRecovery,
        artsReactionApplied: options.artsReactionApplied === true
    };
    return state.lastResult;
}
