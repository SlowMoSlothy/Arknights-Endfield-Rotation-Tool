let activeSkillTooltipElement = null;
let qingboSkillMoveState = {};
let argentFlowBattleSkillId = null;
let argentFlowBattleSkillContextKey = null;
const expandedOperatorInfoIds = new Set();
let activeMobileOperatorSlot = null;
let mobileOperatorTabsInitialized = false;

const QINGBO_MOVE_NAME_PATTERNS = [
    { move: 1, pattern: /\b(move\s*1|cloudtrapper)\b/i },
    { move: 2, pattern: /\b(move\s*2|trail\s+and\s+mangle)\b/i },
    { move: 3, pattern: /\b(move\s*3|world\s+splitter)\b/i }
];

const QINGBO_MOVE_ALIAS_PATTERNS = [
    { move: 1, pattern: /\bcloudtrapper\b/i },
    { move: 2, pattern: /\btrail\s+and\s+mangle\b/i },
    { move: 3, pattern: /\bworld\s+splitter\b/i }
];

const QINGBO_MOVE_IDS = {
    2702: 1,
    2705: 2,
    2706: 3
};

function isValidQingboMoveNumber(value) {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= 3;
}

function getQingboMoveNumber(skill) {
    const directMove = Number(skill?.qingboMove ?? skill?.qingbo_move);
    if (isValidQingboMoveNumber(directMove)) return directMove;

    const skillId = Number(skill?.id);
    if (Number.isFinite(skillId) && QINGBO_MOVE_IDS[skillId]) {
        return QINGBO_MOVE_IDS[skillId];
    }

    const iconPath = String(skill?.iconSmall || skill?.icon || "");
    const normalizedIconPath = iconPath.toLowerCase();
    const iconMoveMatch = normalizedIconPath.match(/(?:^|\/)bs[_-]?([123])\.(?:svg|png|webp)$/i);
    if (/\/(?:mifu|mi[_-]?fu)\//i.test(normalizedIconPath) && iconMoveMatch) {
        return Number(iconMoveMatch[1]);
    }

    const skillName = String(skill?.name || "");
    if (!/qingbo\s+triplex/i.test(skillName)) {
        const aliasMatch = QINGBO_MOVE_ALIAS_PATTERNS.find(item => item.pattern.test(skillName));
        return aliasMatch ? aliasMatch.move : null;
    }

    const nameMatch = QINGBO_MOVE_NAME_PATTERNS.find(item => item.pattern.test(skillName));
    return nameMatch ? nameMatch.move : null;
}

function ensureQingboMoveMetadata(skill) {
    const moveNumber = getQingboMoveNumber(skill);
    if (!isValidQingboMoveNumber(moveNumber)) return null;

    skill.qingboMove = moveNumber;
    if (!Number.isFinite(Number(skill.nextQingboMove)) && moveNumber < 3) {
        skill.nextQingboMove = moveNumber + 1;
    }

    return moveNumber;
}

function isQingboTriplexMove(skill) {
    return Number.isFinite(ensureQingboMoveMetadata(skill));
}

function getQingboMovesForOperator(op) {
    if (!Array.isArray(op?.skills)) return [];

    return op.skills
        .filter(isQingboTriplexMove)
        .sort((a, b) => Number(a.qingboMove) - Number(b.qingboMove));
}

function resolveSiRotationBattleSkillState(op, normalizeEntries = false) {
    if (Number(op?.id) !== 33 || typeof getSiBattleSkillAction !== "function") return null;
    const stages = {};
    (op.skills || []).forEach(skill => {
        const action = getSiBattleSkillAction(skill);
        if (action) stages[action] = skill;
    });
    if (!stages.brushwork || !stages.initial_stroke || !stages.final_stroke) return null;
    const simulation = typeof isSimulationTimelineMode === "function" && isSimulationTimelineMode();
    const secondsPerSlot = simulation && typeof getTimelineSecondsPerSlot === "function"
        ? getTimelineSecondsPerSlot(typeof getTimelineBasicAttackData === "function" ? getTimelineBasicAttackData() : null)
        : 1;
    const entries = (typeof rotation !== "undefined" && Array.isArray(rotation) ? rotation : [])
        .map((entry, index) => ({entry, index, time: simulation
            ? (typeof getRotationEntryTime === "function" ? getRotationEntryTime(entry, index, secondsPerSlot)
                : (Number.isFinite(Number(entry?.time)) ? Number(entry.time) : index * secondsPerSlot))
            : null}))
        .filter(item => item.entry);
    if (simulation) entries.sort((a, b) => (a.time - b.time) || (a.index - b.index));
    let state = {nextAction: "brushwork", expiresAt: null, drawn: false, hostAlive: true};
    let changed = false;
    entries.forEach(({entry, time}) => {
        state = expireSiBattleSkillStage(state, time);
        let skill = (op.skills || []).find(candidate => candidate.id === entry.id)
            || (typeof getSkillById === "function" ? getSkillById(entry.id) : null);
        const isOwnStage = (op.skills || []).some(candidate => candidate.id === entry.id)
            && getSiBattleSkillAction(skill);
        if (isOwnStage) {
            const expected = stages[state.nextAction];
            if (normalizeEntries && entry.id !== expected.id) {
                entry.id = expected.id;
                changed = true;
            }
            // Replay the legal stage even when previewing an old imported rotation.
            skill = expected;
        }
        state = advanceSiBattleSkillStage(state, skill, time);
    });
    return {skill: stages[state.nextAction], stages, state, changed};
}

function getSiDisplaySkillsForOperator(op) {
    const resolved = resolveSiRotationBattleSkillState(op);
    if (!resolved) return null;
    const stageIds = Object.values(resolved.stages).map(skill => skill.id);
    if (typeof selectedSkill !== "undefined" && stageIds.includes(selectedSkill?.id)) {
        selectedSkill = { ...selectedSkill, id: resolved.skill.id };
    }
    let inserted = false;
    return (op.skills || []).flatMap(skill => {
        if (!stageIds.includes(skill.id)) return [{skill}];
        if (inserted) return [];
        inserted = true;
        return [{skill: resolved.skill}];
    });
}

function normalizeSiBattleSkillStagesInRotation() {
    if (typeof operators === "undefined" || !Array.isArray(operators)) return false;
    const si = operators.find(op => Number(op.id) === 33);
    return resolveSiRotationBattleSkillState(si, true)?.changed || false;
}

function getArgentFlowBattleSkillVariants(op) {
    if (Number(op?.id) !== 34) return [];
    return [3402, 3405].map(id => (op.skills || []).find(skill => Number(skill.id) === id)).filter(Boolean);
}

function getArgentFlowBattleSkillFromRotation(op) {
    const variants = getArgentFlowBattleSkillVariants(op);
    if (variants.length !== 2) return null;
    const simulation = typeof isSimulationTimelineMode === "function" && isSimulationTimelineMode();
    const secondsPerSlot = simulation && typeof getTimelineSecondsPerSlot === "function"
        ? getTimelineSecondsPerSlot(typeof getTimelineBasicAttackData === "function" ? getTimelineBasicAttackData() : null)
        : 1;
    const entries = (typeof rotation !== "undefined" && Array.isArray(rotation) ? rotation : [])
        .map((entry, index) => ({entry, time: simulation
            ? (typeof getRotationEntryTime === "function" ? getRotationEntryTime(entry, index, secondsPerSlot)
                : Number(entry?.time) || 0) : null}))
        .filter(item => item.entry);
    const comboEntries = entries.filter(({entry}) => Number(entry.id) === 3403);
    if (!comboEntries.length) return variants[0];
    // Slot mode describes order only; do not invent a duration for each slot.
    if (!simulation) return variants[1];
    const lastTime = Math.max(0, ...entries.map(item => item.time));
    const duration = typeof getOperatorFormsForOperator === "function"
        ? Number(getOperatorFormsForOperator(op.id).find(form => Number(form.activationSkillId) === 3403)?.durationSeconds) || 20
        : 20;
    return comboEntries.some(item => lastTime >= item.time && lastTime < item.time + duration)
        ? variants[1] : variants[0];
}

function getArgentFlowDisplaySkills(op) {
    const variants = getArgentFlowBattleSkillVariants(op);
    if (variants.length !== 2) return null;
    const contextKey = JSON.stringify([
        typeof isSimulationTimelineMode === "function" && isSimulationTimelineMode(),
        (typeof rotation !== "undefined" && Array.isArray(rotation) ? rotation : [])
            .filter(Boolean).map(entry => [entry.id, entry.time ?? null])
    ]);
    if (contextKey !== argentFlowBattleSkillContextKey) {
        argentFlowBattleSkillId = getArgentFlowBattleSkillFromRotation(op).id;
        argentFlowBattleSkillContextKey = contextKey;
        if (typeof selectedSkill !== "undefined" && variants.some(skill => skill.id === selectedSkill?.id)) {
            selectedSkill = {...selectedSkill, id: argentFlowBattleSkillId};
        }
    }
    const active = variants.find(skill => Number(skill.id) === Number(argentFlowBattleSkillId))
        || getArgentFlowBattleSkillFromRotation(op);
    argentFlowBattleSkillId = active.id;
    let inserted = false;
    return (op.skills || []).flatMap(skill => {
        if (!variants.some(variant => variant.id === skill.id)) return [{skill}];
        if (inserted) return [];
        inserted = true;
        return [{skill: active, battleSkillVariants: variants}];
    });
}

function cycleArgentFlowBattleSkill(op, currentSkillId) {
    const variants = getArgentFlowBattleSkillVariants(op);
    const next = variants.find(skill => skill.id !== currentSkillId);
    if (variants.length !== 2 || !next) return;
    argentFlowBattleSkillId = next.id;
    if (typeof selectedSkill !== "undefined" && variants.some(skill => skill.id === selectedSkill?.id)) {
        selectedSkill = {...selectedSkill, id: next.id};
    }
    renderSkills();
    if (typeof initSkillDragDrop === "function") initSkillDragDrop();
    if (typeof updateSelectedUI === "function") updateSelectedUI();
}

function createBattleSkillVariantSwitch(op, skillData) {
    const variants = getArgentFlowBattleSkillVariants(op);
    const next = variants.find(skill => skill.id !== skillData.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "battle-skill-switch-btn";
    button.textContent = Number(skillData.id) === 3405 ? "2" : "1";
    button.dataset.buttonTooltip = `Switch Battle Skill to ${next.name}`;
    button.setAttribute("aria-label", `Switch ${op.name} Battle Skill to ${next.name}`);
    button.title = "Bolt Rush replaces Darkness Cowed for 20s after Stars Shifted. Simulation resolves the variant at the placed time.";
    const stopEvent = event => { event.preventDefault(); event.stopPropagation(); };
    button.addEventListener("pointerdown", stopEvent);
    button.addEventListener("pointerup", stopEvent);
    button.addEventListener("click", event => {
        stopEvent(event);
        cycleArgentFlowBattleSkill(op, skillData.id);
    });
    return button;
}

function getDisplaySkillsForOperator(op) {
    const argentFlowSkills = getArgentFlowDisplaySkills(op);
    if (argentFlowSkills) return argentFlowSkills;
    const siSkills = getSiDisplaySkillsForOperator(op);
    if (siSkills) return siSkills;
    const qingboMoves = getQingboMovesForOperator(op);
    if (qingboMoves.length <= 1) {
        return (op.skills || []).map(skill => ({ skill }));
    }

    const selectedId = qingboSkillMoveState[op.id];
    const activeMove = qingboMoves.find(skill => skill.id === selectedId) || qingboMoves[0];
    qingboSkillMoveState[op.id] = activeMove.id;

    const displaySkills = [];
    let qingboInserted = false;

    (op.skills || []).forEach(skill => {
        if (isQingboTriplexMove(skill)) {
            if (!qingboInserted) {
                displaySkills.push({
                    skill: activeMove,
                    switchGroup: qingboMoves
                });
                qingboInserted = true;
            }
            return;
        }

        displaySkills.push({ skill });
    });

    return displaySkills;
}

function getNextQingboMoveForSkill(op, skillData) {
    const qingboMoves = getQingboMovesForOperator(op);
    if (qingboMoves.length <= 1 || !isQingboTriplexMove(skillData)) return null;

    const nextMoveNumber = Number(skillData.nextQingboMove);
    const currentIndex = qingboMoves.findIndex(skill => skill.id === skillData.id);

    return Number.isFinite(nextMoveNumber)
        ? qingboMoves.find(skill => Number(skill.qingboMove) === nextMoveNumber) || null
        : qingboMoves[(currentIndex + 1 + qingboMoves.length) % qingboMoves.length] || null;
}

function getQingboMoveByNumber(op, moveNumber) {
    return getQingboMovesForOperator(op).find(skill => Number(skill.qingboMove) === Number(moveNumber)) || null;
}

function getFirstQingboMove(op) {
    return getQingboMovesForOperator(op)[0] || null;
}

function getNextQingboMoveInSequence(op, currentSkill) {
    return getNextQingboMoveForSkill(op, currentSkill) || getFirstQingboMove(op);
}

function resolveQingboRotationMoveState(normalizeEntries = false) {
    const nextMoveByOperatorId = {};
    const persistentEffectMap = {};
    if (typeof initializeStageMechanicState === "function") initializeStageMechanicState(persistentEffectMap);
    let changed = false;
    if (!Array.isArray(rotation)) return { nextMoveByOperatorId, changed };

    if (typeof operators !== "undefined" && Array.isArray(operators)) {
        operators.forEach(op => {
            const firstMove = getFirstQingboMove(op);
            if (firstMove) nextMoveByOperatorId[op.id] = firstMove.id;
        });
    }

    const useSimulationOrder = typeof isSimulationTimelineMode === "function" && isSimulationTimelineMode();
    const rotationItems = rotation.map((entry, index) => ({ entry, index })).filter(item => item.entry);
    if (useSimulationOrder) {
        rotationItems.sort((left, right) => {
            const leftTime = typeof getRotationEntryTime === "function"
                ? getRotationEntryTime(left.entry, left.index, 0)
                : Number(left.entry?.time || 0);
            const rightTime = typeof getRotationEntryTime === "function"
                ? getRotationEntryTime(right.entry, right.index, 0)
                : Number(right.entry?.time || 0);
            return (leftTime - rightTime) || (left.index - right.index);
        });
    }

    rotationItems.forEach(({ entry }) => {
        let skillData = typeof getSkillById === "function" ? getSkillById(entry.id) : null;
        if (!skillData) return;
        const op = typeof getOperatorBySkillId === "function" ? getOperatorBySkillId(skillData.id) : null;
        if (!op) return;

        if (isQingboTriplexMove(skillData)) {
            const expectedMove = getQingboMovesForOperator(op).find(move => move.id === nextMoveByOperatorId[op.id])
                || getFirstQingboMove(op);
            if (expectedMove && skillData.id !== expectedMove.id) {
                if (normalizeEntries) {
                    entry.id = expectedMove.id;
                    changed = true;
                }
                skillData = expectedMove;
            }

            const requiredStacks = Number(skillData?.requiresConsumedVulnerableStacks);
            const consumedEffect = normalizeComboEffectKey(
                skillData?.requiredConsumedEffect || skillData?.physicalStatusResolution?.vulnerableEffect || "vulnerable"
            );
            const stacksBefore = Math.max(0, Number(persistentEffectMap[consumedEffect]) || 0);
            const nextMoveNumber = Number.isFinite(requiredStacks) && requiredStacks > 0
                ? (stacksBefore >= requiredStacks ? Number(skillData.nextQingboMove) : Number(skillData.fallbackQingboMove || 1))
                : Number(skillData.nextQingboMove);
            const nextMove = getQingboMoveByNumber(op, nextMoveNumber) || getFirstQingboMove(op);
            if (nextMove) nextMoveByOperatorId[op.id] = nextMove.id;
        }

        if (typeof applySkillEffectsToComboMap === "function") {
            applySkillEffectsToComboMap(skillData, persistentEffectMap, true, false, persistentEffectMap);
        }
        if (typeof consumeStackedComboEffectsForSkill === "function") {
            consumeStackedComboEffectsForSkill(skillData, persistentEffectMap, persistentEffectMap);
        }

        if (!isQingboTriplexMove(skillData) && Number.isFinite(Number(skillData.nextQingboMove))) {
            const shortcutMove = getQingboMoveByNumber(op, Number(skillData.nextQingboMove));
            if (shortcutMove) nextMoveByOperatorId[op.id] = shortcutMove.id;
        }
    });

    return { nextMoveByOperatorId, changed };
}

function normalizeQingboMovesInRotation() {
    // Keep the existing edit/load hooks shared by both conditional skill chains.
    const siChanged = normalizeSiBattleSkillStagesInRotation();
    return resolveQingboRotationMoveState(true).changed || siChanged;
}

function syncQingboMoveStateFromRotation() {
    const { nextMoveByOperatorId } = resolveQingboRotationMoveState(false);

    Object.entries(nextMoveByOperatorId).forEach(([operatorId, skillId]) => {
        qingboSkillMoveState[operatorId] = skillId;
    });
}

function refreshSkillsAfterRotationChange() {
    syncQingboMoveStateFromRotation();
    argentFlowBattleSkillContextKey = null;
    renderSkills();
    if (typeof initSkillDragDrop === "function") initSkillDragDrop();
    if (typeof updateSelectedUI === "function") updateSelectedUI();
}

function cycleQingboMove(op, currentSkillId) {
    const qingboMoves = getQingboMovesForOperator(op);
    if (qingboMoves.length <= 1) return;

    const currentIndex = qingboMoves.findIndex(skill => skill.id === currentSkillId);
    const nextMove = qingboMoves[(currentIndex + 1 + qingboMoves.length) % qingboMoves.length];
    qingboSkillMoveState[op.id] = nextMove.id;

    if (typeof selectedSkill !== "undefined" && selectedSkill && qingboMoves.some(skill => skill.id === selectedSkill.id)) {
        selectedSkill = { id: nextMove.id };
    }

    renderSkills();
    if (typeof initSkillDragDrop === "function") initSkillDragDrop();
    if (typeof updateSelectedUI === "function") updateSelectedUI();
}

function advanceQingboMoveAfterPlacement(skillId) {
    const skillData = typeof getSkillById === "function" ? getSkillById(skillId) : null;
    if (!isQingboTriplexMove(skillData)) return false;

    const op = typeof getOperatorBySkillId === "function" ? getOperatorBySkillId(skillId) : null;
    const qingboMoves = getQingboMovesForOperator(op);
    if (!op || qingboMoves.length <= 1) return false;

    const nextMove = getNextQingboMoveForSkill(op, skillData);
    if (!nextMove) return false;

    qingboSkillMoveState[op.id] = nextMove.id;

    if (typeof selectedSkill !== "undefined" && selectedSkill && qingboMoves.some(skill => skill.id === selectedSkill.id)) {
        selectedSkill = { id: nextMove.id };
    }

    renderSkills();
    if (typeof initSkillDragDrop === "function") initSkillDragDrop();
    if (typeof updateSelectedUI === "function") updateSelectedUI();

    return true;
}

function createQingboSwitchButton(op, skillData, switchGroup) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "qingbo-switch-btn";
    button.textContent = String(skillData.qingboMove);
    button.dataset.buttonTooltip = "Switch Qingbo move";
    button.setAttribute("aria-label", `Switch ${skillData.name}`);
    button.setAttribute("title", `Move ${skillData.qingboMove} of ${switchGroup.length}`);

    const stopSwitchEvent = (event) => {
        event.preventDefault();
        event.stopPropagation();
    };

    button.addEventListener("pointerdown", stopSwitchEvent);
    button.addEventListener("pointerup", stopSwitchEvent);
    button.addEventListener("click", (event) => {
        stopSwitchEvent(event);
        cycleQingboMove(op, skillData.id);
    });

    return button;
}

function ensureGlobalSkillTooltip() {
    let tooltip = document.getElementById("globalSkillTooltip");

    if (!tooltip) {
        tooltip = document.createElement("div");
        tooltip.id = "globalSkillTooltip";
        tooltip.className = "global-tooltip";
        document.body.appendChild(tooltip);
    }

    return tooltip;
}

function buildSkillTooltipHtml(skillData) {
    const elementType = normalizeSkillElementType(skillData.elementType);
    const isBasicAttack = skillData.isBasicAttack === true;
    const battleSkillSpCost = typeof getBattleSkillSpCost === "function"
        ? getBattleSkillSpCost(skillData)
        : null;
    const firstStatLabel = isBasicAttack ? "Hits" : "CD";
    const firstStatValue = isBasicAttack ? skillData.hitCount : `${skillData.cooldown ?? "-"}s`;
    const secondStatLabel = isBasicAttack ? "Final" : (battleSkillSpCost !== null ? "SP" : "EN");
    const secondStatValue = isBasicAttack
        ? `${skillData.finalHitCount || 1} hit${Number(skillData.finalHitCount || 1) === 1 ? "" : "s"}`
        : (battleSkillSpCost ?? skillData.energy ?? "-");
    const basicAttackTiming = isBasicAttack && typeof getBasicAttackHitTimeline === "function"
        ? getBasicAttackHitTimeline(skillData)
            .map(hit => `${hit.hit}: ${formatBasicAttackSeconds(hit.time)}`)
            .join(" / ")
        : "";
    const animationSummary = isBasicAttack && Array.isArray(skillData.animations)
        ? skillData.animations
            .map(animation => `${animation.label}: ${animation.hits} hit${animation.hits === 1 ? "" : "s"} in ${formatBasicAttackSeconds(animation.duration)}`)
            .join(" / ")
        : "";
    const basicAttackDetails = isBasicAttack
        ? `
            <div class="tooltip-description">Hit timing: ${basicAttackTiming || "-"}</div>
            <div class="tooltip-description">Animations: ${animationSummary || "-"}</div>
        `
        : "";

    const limitations = [skillData.simulationLimitations].flat().filter(Boolean)
        .map(value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])))
        .map(value => `<div class="tooltip-description"><strong>Simulation:</strong> ${value}</div>`).join("");

    return `
        <div class="tooltip-card tooltip-element-${elementType}">
            <div class="tooltip-header">
                <div class="tooltip-title">${skillData.name || "Skill"}</div>
                <div class="tooltip-accent-line"></div>
            </div>

            <div class="tooltip-operator">${skillData.operator || "-"}</div>
            <div class="tooltip-type">${skillData.type || "-"}</div>

            <div class="tooltip-stat-row">
                <div class="tooltip-stat">
                    <span>${firstStatLabel}</span>
                    <strong>${firstStatValue}</strong>
                </div>
                <div class="tooltip-stat-divider"></div>
                <div class="tooltip-stat">
                    <span>${secondStatLabel}</span>
                    <strong>${secondStatValue}</strong>
                </div>
            </div>

            <div class="tooltip-description">${formatTooltipDescription(skillData.description)}</div>
            ${basicAttackDetails}
            ${limitations}
        </div>
    `;
}

function positionSkillTooltip(targetEl) {
    const tooltip = ensureGlobalSkillTooltip();
    const rect = targetEl.getBoundingClientRect();
    const margin = 10;
    const tooltipRect = tooltip.getBoundingClientRect();
    let left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
    let top = rect.top - tooltipRect.height - margin;
    if (left < 8) left = 8;
    if (left + tooltipRect.width > window.innerWidth - 8) left = window.innerWidth - tooltipRect.width - 8;
    if (top < 8) top = rect.bottom + margin;
    if (window.innerWidth <= 700) {
        left = Math.max(8, Math.min(left, window.innerWidth - tooltipRect.width - 8));
        top = Math.max(8, Math.min(rect.bottom + margin, window.innerHeight - tooltipRect.height - 8));
    }
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
}

function showSkillTooltip(targetEl, skillData) {
    const tooltip = ensureGlobalSkillTooltip();
    tooltip.innerHTML = buildSkillTooltipHtml(skillData);
    tooltip.classList.add("visible");
    requestAnimationFrame(() => positionSkillTooltip(targetEl));
    activeSkillTooltipElement = targetEl;
}

function hideSkillTooltip() {
    const tooltip = document.getElementById("globalSkillTooltip");
    if (!tooltip) return;
    tooltip.classList.remove("visible");
    activeSkillTooltipElement = null;
}

function toggleSkillTooltip(targetEl, skillData) {
    if (activeSkillTooltipElement === targetEl) return hideSkillTooltip();
    showSkillTooltip(targetEl, skillData);
}

function attachSkillTooltipEvents(skillEl, skillData) {
    let holdTimer = null;
    let start = null;
    const cancelHold = () => { clearTimeout(holdTimer); holdTimer = null; };
    skillEl.addEventListener("pointerdown", event => {
        if (window.innerWidth > 700 || event.button > 0) return;
        delete skillEl.dataset.longPressConsumed;
        start = {x: event.clientX, y: event.clientY};
        holdTimer = setTimeout(() => {
            skillEl.dataset.longPressConsumed = "true";
            showSkillTooltip(skillEl, skillData);
        }, 500);
    });
    skillEl.addEventListener("pointermove", event => {
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancelHold();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(type => skillEl.addEventListener(type, cancelHold));
    skillEl.addEventListener("contextmenu", event => { if (window.innerWidth <= 700) event.preventDefault(); });
    skillEl.addEventListener("mouseenter", () => { if (window.innerWidth > 900) showSkillTooltip(skillEl, skillData); });
    skillEl.addEventListener("mouseleave", () => { if (window.innerWidth > 900) hideSkillTooltip(); });
    skillEl.addEventListener("mousemove", () => {
        if (window.innerWidth <= 900) return;
        const tooltip = document.getElementById("globalSkillTooltip");
        if (tooltip?.classList.contains("visible")) positionSkillTooltip(skillEl);
    });
    skillEl.addEventListener("click", (e) => {
        if (window.innerWidth > 900) return;
        e.preventDefault();
        e.stopPropagation();
        if (window.innerWidth <= 700) return;
        toggleSkillTooltip(skillEl, skillData);
    });
}

function initMobileSkillTooltipClose() {
    if (window.mobileSkillTooltipCloseInitialized) return;
    window.mobileSkillTooltipCloseInitialized = true;
    document.addEventListener("click", (e) => {
        if (window.innerWidth > 900) return;
        if (e.target.closest(".skill-small") || e.target.closest("#globalSkillTooltip")) return;
        hideSkillTooltip();
    });
    window.addEventListener("resize", hideSkillTooltip);
}

function createSwapOperatorButton(op, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swap-operator-btn";
    button.dataset.buttonTooltip = "Change operator";
    button.setAttribute("aria-label", `${op.name} wechseln`);
    button.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M7 7h11"></path>
            <path d="M15 4l3 3l-3 3"></path>
            <path d="M17 17H6"></path>
            <path d="M9 14l-3 3l3 3"></path>
        </svg>
    `;

    button.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const teamSlotIndex = selectedTeam.findIndex(id => id === op.id);
        openTeamSelectionModal(teamSlotIndex >= 0 ? teamSlotIndex : index);
    };

    return button;
}

function createSkillOperatorDetailButton(op) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "operator-skill-detail-btn";
    button.dataset.buttonTooltip = "Operator Database";
    button.setAttribute("aria-label", `${op.name} in der Operator-Datenbank anzeigen (neuer Tab)`);

    button.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();

        window.open(createOperatorLandingPageUrl(op), "_blank", "noopener");
    });

    return button;
}

function createAddOperatorCard(index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "operator-skill-add-card";
    button.setAttribute("aria-label", `Operator fuer Slot ${index + 1} auswaehlen`);
    button.innerHTML = `<span class="operator-skill-add-plus">+</span>`;
    button.addEventListener("click", () => openTeamSelectionModal(index));
    return button;
}

function getWeaponLoadoutSummary(weapon) {
    if (!weapon) return "No weapon equipped";

    const details = [];
    const level = Number(weapon.baseStatsLevel);
    const attack = Number(weapon.baseAtk);
    if (Number.isFinite(level)) details.push(`Lv. ${level}`);
    if (Number.isFinite(attack)) details.push(`${attack} ATK`);
    if (weapon.passiveName) details.push(weapon.passiveName);
    return details.join(" / ") || "Equipped";
}

function createWeaponLoadoutControl(op) {
    const control = document.createElement("div");
    control.className = "operator-weapon-loadout";

    const icon = document.createElement("span");
    icon.className = "operator-weapon-loadout-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `
        <svg viewBox="0 0 24 24" focusable="false">
            <path d="M14.5 4.5l5 5"></path>
            <path d="M13 6l5 5L9 20H4v-5z"></path>
            <path d="M11 8l5 5"></path>
        </svg>
    `;

    const label = document.createElement("label");
    label.className = "operator-weapon-loadout-label";
    label.textContent = "Weapon";

    const select = document.createElement("select");
    select.className = "operator-weapon-loadout-select";
    select.setAttribute("aria-label", `Equip weapon for ${op.name}`);

    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = "No weapon";
    select.appendChild(emptyOption);

    const compatibleWeapons = typeof getCompatibleWeaponsForOperator === "function"
        ? getCompatibleWeaponsForOperator(op)
        : [];
    compatibleWeapons.forEach(weapon => {
        const option = document.createElement("option");
        option.value = String(weapon.key);
        option.textContent = `${weapon.name} (${Number(weapon.rarity) || "?"}-star)`;
        select.appendChild(option);
    });

    const equippedKey = typeof getEquippedWeaponKey === "function"
        ? getEquippedWeaponKey(op.id)
        : null;
    select.value = equippedKey || "";
    select.disabled = compatibleWeapons.length === 0;

    const summary = document.createElement("div");
    summary.className = "operator-weapon-loadout-summary";
    const updateSummary = () => {
        const weapon = typeof getWeaponByKey === "function" ? getWeaponByKey(select.value) : null;
        summary.textContent = compatibleWeapons.length === 0
            ? "No compatible weapons"
            : getWeaponLoadoutSummary(weapon);
        control.classList.toggle("equipped", Boolean(weapon));
        select.title = weapon
            ? `${weapon.name}: ${getWeaponLoadoutSummary(weapon)}`
            : summary.textContent;
    };
    updateSummary();

    select.addEventListener("click", event => event.stopPropagation());
    select.addEventListener("change", event => {
        event.stopPropagation();
        if (typeof setEquippedWeaponForOperator === "function") {
            setEquippedWeaponForOperator(op.id, select.value);
        }
        updateSummary();
    });

    label.appendChild(select);
    control.appendChild(icon);
    control.appendChild(label);
    control.appendChild(summary);
    return control;
}

function getOperatorAttributeVariantOptions(op) {
    const options = new Map();
    (Array.isArray(op?.skills) ? op.skills : []).forEach(skill => {
        (Array.isArray(skill?.attributeVariants) ? skill.attributeVariants : []).forEach(variant => {
            const key = String(variant?.key || variant?.variantKey || "").trim().toLowerCase();
            if (!key || options.has(key)) return;
            options.set(key, {
                key,
                label: key === "intellect" ? "INT" : key === "will" ? "WILL" : (variant.label || key).toUpperCase()
            });
        });
    });
    return [...options.values()];
}

function createOperatorAttributeVariantControl(op) {
    const options = getOperatorAttributeVariantOptions(op);
    if (options.length < 2) return null;

    const control = document.createElement("div");
    control.className = "operator-attribute-variant";
    control.setAttribute("role", "group");
    control.setAttribute("aria-label", `${op.name} attribute stance`);
    const selected = typeof getOperatorAttributeVariantSelection === "function"
        ? getOperatorAttributeVariantSelection(op.id)
        : null;
    const representativeSkill = (op.skills || []).find(skill => Array.isArray(skill?.attributeVariants));
    const automaticSelection = representativeSkill && typeof resolveSimulationAttributeVariant === "function"
        ? resolveSimulationAttributeVariant(representativeSkill, op.id)?.attributeVariantKey
        : null;
    const activeKey = selected || automaticSelection || options[0].key;
    options.forEach((option, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = option.label;
        button.className = "operator-attribute-variant-btn";
        const isActive = option.key === activeKey;
        button.classList.toggle("active", isActive);
        button.setAttribute("aria-pressed", String(isActive));
        button.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            if (typeof setOperatorAttributeVariantSelection === "function") {
                setOperatorAttributeVariantSelection(op.id, option.key);
            }
            renderSkills();
            if (typeof initSkillDragDrop === "function") initSkillDragDrop();
            if (typeof updateSelectedUI === "function") updateSelectedUI();
        });
        control.appendChild(button);
    });
    return control;
}

function resolveSkillForAttributeSelection(skill, op) {
    return typeof resolveSimulationAttributeVariant === "function"
        ? resolveSimulationAttributeVariant(skill, op?.id)
        : skill;
}

function getOperatorSkillCardBackground(op) {
    if (/\/avatars\/(?:refined\/|Mimino\.png)/.test(String(op?.icon || ""))) return op.icon;
    const operatorSlug = String(op?.slug || "").trim().toLowerCase();
    if (operatorSlug === "liino") {
        const battleSkill = Array.isArray(op?.skills)
            ? op.skills.find(skill => String(skill?.shortType || "").trim().toUpperCase() === "BS")
            : null;
        return battleSkill?.icon || op?.icon || op?.background;
    }
    return op?.background || op?.icon;
}

function createOperatorInfoTrait(label, iconPath, element = false) {
    const trait = document.createElement("div");
    trait.className = `operator-info-trait${element ? " is-element" : ""}`;
    if (iconPath) {
        const icon = document.createElement("img");
        icon.src = iconPath;
        icon.alt = "";
        icon.setAttribute("aria-hidden", "true");
        icon.addEventListener("error", () => icon.remove());
        trait.appendChild(icon);
    }
    const text = document.createElement("span");
    text.textContent = label;
    trait.appendChild(text);
    return trait;
}

function createOperatorInfoLoadoutButton(op, slot) {
    const weaponSlot = slot === "weapon";
    const weapon = typeof getEquippedWeapon === "function" ? getEquippedWeapon(op.id) : null;
    const loadout = typeof getOperatorLoadout === "function" ? getOperatorLoadout(op.id) : {};
    const gear = !weaponSlot && loadout[slot] && typeof getGearByKey === "function"
        ? getGearByKey(loadout[slot].key, slot.startsWith("kit") ? "kits" : slot) : null;
    const label = weaponSlot ? "Weapon" : {armor: "Armor", gloves: "Gloves", kit1: "Kit 1", kit2: "Kit 2"}[slot];
    const value = weaponSlot ? (weapon?.name || "Choose weapon")
        : (gear?.name || "Not equipped");
    const button = document.createElement("button");
    button.type = "button";
    button.className = weaponSlot ? "operator-info-loadout-button" : "operator-info-gear-slot";
    button.dataset.loadoutSlot = slot;
    button.classList.toggle("equipped", weaponSlot ? Boolean(weapon) : Boolean(gear));
    button.setAttribute("aria-label", `${op.name}: ${label} · ${value}`);
    button.setAttribute("aria-haspopup", "dialog");
    button.title = `${label}: ${value}`;
    button.disabled = typeof openOperatorLoadoutModal !== "function";

    if (weaponSlot && typeof createLoadoutWeaponIcon === "function") {
        button.appendChild(createLoadoutWeaponIcon("operator-info-loadout-icon", weapon));
    } else if (!weaponSlot && typeof createLoadoutGearIcon === "function") {
        button.appendChild(createLoadoutGearIcon("operator-info-gear-icon", gear, slot));
    }
    const copy = document.createElement("span");
    copy.className = "operator-info-loadout-copy";
    const heading = document.createElement("span");
    heading.className = weaponSlot ? "operator-info-loadout-label" : "operator-info-gear-label";
    heading.textContent = label;
    const summary = document.createElement("span");
    summary.className = "operator-info-loadout-value";
    summary.textContent = value;
    if (weaponSlot) {
        copy.append(heading, summary);
        button.appendChild(copy);
    } else {
        button.appendChild(heading);
    }
    button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (typeof hideSkillTooltip === "function") hideSkillTooltip();
        if (typeof openOperatorLoadoutModal === "function") openOperatorLoadoutModal(op.id, slot);
    });
    return button;
}

function createPlannerOperatorPortrait(op, index, className = "") {
    const element = typeof normalizeSkillElementType === "function" ? normalizeSkillElementType(op.elementType) : "neutral";
    const portrait = createOperatorAvatarFrame(op, element, index);
    portrait.classList.add("operator-info-portrait");
    if (className) portrait.classList.add(className);
    portrait.setAttribute("aria-hidden", "true");
    const image = portrait.querySelector("img");
    image.alt = "";
    if (!className) image.loading = "lazy";
    return portrait;
}

function createOperatorSideInfo(op, index) {
    const hero = document.createElement("div");
    hero.className = "operator-side-info";
    hero.id = `operatorSideInfo-${op.id}`;
    const traits = document.createElement("div");
    traits.className = "operator-info-traits";
    const element = typeof normalizeSkillElementType === "function"
        ? normalizeSkillElementType(op.elementType) : String(op.elementType || "neutral").toLowerCase();
    traits.appendChild(createOperatorInfoTrait(
        typeof formatElementLabel === "function" ? formatElementLabel(element) : element,
        typeof getFilterIconPath === "function" ? getFilterIconPath("element", element) : "", true
    ));
    traits.appendChild(createOperatorInfoTrait(
        op.operatorClass || "Class unknown",
        op.operatorClass && typeof getFilterIconPath === "function" ? getFilterIconPath("operatorClass", op.operatorClass) : ""
    ));
    if (index === 0) {
        const leader = document.createElement("span");
        leader.className = "operator-info-leader";
        leader.textContent = "Leader";
        traits.appendChild(leader);
    }
    const portrait = createPlannerOperatorPortrait(op, index);
    const loadout = document.createElement("div");
    loadout.className = "operator-info-loadout";
    loadout.appendChild(createOperatorInfoLoadoutButton(op, "weapon"));
    const gearRow = document.createElement("div");
    gearRow.className = "operator-info-gear-row";
    gearRow.setAttribute("role", "group");
    gearRow.setAttribute("aria-label", `${op.name} equipment`);
    ["armor", "gloves", "kit1", "kit2"].forEach(slot => gearRow.appendChild(createOperatorInfoLoadoutButton(op, slot)));
    hero.append(traits, portrait, loadout, gearRow);
    return hero;
}

function createMobileOperatorInfoToggle(op, index, operatorWrapper) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "operator-mobile-info-toggle";
    button.setAttribute("aria-label", `${op.name}: equipment and operator information`);
    button.setAttribute("aria-controls", `operatorSideInfo-${op.id}`);
    const portrait = createPlannerOperatorPortrait(op, index, "operator-info-mobile-avatar");
    const copy = document.createElement("span");
    copy.className = "operator-mobile-info-copy";
    const name = document.createElement("span");
    name.textContent = op.name;
    copy.appendChild(name);
    if (index === 0) {
        const leader = document.createElement("span");
        leader.className = "operator-info-leader";
        leader.textContent = "Leader";
        copy.appendChild(leader);
    }
    const chevron = document.createElement("span");
    chevron.className = "operator-mobile-info-chevron";
    chevron.setAttribute("aria-hidden", "true");
    const gearLabel = document.createElement("span");
    gearLabel.textContent = "Gear";
    const arrow = document.createElement("span");
    arrow.className = "operator-mobile-chevron-icon";
    chevron.append(gearLabel, arrow);
    const update = () => {
        const expanded = expandedOperatorInfoIds.has(op.id);
        operatorWrapper.classList.toggle("is-info-expanded", expanded);
        button.setAttribute("aria-expanded", String(expanded));
        button.title = expanded ? "Hide equipment and operator information" : "Show equipment and operator information";
    };
    update();
    button.append(portrait, copy, chevron);
    button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (expandedOperatorInfoIds.has(op.id)) expandedOperatorInfoIds.delete(op.id);
        else expandedOperatorInfoIds.add(op.id);
        update();
    });
    return button;
}

function updateMobileOperatorTabs() {
    const list = document.getElementById("skillList");
    if (!list) return;
    const mobile = window.innerWidth <= 700;
    const tabs = [...list.querySelectorAll(".operator-mobile-tab")];
    const panels = list.querySelectorAll(".operators-skills-grid > .operator-skill-wrapper");
    const tabList = list.querySelector(".operator-mobile-tabs");
    if (tabList) tabList.hidden = !mobile;
    tabs.forEach(tab => {
        const selected = Number(tab.dataset.teamSlot) === activeMobileOperatorSlot;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach(panel => {
        panel.hidden = mobile && Number(panel.dataset.teamSlot) !== activeMobileOperatorSlot;
        panel.setAttribute("role", mobile ? "tabpanel" : "group");
        if (mobile) panel.setAttribute("aria-labelledby", `operatorSkillTab-${panel.dataset.teamSlot}`);
        else panel.removeAttribute("aria-labelledby");
    });
}

function createMobileOperatorTab(op, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "operator-mobile-tab";
    button.id = `operatorSkillTab-${index}`;
    button.dataset.teamSlot = String(index);
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", `operatorSkillPanel-${index}`);
    button.setAttribute("aria-label", op ? `${op.name}${index === 0 ? " · Leader" : ""}` : `Choose operator for slot ${index + 1}`);
    if (op) {
        button.dataset.operatorPortrait = op.icon || "";
        if (index === 0) button.dataset.leader = "true";
        const portrait = createPlannerOperatorPortrait(op, index, "operator-tab-avatar");
        button.appendChild(portrait);
    } else {
        const plus = document.createElement("span");
        plus.className = "operator-tab-empty";
        plus.textContent = "+";
        plus.setAttribute("aria-hidden", "true");
        button.appendChild(plus);
    }
    const name = document.createElement("span");
    name.className = "operator-tab-name";
    name.textContent = op?.name || `Slot ${index + 1}`;
    button.appendChild(name);
    const activate = (slot, focus = false) => {
        activeMobileOperatorSlot = slot;
        hideSkillTooltip();
        updateMobileOperatorTabs();
        if (focus) document.getElementById(`operatorSkillTab-${slot}`)?.focus();
    };
    button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        activate(index, true);
    });
    button.addEventListener("keydown", event => {
        const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const count = selectedTeam.length;
        const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + count) % count;
        activate(next, true);
    });
    return button;
}

function createMobileOperatorSummary(op, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mobile-operator-summary";
    button.setAttribute("aria-label", `${op.name}: operator actions`);
    button.title = op.name;
    button.setAttribute("aria-haspopup", "dialog");
    const image = document.createElement("img");
    image.src = op.icon || op.background;
    image.alt = "";
    const name = document.createElement("span");
    name.textContent = op.name;
    button.append(image, name);
    if (index === 0) button.dataset.leader = "true";
    button.addEventListener("click", () => {
        const dialog = document.createElement("dialog");
        dialog.className = "mobile-operator-actions";
        dialog.setAttribute("aria-label", `${op.name} actions`);
        const title = document.createElement("strong");
        title.textContent = `${index === 0 ? "Leader · " : ""}${op.name}`;
        dialog.appendChild(title);
        const actions = [
            ["Change operator", () => openTeamSelectionModal(index)],
            ["Operator details", () => window.open(createOperatorLandingPageUrl(op), "_blank", "noopener")]
        ];
        if (typeof openOperatorLoadoutModal === "function") actions.push(["Equipment", () => openOperatorLoadoutModal(op.id)]);
        actions.push(["Close", () => {}]);
        actions.forEach(([label, action]) => {
            const control = document.createElement("button");
            control.type = "button";
            control.textContent = label;
            control.addEventListener("click", () => { dialog.close(); action(); });
            dialog.appendChild(control);
        });
        dialog.addEventListener("close", () => { dialog.remove(); button.focus(); });
        document.body.appendChild(dialog);
        dialog.showModal();
    });
    return button;
}

function renderSkills() {
    const list = document.getElementById("skillList");
    if (!list) return;
    const focusedTabSlot = list.querySelector(".operator-mobile-tab:focus")?.dataset.teamSlot;
    list.innerHTML = "";
    hideSkillTooltip();
    initMobileSkillTooltipClose();
    const wrapper = document.createElement("div");
    wrapper.className = "operators-skills-grid";
    const tabs = document.createElement("div");
    tabs.className = "operator-mobile-tabs";
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Team operators");
    if (activeMobileOperatorSlot === null || activeMobileOperatorSlot >= selectedTeam.length) {
        const firstOperator = selectedTeam.findIndex(id => id !== null && operators.some(op => op.id === id));
        activeMobileOperatorSlot = Math.max(0, firstOperator);
    }
    selectedTeam.forEach((opId, index) => {
        const op = opId !== null ? operators.find(operator => operator.id === opId) : null;
        tabs.appendChild(createMobileOperatorTab(op, index));
        const operatorWrapper = document.createElement("div");
        operatorWrapper.className = "operator-skill-wrapper";
        operatorWrapper.id = `operatorSkillPanel-${index}`;
        operatorWrapper.dataset.teamSlot = String(index);
        operatorWrapper.setAttribute("aria-label", op ? `${op.name} skills and equipment` : `Team slot ${index + 1}`);
        if (index === 0) operatorWrapper.classList.add("leader");

        if (!op) {
            operatorWrapper.classList.add("empty");
            operatorWrapper.appendChild(createAddOperatorCard(index));
            wrapper.appendChild(operatorWrapper);
            return;
        }

        const operatorElement = typeof normalizeSkillElementType === "function"
            ? normalizeSkillElementType(op.elementType)
            : String(op.elementType || "neutral").trim().toLowerCase();
        operatorWrapper.classList.add(`operator-element-${operatorElement || "neutral"}`);
        operatorWrapper.classList.add("has-side-info");
        operatorWrapper.dataset.operatorId = String(op.id);

        const card = document.createElement("div");
        card.className = "operator-skill-card";
        const bgPath = getOperatorSkillCardBackground(op);
        const bgUrl = new URL(bgPath, document.baseURI).href;
        card.dataset.operatorPortrait = bgPath;

        card.style.setProperty("--operator-bg", `url("${bgUrl}")`);
        if (index === 0) card.classList.add("leader");

        const swapBtn = createSwapOperatorButton(op, index);
        const detailBtn = createSkillOperatorDetailButton(op);
        

        const opRow = document.createElement("div");
        opRow.className = "operator-row";
        const opName = document.createElement("div");
        opName.className = "operator-skill-name";
        opName.textContent = op.name;
        opRow.appendChild(opName);
        opRow.appendChild(createMobileOperatorInfoToggle(op, index, operatorWrapper));
        const skillRow = document.createElement("div");
        skillRow.className = "skill-row operator-owned-skill-row";
        skillRow.setAttribute("aria-label", `${op.name} skills`);
        const skillOwner = document.createElement("div");
        skillOwner.className = "operator-skill-owner";
        const skillOwnerDot = document.createElement("span");
        skillOwnerDot.className = "operator-skill-owner-dot";
        skillOwnerDot.setAttribute("aria-hidden", "true");
        const skillOwnerName = document.createElement("span");
        skillOwnerName.textContent = `${op.name} skills`;
        skillOwner.append(skillOwnerDot, skillOwnerName);
        const attributeVariantControl = createOperatorAttributeVariantControl(op);
        if (attributeVariantControl) skillOwner.appendChild(attributeVariantControl);
        skillRow.appendChild(skillOwner);
        const visibleSkills = getDisplaySkillsForOperator(op)
            .filter(({skill}) => uiSettings?.timelineMode !== "simulation" || !isFinalStrikeSkillForPanel(skill));
        skillRow.style.setProperty("--mobile-skill-count", String(Math.min(6, Math.max(1, visibleSkills.length))));
        visibleSkills.forEach(({ skill, switchGroup, battleSkillVariants }) => {
            skill = resolveSkillForAttributeSelection(skill, op);
            const div = document.createElement("div");
            div.className = "skill skill-small";
            div.dataset.id = String(skill.id);
            div.dataset.largeIcon = skill.icon;
            const skillData = { ...skill, operator: op.name };
            if (typeof getSimulationSkillLane === "function") {
                div.dataset.skillLane = getSimulationSkillLane(skillData);
            }
            div.appendChild(createSkillIcon(skillData, { size: "small", useSmallIcon: true }));
            if (Array.isArray(switchGroup) && switchGroup.length > 1) {
                div.classList.add("qingbo-switch");
                div.dataset.qingboMove = String(skillData.qingboMove);
                div.appendChild(createQingboSwitchButton(op, skillData, switchGroup));
            }
            if (battleSkillVariants) {
                div.classList.add("battle-skill-switch");
                div.appendChild(createBattleSkillVariantSwitch(op, skillData));
            }
            skillRow.appendChild(div);
            attachSkillTooltipEvents(div, skillData);
        });
        opRow.appendChild(detailBtn);
        opRow.appendChild(swapBtn);
        card.appendChild(opRow);
        card.appendChild(createOperatorSideInfo(op, index));
        operatorWrapper.appendChild(card);
        operatorWrapper.appendChild(skillRow);
        wrapper.appendChild(operatorWrapper);
    });
    list.append(tabs, wrapper);
    updateMobileOperatorTabs();
    if (!mobileOperatorTabsInitialized) {
        mobileOperatorTabsInitialized = true;
        window.addEventListener("resize", updateMobileOperatorTabs);
    }
    if (focusedTabSlot !== undefined && window.innerWidth <= 700) {
        document.getElementById(`operatorSkillTab-${focusedTabSlot}`)?.focus();
    }
    renderRotationQuickSkills();
    if (typeof updateMobileUndoButton === "function") updateMobileUndoButton();
}

function createQuickSkillSource(skill, operator, battleSkillVariants = null) {
    const item = document.createElement("div");
    item.className = "skill skill-small rotation-quick-skill";
    item.dataset.id = String(skill.id);
    item.dataset.largeIcon = skill.icon;
    const skillData = { ...skill, operator: operator.name };
    if (typeof getSimulationSkillLane === "function") {
        item.dataset.skillLane = getSimulationSkillLane(skillData);
    }
    item.appendChild(createSkillIcon(skillData, { size: "small", useSmallIcon: true }));
    if (battleSkillVariants) {
        item.classList.add("battle-skill-switch");
        item.appendChild(createBattleSkillVariantSwitch(operator, skillData));
    }
    if (skill.siHostEvent) {
        item.setAttribute("aria-label", skill.name);
        item.title = skill.name;
        const label = document.createElement("span");
        label.className = "si-host-event-label";
        label.textContent = skill.quickLabel;
        item.appendChild(label);
    }
    attachSkillTooltipEvents(item, skillData);
    return item;
}

let rotationQuickSkillsCollapsed = false;

function createQuickSkillsToggle() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rotation-quick-skills-toggle";
    button.innerHTML = `
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path d="M4 12.5 10 6.5l6 6"></path>
        </svg>`;

    const sync = () => {
        button.setAttribute("aria-expanded", String(!rotationQuickSkillsCollapsed));
        button.setAttribute("aria-label", rotationQuickSkillsCollapsed ? "Expand quick skills" : "Collapse quick skills");
        button.title = rotationQuickSkillsCollapsed ? "Expand quick skills" : "Collapse quick skills";
    };
    sync();
    button.addEventListener("click", () => {
        rotationQuickSkillsCollapsed = !rotationQuickSkillsCollapsed;
        if (typeof uiSettings !== "undefined") {
            uiSettings.simulationQuickSkillsCollapsed = rotationQuickSkillsCollapsed;
            if (typeof saveUiSettings === "function") saveUiSettings();
        }
        const dock = button.closest(".rotation-quick-skills");
        dock?.classList.toggle("is-collapsed", rotationQuickSkillsCollapsed);
        const content = dock?.querySelector(".rotation-quick-skills-content");
        if (content) content.hidden = rotationQuickSkillsCollapsed;
        sync();
        window.scheduleSimulationFocusStickyOffsets?.();
    });
    return button;
}

function renderRotationQuickSkills() {
    const dock = document.getElementById("rotationQuickSkills");
    if (!dock) return;
    dock.replaceChildren();
    const isSimulation = uiSettings?.timelineMode === "simulation";
    rotationQuickSkillsCollapsed = Boolean(uiSettings?.simulationQuickSkillsCollapsed);
    dock.hidden = !isSimulation;
    if (!isSimulation) return;

    const heading = document.createElement("div");
    heading.className = "rotation-quick-skills-heading";
    const title = document.createElement("strong");
    title.textContent = "Quick Skills";
    const hint = document.createElement("span");
    hint.textContent = "Drag directly to the timeline";
    heading.append(title, hint);

    const content = document.createElement("div");
    content.className = "rotation-quick-skills-content";
    content.hidden = rotationQuickSkillsCollapsed;

    const eventGroups = document.createElement("div");
    eventGroups.className = "rotation-quick-skills-events";

    const groups = document.createElement("div");
    groups.className = "rotation-quick-skills-groups";

    const availableCombatEvents = (Array.isArray(simulationTriggerEvents) ? simulationTriggerEvents : [])
        .filter(event => !event.siHostEvent || selectedTeam.some(id => Number(id) === 33));
    if (availableCombatEvents.length > 0) {
        const eventGroup = document.createElement("div");
        eventGroup.className = "rotation-quick-skill-group is-combat-events";
        const eventName = document.createElement("span");
        eventName.className = "rotation-quick-skill-name";
        eventName.textContent = "Combat Events";
        const eventRow = document.createElement("div");
        eventRow.className = "skill-row rotation-quick-skill-row";
        const eventSource = { name: "Combat Event" };
        availableCombatEvents.forEach(eventData => {
            eventRow.appendChild(createQuickSkillSource(eventData, eventSource));
        });
        eventGroup.append(eventName, eventRow);
        eventGroups.appendChild(eventGroup);
    }

    selectedTeam.forEach(operatorId => {
        const operator = operators.find(candidate => candidate.id === operatorId);
        if (!operator) return;
        const skills = getDisplaySkillsForOperator(operator)
            .map(entry => ({...entry, skill: resolveSkillForAttributeSelection(entry.skill, operator)}))
            .filter(({skill}) => !isFinalStrikeSkillForPanel(skill));
        if (!skills.length) return;

        const group = document.createElement("div");
        group.className = "rotation-quick-skill-group";
        const name = document.createElement("span");
        name.className = "rotation-quick-skill-name";
        name.textContent = operator.name;
        const row = document.createElement("div");
        row.className = "skill-row rotation-quick-skill-row";
        row.style.setProperty("--mobile-skill-count", String(Math.max(1, skills.length)));
        skills.forEach(({skill, battleSkillVariants}) => row.appendChild(createQuickSkillSource(skill, operator, battleSkillVariants)));
        group.append(createMobileOperatorSummary(operator, selectedTeam.indexOf(operatorId)), name, row);
        groups.appendChild(group);
    });

    if (!groups.childElementCount && !eventGroups.childElementCount) {
        dock.hidden = true;
        return;
    }
    if (eventGroups.childElementCount) content.appendChild(eventGroups);
    if (groups.childElementCount) content.appendChild(groups);
    groups.addEventListener("wheel", event => {
        if (groups.scrollWidth <= groups.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
        event.preventDefault();
        groups.scrollLeft += event.deltaY;
    }, { passive: false });
    const toggle = createQuickSkillsToggle();
    dock.classList.toggle("is-collapsed", rotationQuickSkillsCollapsed);
    dock.append(heading, content, toggle);
    window.scheduleSimulationFocusStickyOffsets?.();
}

function isFinalStrikeSkillForPanel(skill) {
    const type = String(skill?.type || skill?.baseType || "").toLowerCase();
    const shortType = String(skill?.shortType || "").toLowerCase();
    return type === "final strike" || shortType === "fs";
}

function getSkillById(id) {
    for (const op of operators) {
        const skill = op.skills.find(s => s.id === id);
        if (skill) return { ...skill, operator: op.name };
    }
    const enemySkill = getEnemySkillById(id);
    if (enemySkill) return enemySkill;
    const simulationEvent = Array.isArray(simulationTriggerEvents)
        ? simulationTriggerEvents.find(eventData => Number(eventData.id) === Number(id))
        : null;
    if (simulationEvent) return { ...simulationEvent, operator: "Combat Event" };
    return null;
}

function getComboSkillByTrigger(trigger) {
    for (const op of operators) {
        for (const skill of op.skills) {
            if (skill.comboTrigger === trigger) return skill;
        }
    }
    return null;
}

function getOperatorBySkillId(skillId) {
    for (const op of operators) {
        if (op.skills.some(skill => skill.id === skillId)) return op;
    }
    const enemy = getEnemyBySkillId(skillId);
    if (enemy) return enemy;
    return null;
}

function getComboSkillFromSelectedTeam(trigger, sourceOperatorId) {
    const activeOperators = operators.filter(op => selectedTeam.includes(op.id));
    for (const op of activeOperators) {
        if (op.id === sourceOperatorId) continue;
        const comboSkill = op.skills.find(skill => skill.comboTrigger === trigger);
        if (comboSkill) return comboSkill;
    }
    return null;
}
