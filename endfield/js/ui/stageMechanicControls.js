function getStageMechanicStartPreset(settings) {
    if (settings.initialVulnerability === 0 && settings.initialArtsStacks === 0 && !settings.firstElement) return "fresh";
    if (settings.initialVulnerability === 4 && settings.initialArtsStacks === 4 && settings.firstElement === "electric") return "stagger";
    return "custom";
}

function refreshStageMechanicDraftVisibility() {
    const enabled = document.getElementById("stageMechanicSelect")?.value === "heavy-armor-b";
    const fields = document.getElementById("stageMechanicSetupFields");
    if (fields) {
        fields.hidden = !enabled;
        fields.disabled = !enabled;
    }
}

function updateStageMechanicUi() {
    if (typeof getActiveStageMechanicSettings !== "function") return;
    const settings = getActiveStageMechanicSettings();
    const values = {
        stageMechanicSelect: settings.id,
        stageMechanicPreset: getStageMechanicStartPreset(settings),
        stageMechanicFirstElement: settings.firstElement || "auto",
        stageMechanicVulnerability: String(settings.initialVulnerability),
        stageMechanicArtsStacks: String(settings.initialArtsStacks)
    };
    Object.entries(values).forEach(([id, value]) => {
        const input = document.getElementById(id);
        if (input) input.value = value;
    });
    const summary = document.getElementById("stageMechanicSummary");
    if (summary) summary.textContent = settings.id === "heavy-armor-b"
        ? `Heavy Armor B | ${settings.initialVulnerability} Vul / ${settings.initialArtsStacks} Arts`
        : "None";
    document.getElementById("stageMechanicFirstElement")?.setCustomValidity?.("");
    refreshStageMechanicDraftVisibility();
}

function setStageMechanicSettings(settings) {
    if (typeof uiSettings === "undefined" || typeof normalizeStageMechanicSettings !== "function") return false;
    uiSettings.stageMechanic = normalizeStageMechanicSettings(settings);
    saveUiSettings();
    applyUiSettings();
    if (typeof normalizeQingboMovesInRotation === "function") normalizeQingboMovesInRotation();
    if (typeof syncQingboMoveStateFromRotation === "function") syncQingboMoveStateFromRotation();
    if (typeof saveRotation === "function") saveRotation();
    else if (typeof renderRotation === "function") renderRotation();
    if (typeof refreshSkillsAfterRotationChange === "function") refreshSkillsAfterRotationChange();
    else if (typeof renderSkills === "function") renderSkills();
    return true;
}

function applyStageMechanicDraft(event) {
    event?.preventDefault();
    const firstElementInput = document.getElementById("stageMechanicFirstElement");
    const id = document.getElementById("stageMechanicSelect")?.value || "none";
    const initialArtsStacks = Number(document.getElementById("stageMechanicArtsStacks")?.value || 0);
    const firstElement = firstElementInput?.value === "auto" ? null : firstElementInput?.value;
    firstElementInput?.setCustomValidity?.("");
    if (id === "heavy-armor-b" && initialArtsStacks > 0 && !firstElement) {
        firstElementInput?.setCustomValidity?.("Choose the element of the starting Arts stacks.");
        firstElementInput?.reportValidity?.();
        return false;
    }
    const applied = setStageMechanicSettings({
        id,
        initialVulnerability: Number(document.getElementById("stageMechanicVulnerability")?.value || 0),
        initialArtsStacks,
        firstElement
    });
    if (applied) {
        const panel = document.getElementById("stageMechanicPanel");
        if (panel) panel.open = false;
    }
    return applied;
}

function applyStageMechanicStartPreset(value) {
    if (!["fresh", "stagger"].includes(value)) return;
    const stagger = value === "stagger";
    const vulnerability = document.getElementById("stageMechanicVulnerability");
    const arts = document.getElementById("stageMechanicArtsStacks");
    const element = document.getElementById("stageMechanicFirstElement");
    if (vulnerability) vulnerability.value = stagger ? "4" : "0";
    if (arts) arts.value = stagger ? "4" : "0";
    if (element) {
        element.value = stagger ? "electric" : "auto";
        element.setCustomValidity?.("");
    }
}

function initStageMechanicControls() {
    const form = document.getElementById("stageMechanicForm");
    if (!form || form.dataset.initialized === "true") return;
    form.dataset.initialized = "true";
    form.addEventListener("submit", applyStageMechanicDraft);
    document.getElementById("stageMechanicSelect")?.addEventListener("change", refreshStageMechanicDraftVisibility);
    document.getElementById("stageMechanicPreset")?.addEventListener("change", event => {
        applyStageMechanicStartPreset(event.target.value);
    });
    ["stageMechanicFirstElement", "stageMechanicVulnerability", "stageMechanicArtsStacks"].forEach(id => {
        document.getElementById(id)?.addEventListener("change", () => {
            const preset = document.getElementById("stageMechanicPreset");
            if (preset) preset.value = "custom";
            document.getElementById("stageMechanicFirstElement")?.setCustomValidity?.("");
        });
    });
    updateStageMechanicUi();
}
