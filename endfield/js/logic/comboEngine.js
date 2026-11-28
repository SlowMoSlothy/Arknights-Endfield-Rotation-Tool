function addAmountToEffectMap(effectMap, effectName, amount = 1, maxStacks = null) {
    if (!effectName) return;
    if (!effectMap[effectName]) effectMap[effectName] = 0;
    effectMap[effectName] += amount;
    if (maxStacks) effectMap[effectName] = Math.min(effectMap[effectName], maxStacks);
}

function removeConsumedDebuffsFromEffectMap(skillData, effectMap) {
    if (!Array.isArray(skillData?.consumeDebuffs)) return;
    skillData.consumeDebuffs.forEach(value => {
        const effectName = getConsumedDebuffEffectName(value);
        if (!effectName) return;
        if (!shouldConsumeDebuffFromEffectMap(skillData, value, effectMap)) return;
        delete effectMap[effectName];
    });
}

function getConsumedDebuffEffectName(value) {
    if (typeof value === "string") return value;
    return value?.effect || value?.id || value?.appliesEffect || value?.name || "";
}

function getRequiredConsumedDebuffStacks(skillData, value, effectName) {
    const explicitRequirement = Number(
        typeof value === "object"
            ? value.minStacks ?? value.requiredStacks ?? value.requiresStacks
            : NaN
    );
    if (Number.isFinite(explicitRequirement) && explicitRequirement > 0) {
        return explicitRequirement;
    }

    if (
        effectName === "vulnerable" &&
        Number.isFinite(Number(skillData?.requiresConsumedVulnerableStacks))
    ) {
        return Number(skillData.requiresConsumedVulnerableStacks);
    }

    return 1;
}

function shouldConsumeDebuffFromEffectMap(skillData, value, effectMap) {
    const effectName = getConsumedDebuffEffectName(value);
    if (!effectName) return false;

    const requiredStacks = getRequiredConsumedDebuffStacks(skillData, value, effectName);
    return Number(effectMap?.[effectName] || 0) >= requiredStacks;
}

function getPhysicalStatusEffectKey(effect) {
    return normalizeComboEffectKey(effect?.appliesEffect || effect?.effect || effect?.id || effect?.name);
}

function getPhysicalStatusStackCount(effectState, effectName) {
    const key = normalizeComboEffectKey(effectName);
    if (Array.isArray(effectState)) {
        const effect = effectState.find(candidate => getPhysicalStatusEffectKey(candidate) === key);
        return Math.max(0, Number(effect?.currentStacks ?? effect?.stackCount ?? effect?.stacks ?? 0) || 0);
    }
    return Math.max(0, Number(effectState?.[key] || 0));
}

// Operator-owned counters are supplied by database profiles, independently of
// enemy Inflictions. Zero is meaningful (an exhausted resource must stay empty).
function createInitialComboResourceState() {
    const state = {};
    const team = typeof selectedTeam !== "undefined" ? selectedTeam : [];
    const roster = typeof operators !== "undefined" ? operators : [];
    roster.filter(operator => team.includes(operator.id)).forEach(operator => {
        (operator.comboResources || []).forEach(resource => {
            state[resource.effect] = Math.max(0, Number(resource.initialStacks) || 0);
        });
    });
    return state;
}

function applyComboResourceUpdates(skillData, state) {
    const resolution = skillData?.comboResourceResolution;
    if (!resolution) return;
    for (const change of skillData.resourceChanges || []) {
        for (const key of [change.effect, ...(change.grants || []).map(grant => grant.effect)]) {
            state[key] = Number(resolution.after[key] || 0);
        }
    }
}

function resolveComboResourceSkill(skillData, effectState = {}) {
    if (!skillData?.resourceChanges || skillData.comboResourceResolution) return skillData;
    const state = { ...createInitialComboResourceState() };
    if (Array.isArray(effectState)) {
        effectState.forEach(effect => {
            state[getPhysicalStatusEffectKey(effect)] = getPhysicalStatusStackCount(effectState, getPhysicalStatusEffectKey(effect));
        });
    } else Object.assign(state, effectState);
    const before = { ...state }, captured = {};
    const valid = (skillData.resourceRequirements || []).every(rule =>
        Number(state[rule.effect] || 0) >= Number(rule.minStacks || 1));
    if (!valid) return {
        ...skillData, damageProfile: null, damageSequences: [], buffs: [], debuffs: [],
        consumeDebuffs: [], spRecovery: null, energy: 0, sp_cost: 0,
        forcedInflictionBursts: [],
        comboResourceResolution: { before, after: before, captured, unavailable: true }
    };
    for (const change of skillData.resourceChanges) {
        const available = Math.max(0, Number(state[change.effect]) || 0);
        const consumed = change.consume === "all" ? available
            : Math.min(available, Math.max(0, Number(change.consume) || 0));
        state[change.effect] = change.set !== undefined ? Number(change.set)
            : Math.min(Number(change.maxStacks ?? Infinity), available - consumed + Number(change.add || 0));
        if (change.capture) captured[change.capture] = consumed;
        for (const grant of change.grants || []) {
            state[grant.effect] = Math.min(Number(grant.maxStacks ?? Infinity),
                Number(state[grant.effect] || 0) + consumed * Number(grant.ratio ?? 1));
        }
    }
    let resolved = { ...skillData, comboResourceResolution: { before, after: state, captured } };
    const scaling = skillData.resourceDamageScaling;
    if (scaling && skillData.damageProfile) resolved.damageProfile = {
        ...skillData.damageProfile,
        atkMultiplier: Number(skillData.damageProfile.atkMultiplier) +
            Math.min(Number(scaling.maxStacks ?? Infinity), Number(captured[scaling.capture] || 0)) * Number(scaling.perStack || 0)
    };
    for (const outcome of skillData.resourceOutcomes || []) {
        if (Number(captured[outcome.capture] || 0) < Number(outcome.minStacks || 1)) continue;
        resolved = { ...resolved,
            buffs: [...(resolved.buffs || []), ...(outcome.buffs || [])],
            debuffs: [...(resolved.debuffs || []), ...(outcome.debuffs || [])]
        };
    }
    return resolved;
}

function resolveSimulationPhysicalStatusSkill(skillData, effectState = {}) {
    skillData = resolveComboResourceSkill(skillData, effectState);
    skillData = resolveSimulationForcedArtsStatusSkill(skillData, effectState);
    const config = skillData?.physicalStatusResolution;
    if (!config || typeof config !== "object" || Array.isArray(config)) return skillData;

    const vulnerableEffect = normalizeComboEffectKey(config.vulnerableEffect || "vulnerable");
    const statusEffect = normalizeComboEffectKey(config.statusEffect);
    if (!vulnerableEffect || !statusEffect) return skillData;

    const vulnerableStacksBefore = getPhysicalStatusStackCount(effectState, vulnerableEffect);
    const vulnerabilityMode = normalizeComboEffectKey(config.vulnerabilityMode || "consume");
    const baseDebuffs = (Array.isArray(skillData.debuffs) ? skillData.debuffs : [])
        .filter(effect => ![vulnerableEffect, statusEffect].includes(getPhysicalStatusEffectKey(effect)));
    const baseConsumed = (Array.isArray(skillData.consumeDebuffs) ? skillData.consumeDebuffs : [])
        .filter(effect => normalizeComboEffectKey(getConsumedDebuffEffectName(effect)) !== vulnerableEffect);
    const application = config.vulnerableApplication || {};
    const createVulnerableApplication = () => ({
        id: vulnerableEffect,
        name: application.name || "Vulnerable",
        appliesEffect: vulnerableEffect,
        persistsForCombo: true,
        visible: application.visible !== false,
        stackable: true,
        stacksApplied: Math.max(1, Number(application.stacksApplied) || 1),
        maxStacks: Math.max(1, Number(application.maxStacks) || 4),
        iconBase: application.iconBase
    });

    if (vulnerableStacksBefore <= 0) {
        return {
            ...skillData,
            consumeDebuffs: baseConsumed,
            debuffs: [...baseDebuffs, createVulnerableApplication()],
            physicalStatusState: { statusEffect, vulnerableEffect, vulnerableStacksBefore: 0, convertedToVulnerable: true }
        };
    }

    const statusDefinition = config.statusApplication || {};
    const statusApplication = {
        id: statusEffect,
        name: statusDefinition.name || config.statusName || statusEffect,
        appliesEffect: statusEffect,
        persistsForCombo: false,
        visible: statusDefinition.visible !== false,
        iconBase: statusDefinition.iconBase
    };

    if (vulnerabilityMode === "stack") {
        return {
            ...skillData,
            consumeDebuffs: baseConsumed,
            debuffs: [...baseDebuffs, statusApplication, createVulnerableApplication()],
            physicalStatusState: {
                statusEffect,
                vulnerableEffect,
                vulnerableStacksBefore,
                addedStacks: Math.max(1, Number(application.stacksApplied) || 1),
                consumedStacks: 0,
                convertedToVulnerable: false
            }
        };
    }

    return {
        ...skillData,
        consumeDebuffs: [...baseConsumed, { effect: vulnerableEffect, minStacks: 1 }],
        debuffs: [...baseDebuffs, statusApplication],
        physicalStatusState: {
            statusEffect,
            vulnerableEffect,
            vulnerableStacksBefore,
            consumedStacks: config.consumeAllVulnerable === false ? 1 : vulnerableStacksBefore,
            convertedToVulnerable: false
        }
    };
}

function resolveSimulationForcedArtsStatusSkill(skillData, effectState = {}) {
    const config = skillData?.forcedArtsStatus;
    if (!config || typeof config !== "object" || Array.isArray(config)) return skillData;
    const infliction = normalizeComboEffectKey(config.consumeInfliction);
    const status = normalizeComboEffectKey(config.statusEffect);
    if (!infliction || !status) return skillData;
    const consumedStacks = getPhysicalStatusStackCount(effectState, infliction);
    const statusLevel = Math.max(1, Number(config.baseStatusLevel) || 1) + consumedStacks;
    const statusDefinition = config.statusApplication || {};
    const conditionalEffect = getPhysicalStatusEffectKey(config.onConsumedInfliction);
    const debuffs = (Array.isArray(skillData.debuffs) ? skillData.debuffs : [])
        .filter(effect => ![status, conditionalEffect].filter(Boolean).includes(getPhysicalStatusEffectKey(effect)));
    debuffs.push({
        ...statusDefinition, id: status, appliesEffect: status,
        name: `${statusDefinition.name || status} Lv. ${statusLevel}`,
        statusLevel, visible: statusDefinition.visible !== false,
        stackable: false, persistsForCombo: true
    });
    if (consumedStacks > 0 && config.onConsumedInfliction) {
        debuffs.push(config.onConsumedInfliction);
    }
    return {
        ...skillData, debuffs,
        consumeDebuffs: [...(skillData.consumeDebuffs || []).filter(value =>
            normalizeComboEffectKey(getConsumedDebuffEffectName(value)) !== infliction), infliction],
        forcedArtsStatusState: { statusEffect: status, statusLevel, consumedStacks }
    };
}

function addConsumedDebuffTriggersForSkill(skillData, effectMap, contextEffectMap = effectMap) {
    if (!Array.isArray(skillData?.consumeDebuffs)) return;

    skillData.consumeDebuffs.forEach(value => {
        const effectName = getConsumedDebuffEffectName(value);
        if (!effectName || !shouldConsumeDebuffFromEffectMap(skillData, value, contextEffectMap)) return;

        const consumedEffectName = `${effectName}_consumed`;
        const consumedStacks = Math.max(1, Number(contextEffectMap?.[effectName] || 0));
        effectMap[consumedEffectName] = Math.max(
            Number(effectMap[consumedEffectName] || 0),
            consumedStacks
        );
    });
}

function addTransientSkillTypeTriggers(skillData, effectMap) {
    if (!skillData?.type) return;

    const type = skillData.type.toLowerCase();

    if (type === "final strike") addAmountToEffectMap(effectMap, "final_strike", 1);
    if (type === "combo skill") addAmountToEffectMap(effectMap, "combo_skill", 1);
    if (type === "battle skill") addAmountToEffectMap(effectMap, "battle_skill", 1);
    if (type === "ultimate") addAmountToEffectMap(effectMap, "ultimate", 1);
    if (type === "arts burst") addAmountToEffectMap(effectMap, "arts_burst", 1);
    (skillData.forcedInflictionBursts || []).forEach(effect => {
        addAmountToEffectMap(effectMap, "arts_burst", 1);
        addAmountToEffectMap(effectMap, effect.replace(/_infliction$/, "_burst"), 1);
    });
}

function normalizeComboEffectKey(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, "_");
}

function simulationActionRuleConditionMatches(condition, effectMap) {
    if (typeof condition === "string") {
        return Number(effectMap?.[normalizeComboEffectKey(condition)] || 0) >= 1;
    }
    if (!condition || typeof condition !== "object") return true;

    if (Array.isArray(condition.anyOf)) {
        return condition.anyOf.some(option => simulationActionRuleConditionMatches(option, effectMap));
    }
    if (Array.isArray(condition.allOf)) {
        return condition.allOf.every(option => simulationActionRuleConditionMatches(option, effectMap));
    }
    if (Array.isArray(condition.noneOf)) {
        return condition.noneOf.every(option => !simulationActionRuleConditionMatches(option, effectMap));
    }

    const effectName = normalizeComboEffectKey(
        condition.effect || condition.buff || condition.debuff || condition.appliesEffect
    );
    if (!effectName) return true;
    return Number(effectMap?.[effectName] || 0) >= Number(condition.minStacks || 1);
}

function resolveSimulationActionRules(rules, action, effectMap = {}) {
    const nextEffectMap = { ...(effectMap || {}) };
    const emittedEffects = {};
    const matchedRules = [];
    let actionOverride = null;

    const orderedRules = (Array.isArray(rules) ? rules : [])
        .filter(rule => rule && rule.enabled !== false)
        .sort((left, right) => Number(left.priority || 0) - Number(right.priority || 0));

    for (const rule of orderedRules) {
        if (normalizeComboEffectKey(rule.actionType) !== normalizeComboEffectKey(action?.actionType)) continue;
        if (!simulationActionRuleConditionMatches(rule.conditions, nextEffectMap)) continue;

        matchedRules.push(rule);
        (Array.isArray(rule.consumedEffects) ? rule.consumedEffects : []).forEach(value => {
            const effectName = normalizeComboEffectKey(
                typeof value === "string" ? value : value?.effect || value?.id || value?.name
            );
            if (!effectName) return;
            const amount = Math.max(1, Number(typeof value === "object" ? value.amount || 1 : 1));
            const remaining = Number(nextEffectMap[effectName] || 0) - amount;
            if (remaining > 0) nextEffectMap[effectName] = remaining;
            else delete nextEffectMap[effectName];
        });

        (Array.isArray(rule.emittedEffects) ? rule.emittedEffects : []).forEach(effect => {
            const effectName = normalizeComboEffectKey(
                typeof effect === "string" ? effect : effect?.effect || effect?.appliesEffect || effect?.id
            );
            if (!effectName) return;
            const amount = Math.max(1, Number(typeof effect === "object" ? effect.amount || effect.stacksApplied || 1 : 1));
            addAmountToEffectMap(emittedEffects, effectName, amount, effect?.maxStacks || null);
            if (effect?.persistsForCombo === true) {
                addAmountToEffectMap(nextEffectMap, effectName, amount, effect.maxStacks || null);
            }
        });

        if (rule.actionOverride) actionOverride = normalizeComboEffectKey(rule.actionOverride);
        if (rule.stopAfterMatch === true) break;
    }

    return { effectMap: nextEffectMap, emittedEffects, matchedRules, actionOverride };
}

function normalizeComboTriggerDefinitions(skillData) {
    const configuredTriggers = skillData?.comboTriggers;

    if (Array.isArray(configuredTriggers)) return configuredTriggers;
    if (typeof configuredTriggers === "string" && configuredTriggers.trim()) {
        return [{ effect: configuredTriggers.trim(), minStacks: 1 }];
    }
    if (configuredTriggers && typeof configuredTriggers === "object") {
        return [configuredTriggers];
    }
    if (typeof skillData?.comboTrigger === "string" && skillData.comboTrigger.trim()) {
        return [{ effect: skillData.comboTrigger.trim(), minStacks: 1 }];
    }

    return [];
}

function skillConsumesComboEffect(skillData, effectName) {
    const registryEntry = BUFF_REGISTRY?.[effectName];
    if (!registryEntry?.consumeOnSkillType) return false;

    const consumeKey = normalizeComboEffectKey(registryEntry.consumeOnSkillType);
    const skillTypeKey = normalizeComboEffectKey(skillData.type);
    const shortTypeKey = normalizeComboEffectKey(skillData.shortType);

    return consumeKey === skillTypeKey || consumeKey === shortTypeKey;
}

function consumeStackedComboEffectsForSkill(skillData, effectMap, outputMap = effectMap) {
    if (!effectMap) return;
    if (!outputMap) outputMap = effectMap;

    Object.keys(effectMap).forEach(effectName => {
        if (!skillConsumesComboEffect(skillData, effectName)) return;

        const registryEntry = BUFF_REGISTRY?.[effectName];
        if (!registryEntry) return;

        const amount = Number(registryEntry.consumeStacks || 1);

        effectMap[effectName] -= amount;

        if (effectMap[effectName] <= 0) {
            delete effectMap[effectName];

            if (registryEntry.onFullyConsumedEffect) {
                addAmountToEffectMap(
                    outputMap,
                    registryEntry.onFullyConsumedEffect,
                    1
                );
            }
        }
    });
}
function hasRequiredComboRuleEffects(rule, effectMap) {
    const hasEffect = (effectName, minStacks = 1) => {
        const key = normalizeComboEffectKey(effectName);
        return Number(effectMap?.[key] || 0) >= Number(minStacks || 1);
    };

    const requiredEffects = [
        ...(Array.isArray(rule?.requiresBuff) ? rule.requiresBuff : [rule?.requiresBuff]),
        ...(Array.isArray(rule?.requiresEffect) ? rule.requiresEffect : [rule?.requiresEffect]),
        ...(Array.isArray(rule?.requiresDebuff) ? rule.requiresDebuff : [rule?.requiresDebuff])
    ].filter(Boolean);

    const hasRequiredEffects = requiredEffects.every(effectName => hasEffect(effectName));
    const hasRequiredBuffStacks = !rule?.requiresBuffStacks || hasEffect(
        rule.requiresBuffStacks.buff, rule.requiresBuffStacks.minStacks);
    const hasRequiredStacks = !rule?.requiresEffectStacks || hasEffect(
        rule.requiresEffectStacks.effect || rule.requiresEffectStacks.debuff || rule.requiresEffectStacks.buff,
        rule.requiresEffectStacks.minStacks
    );
    const hasNoExcludedEffects = (Array.isArray(rule?.noneOf) ? rule.noneOf : [rule?.noneOf])
        .filter(Boolean)
        .every(effectName => !hasEffect(effectName));

    return hasRequiredEffects && hasRequiredBuffStacks && hasRequiredStacks && hasNoExcludedEffects;
}

function hasRequiredComboBuff(rule, effectMap) {
    return hasRequiredComboRuleEffects(rule, effectMap);
}

function addEffectDefinitionToMap(effect, effectMap) {
    if (!effect?.appliesEffect) return;
    if (typeof recordStageMechanicInflictionApplication === "function") {
        recordStageMechanicInflictionApplication(effectMap, effect);
    }

    const amount = effect.stackable ? (effect.stacksApplied || 1) : 1;

    addAmountToEffectMap(
        effectMap,
        effect.appliesEffect,
        amount,
        effect.maxStacks || null
    );
}

function applyConditionalDebuffsToComboMap(skillData, effectMap, contextEffectMap = effectMap) {
    if (!Array.isArray(skillData?.conditionalDebuffs)) return;

    skillData.conditionalDebuffs.forEach(rule => {
        if (!hasRequiredComboBuff(rule, contextEffectMap)) return;
        if (!Array.isArray(rule.debuffs)) return;

        rule.debuffs.forEach(effect => {
            if (effect.persistsForCombo === false) return;
            addEffectDefinitionToMap(effect, effectMap);
        });
    });
}

function consumeConditionalComboBuffs(skillData, effectMap, contextEffectMap) {
    (skillData?.conditionalDebuffs || []).forEach(rule => {
        const config = rule.consumeBuffStacks;
        if (!config?.buff || !hasRequiredComboBuff(rule, contextEffectMap)) return;
        const key = normalizeComboEffectKey(config.buff);
        const remaining = Number(effectMap[key] || 0) - Number(config.amount || 1);
        if (remaining > 0) effectMap[key] = remaining;
        else delete effectMap[key];
    });
}

function consumeInflictionToBuffFromEffectMap(skillData, effectMap) {
    const config = skillData?.consumeInflictionToBuff;
    if (!config || !config.infliction) return null;

    const infliction = config.infliction;
    const consumedStacks = Number(effectMap[infliction] || 0);
    if (consumedStacks <= 0) return null;

    delete effectMap[infliction];

    return {
        buffName: config.grantBuff,
        amount: consumedStacks * Number(config.ratio || 1),
        maxStacks: Number(config.maxStacks || 4)
    };
}

function consumeInflictionToBuffFromComboMaps(skillData, maps) {
    const config = skillData?.consumeInflictionToBuff;
    if (!config || !config.infliction) return null;

    const infliction = config.infliction;
    let consumedStacks = 0;

    maps.forEach(effectMap => {
        consumedStacks += Number(effectMap[infliction] || 0);
        delete effectMap[infliction];
    });

    if (consumedStacks <= 0) return null;

    return {
        buffName: config.grantBuff,
        amount: consumedStacks * Number(config.ratio || 1),
        maxStacks: Number(config.maxStacks || 4)
    };
}

function getConsumedInflictionBuffFromContext(skillData, contextEffectMap) {
    const config = skillData?.consumeInflictionToBuff;
    if (!config || !config.infliction) return null;

    const consumedStacks = Number(contextEffectMap?.[config.infliction] || 0);
    if (consumedStacks <= 0) return null;

    return {
        buffName: config.grantBuff,
        amount: consumedStacks * Number(config.ratio || 1),
        maxStacks: Number(config.maxStacks || 4)
    };
}

function getMatchingInflictionEffect(skillData, effectMap) {
    const config = skillData?.matchingInfliction;
    if (!config || !Array.isArray(config.candidateEffects)) return null;

    const minStacks = Number(config.minStacks || 1);
    const matchingEffect = config.candidateEffects.find(effectName => {
        return (effectMap[effectName] || 0) >= minStacks;
    });

    if (!matchingEffect) return null;

    return {
        effectName: matchingEffect,
        amount: Number(config.stacksApplied || 1),
        maxStacks: Number(config.maxStacks || 4)
    };
}

function applySkillEffectsToComboMap(
    skillData,
    effectMap,
    includeAvailableAfterChain = false,
    includeTransientTriggers = false,
    contextEffectMap = effectMap,
    skipResourceUpdates = false
) {
    const stageBefore = effectMap === contextEffectMap && typeof beginStageMechanicAction === "function"
        ? beginStageMechanicAction(effectMap) : null;
    if (typeof resolveSiTeamSkill === "function") {
        skillData = resolveSiTeamSkill(skillData,
            typeof selectedTeam !== "undefined" ? selectedTeam : [],
            typeof operators !== "undefined" ? operators : []);
    }
    if (typeof resolveSimulationAttributeVariant === "function") {
        skillData = resolveSimulationAttributeVariant(skillData, skillData?.operatorId);
    }
    skillData = resolveSimulationPhysicalStatusSkill(skillData, contextEffectMap);
    const conditionContext = { ...contextEffectMap };
    const matchedRules = (skillData?.conditionalDebuffs || [])
        .filter(rule => hasRequiredComboBuff(rule, conditionContext));
    const transientComboTriggerEffects = new Set([
        "final_strike",
        "combo_skill",
        "battle_skill",
        "ultimate",
        "knock_down",
        "pull",
        "stagger",
        "lift",
        "operator_attacked",
        "breach"
    ]);

    const allEffects = [
        ...(matchedRules.some(rule => rule.skipNormalDebuffs) ? [] : (Array.isArray(skillData?.debuffs) ? skillData.debuffs : [])),
        ...(matchedRules.some(rule => rule.skipNormalBuffs) ? [] : (Array.isArray(skillData?.buffs) ? skillData.buffs : []))
    ];

    allEffects.forEach(effect => {
        if (!effect.appliesEffect) return;
        if (!includeAvailableAfterChain && effect.availableAfterChain === true) return;

        const isTransientTrigger =
            includeTransientTriggers &&
            (effect.transientTrigger === true || transientComboTriggerEffects.has(effect.appliesEffect));

        if (effect.persistsForCombo === false && !isTransientTrigger) return;

        addEffectDefinitionToMap(effect, effectMap);
    });

    applyConditionalDebuffsToComboMap(skillData, effectMap, conditionContext);
    removeConsumedDebuffsFromEffectMap(skillData, effectMap);

    const consumedInflictionBuff = consumeInflictionToBuffFromEffectMap(skillData, effectMap) ||
        getConsumedInflictionBuffFromContext(skillData, contextEffectMap);

    if (consumedInflictionBuff) {
        addAmountToEffectMap(
            effectMap,
            consumedInflictionBuff.buffName,
            consumedInflictionBuff.amount,
            consumedInflictionBuff.maxStacks
        );
    }

    const matchingInfliction = getMatchingInflictionEffect(
        skillData,
        {
            ...contextEffectMap,
            ...effectMap
        }
    );
    if (matchingInfliction) {
        addAmountToEffectMap(
            effectMap,
            matchingInfliction.effectName,
            matchingInfliction.amount,
            matchingInfliction.maxStacks
        );
    }
    if (effectMap === contextEffectMap) {
        consumeConditionalComboBuffs(skillData, effectMap, conditionContext);
        if (!skipResourceUpdates) applyComboResourceUpdates(skillData, effectMap);
    }
    const stageState = typeof getStageMechanicState === "function" ? getStageMechanicState(effectMap) : null;
    if (stageBefore && stageState?.settings.id === "heavy-armor-b") {
        const beforeReaction = { ...effectMap };
        const resolvedMap = typeof resolveArtsReactions === "function"
            ? resolveArtsReactions(effectMap, stageState.lastAppliedInflictions) : { ...effectMap };
        Object.keys(effectMap).forEach(key => delete effectMap[key]);
        Object.assign(effectMap, resolvedMap);
        resolveStageMechanicAfterSkill(skillData, stageBefore, effectMap, {}, {
            artsReactionApplied: didStageMechanicArtsReactionResolve(beforeReaction, resolvedMap, skillData)
        });
    }
}

function collectPersistentEffectsFromRotationUpToIndex(endIndex) {
    const effectMap = createInitialComboResourceState();
    if (typeof initializeStageMechanicState === "function") initializeStageMechanicState(effectMap);

    for (let i = 0; i <= endIndex; i++) {
        const entry = rotation[i];
        if (!entry) continue;

        const skillData = getSkillById(entry.id);
        if (!skillData) continue;

        applySkillEffectsToComboMap(skillData, effectMap, true, false, effectMap);

        consumeStackedComboEffectsForSkill(
            skillData,
            effectMap,
            effectMap
        );
    }

    return effectMap;
}
function collectEffectsFromSkill(skillData, contextEffectMap = {}) {
    const effectMap = {};
    if (!skillData) return effectMap;

    if (typeof resolveSimulationAttributeVariant === "function") {
        skillData = resolveSimulationAttributeVariant(skillData, skillData?.operatorId);
    }
    skillData = resolveSimulationPhysicalStatusSkill(skillData, contextEffectMap);

    applySkillEffectsToComboMap(skillData, effectMap, false, true, contextEffectMap);
    addConsumedDebuffTriggersForSkill(skillData, effectMap, contextEffectMap);
    addTransientSkillTypeTriggers(skillData, effectMap);

    return effectMap;
}

function collectEffectsFromRotationUpToIndex(endIndex) {
    const effectMap = createInitialComboResourceState();
    if (typeof initializeStageMechanicState === "function") initializeStageMechanicState(effectMap);
    
    for (let i = 0; i <= endIndex; i++) {
        const entry = rotation[i];
        if (!entry) continue;
        
        const skillData = getSkillById(entry.id);
        if (!skillData) continue;
        
        applySkillEffectsToComboMap(skillData, effectMap, true, false, effectMap);
        
        consumeStackedComboEffectsForSkill(
            skillData,
            effectMap,
            effectMap
        );
    }
    
    return effectMap;
}

function getComboSkillsFromEffects(effectMap, sourceOperatorId, currentEffectMap = effectMap) {
    const activeOperators = selectedTeam
        .filter(id => id !== null)
        .map(id => operators.find(op => op.id === id))
        .filter(Boolean);

    const result = [];
    const seen = new Set();

    for (const op of activeOperators) {
        const isSameOperator = op.id === sourceOperatorId;

        for (const baseSkill of op.skills) {
            const skill = typeof resolveSimulationAttributeVariant === "function"
                ? resolveSimulationAttributeVariant(baseSkill, op.id)
                : baseSkill;
            if (isSameOperator && !skill.allowSelfTrigger) continue;
            if (!(skill.resourceRequirements || []).every(rule =>
                Number(effectMap[rule.effect] || 0) >= Number(rule.minStacks || 1))) continue;
            if (skill.comboEventTriggers && !skill.comboEventTriggers.some(effect =>
                Number(currentEffectMap[effect] || 0) > 0)) continue;

            const triggers = normalizeComboTriggerDefinitions(skill);

            if (triggers.length === 0) continue;

            const triggerMode = (skill.comboTriggerMode || "any").toLowerCase();

            const checkTrigger = (trigger) => {
                if (typeof trigger === "string") return (effectMap[trigger] || 0) >= 1;
                if (Array.isArray(trigger.anyOf)) return trigger.anyOf.some(option => checkTrigger(option));
                if (Array.isArray(trigger.allOf)) return trigger.allOf.every(option => checkTrigger(option));
                if (Array.isArray(trigger.noneOf)) {
    return trigger.noneOf.every(effectName => {
        return (effectMap[effectName] || 0) <= 0;
    });
}

                const effectName = trigger.effect;
                const minStacks = trigger.minStacks || 1;

                return (effectMap[effectName] || 0) >= minStacks;
            };

            const matches = triggerMode === "all"
                ? triggers.every(checkTrigger)
                : triggers.some(checkTrigger);

            if (matches && !seen.has(skill.id)) {
                result.push(skill);
                seen.add(skill.id);
            }
        }
    }

    return result;
}

function collectComboCooldownStateUpToIndex(endIndex) {
    const cooldownState = {};

    for (let i = 0; i <= endIndex; i++) {
        const entry = rotation[i];
        if (!entry) continue;

        const skillData = getSkillById(entry.id);
        if (!skillData) continue;

        if ((skillData.type || "").toLowerCase() === "combo skill") {
            cooldownState[skillData.id] = i;
        }
    }

    return cooldownState;
}

function isComboSkillOnCooldown(comboSkill, comboIndex, cooldownState) {
    const cooldown = Number(comboSkill.cooldown || 0);
    if (cooldown <= 0) return false;

    const lastTriggeredAt = cooldownState[comboSkill.id];
    if (lastTriggeredAt === undefined) return false;

    return (comboIndex - lastTriggeredAt) < cooldown;
}

function getComboSkillTeamSlot(skill) {
    const operator = getOperatorBySkillId(skill?.id);
    const slotIndex = selectedTeam.indexOf(operator?.id);

    return slotIndex >= 0 ? slotIndex : selectedTeam.length;
}

function insertComboChain(startSkillId, startIndex) {
    const queue = [startSkillId];
    const alreadyInsertedIds = new Set([startSkillId]);
    const pendingComboSkills = [];

    const MAX_CHAIN_LENGTH = 20;
    let chainCount = 0;

    const persistentEffectMap = collectPersistentEffectsFromRotationUpToIndex(startIndex - 1);
    const chainEffectMap = {};
    const comboCooldownState = collectComboCooldownStateUpToIndex(startIndex - 1);

    while (queue.length > 0) {
        if (chainCount >= MAX_CHAIN_LENGTH) {
            console.warn("Combo chain stopped: maximum chain length reached.");
            break;
        }

        const currentSkillId = queue.shift();
        let currentSkillData = getSkillById(currentSkillId);
        const sourceOperator = getOperatorBySkillId(currentSkillId);

        if (!currentSkillData || !sourceOperator) continue;

        const effectMapBeforeSkill = { ...persistentEffectMap };
        Object.entries(chainEffectMap).forEach(([effectName, amount]) => {
            addAmountToEffectMap(effectMapBeforeSkill, effectName, amount);
        });
        
        currentSkillData = resolveComboResourceSkill(currentSkillData, effectMapBeforeSkill);
        const currentEffects = collectEffectsFromSkill(currentSkillData, effectMapBeforeSkill);
        if (typeof beginStageMechanicAction === "function") beginStageMechanicAction(persistentEffectMap);
        if (typeof recordStageMechanicInflictionApplication === "function") {
            Object.keys(currentEffects).forEach(key => recordStageMechanicInflictionApplication(persistentEffectMap, key));
        }
        applyComboResourceUpdates(currentSkillData, persistentEffectMap);
        consumeConditionalComboBuffs(currentSkillData, persistentEffectMap, effectMapBeforeSkill);
        consumeConditionalComboBuffs(currentSkillData, chainEffectMap, effectMapBeforeSkill);

Object.entries(currentEffects).forEach(([effectName, amount]) => {
    addAmountToEffectMap(chainEffectMap, effectName, amount);
});

consumeStackedComboEffectsForSkill(currentSkillData, chainEffectMap, chainEffectMap);
consumeStackedComboEffectsForSkill(currentSkillData, persistentEffectMap, chainEffectMap);

        removeConsumedDebuffsFromEffectMap(currentSkillData, persistentEffectMap);
        removeConsumedDebuffsFromEffectMap(currentSkillData, chainEffectMap);
        consumeInflictionToBuffFromComboMaps(currentSkillData, [persistentEffectMap, chainEffectMap]);

        const effectMapAfterConsume = { ...persistentEffectMap };

Object.entries(chainEffectMap).forEach(([effectName, amount]) => {
    addAmountToEffectMap(effectMapAfterConsume, effectName, amount);
});

        const matchingInfliction = getMatchingInflictionEffect(currentSkillData, effectMapBeforeSkill);
        if (matchingInfliction) {
            addAmountToEffectMap(chainEffectMap, matchingInfliction.effectName, matchingInfliction.amount, matchingInfliction.maxStacks);
            addAmountToEffectMap(effectMapAfterConsume, matchingInfliction.effectName, matchingInfliction.amount, matchingInfliction.maxStacks);
        }

        const resolvedEffectMap =
            typeof resolveArtsReactions === "function"
                ? resolveArtsReactions(effectMapAfterConsume, Object.keys(currentEffects))
                : effectMapAfterConsume;

        const stageState = typeof getStageMechanicState === "function" ? getStageMechanicState(persistentEffectMap) : null;
        if (stageState?.settings.id === "heavy-armor-b") {
            const stageResult = resolveStageMechanicAfterSkill(currentSkillData, effectMapBeforeSkill, resolvedEffectMap, {}, {
                state: stageState,
                artsReactionApplied: didStageMechanicArtsReactionResolve(effectMapAfterConsume, resolvedEffectMap, currentSkillData)
            });
            Object.entries(stageResult.returnedEffects).forEach(([key, amount]) => {
                if (amount > 0) currentEffects[key] = resolvedEffectMap[key];
            });
            Object.entries(stageResult.consumedEffects).forEach(([key, amount]) => {
                currentEffects[`${key}_consumed`] = amount;
                resolvedEffectMap[`${key}_consumed`] = amount;
            });
            if (stageResult.artsReactionApplied) {
                currentEffects.arts_reaction = 1;
                resolvedEffectMap.arts_reaction = 1;
            }
            // The two combo maps are merged for evaluation. Keep returned enemy
            // stacks in just one map so the next action cannot double them.
            ["vulnerable", "electric_infliction", "heat_infliction", "cryo_infliction", "nature_infliction"].forEach(key => {
                delete persistentEffectMap[key];
                delete chainEffectMap[key];
                if (Number(resolvedEffectMap[key]) > 0) persistentEffectMap[key] = resolvedEffectMap[key];
            });
        }

        const comboSkills = getComboSkillsFromEffects(resolvedEffectMap, sourceOperator.id, currentEffects);

        comboSkills.forEach(comboSkill => {
            if (alreadyInsertedIds.has(comboSkill.id)) return;

            const comboIndex = startIndex + pendingComboSkills.length + 1;
            if (isComboSkillOnCooldown(comboSkill, comboIndex, comboCooldownState)) return;

            alreadyInsertedIds.add(comboSkill.id);
            comboCooldownState[comboSkill.id] = comboIndex;

            pendingComboSkills.push(comboSkill);
            queue.push(comboSkill.id);

            chainCount++;
        });
    }

    pendingComboSkills
        .sort((left, right) => getComboSkillTeamSlot(left) - getComboSkillTeamSlot(right))
        .forEach((comboSkill, offset) => {
            rotation.splice(startIndex + offset + 1, 0, {
                uid: crypto.randomUUID(),
                id: comboSkill.id,
                autoInserted: true
            });
        });
}
