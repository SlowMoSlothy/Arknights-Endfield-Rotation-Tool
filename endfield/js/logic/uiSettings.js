const UI_SIZE_OPTIONS = {
    medium: "medium",
    large: "large",
    xl: "xl",
    xxl: "xxl"
};

const TIMELINE_MODE_OPTIONS = {
    slot: "slot",
    simulation: "simulation"
};

const SIMULATION_TIMELINE_DENSITY_OPTIONS = {
    compact: "compact",
    normal: "normal",
    detailed: "detailed"
};

const SIMULATION_DAMAGE_MODE_OPTIONS = {
    normal: "normal",
    expected: "expected",
    critical: "critical"
};

const DEFAULT_SIMULATION_SP_PER_SECOND = 8;

let uiSettings = {
    rotationSkillSize: UI_SIZE_OPTIONS.medium,
    timelineMode: TIMELINE_MODE_OPTIONS.slot,
    experimentalSimulationEnabled: false,
    simulationSpPerSecond: DEFAULT_SIMULATION_SP_PER_SECOND,
    simulationTimelineDensity: SIMULATION_TIMELINE_DENSITY_OPTIONS.normal,
    simulationDurationSeconds: null,
    simulationDamageMode: SIMULATION_DAMAGE_MODE_OPTIONS.expected,
    simulationTimelineZoom: 1,
    simulationFocusMode: false,
    simulationFocusControlsCollapsed: false,
    simulationQuickSkillsCollapsed: false,
    stageMechanic: { id: "none", initialVulnerability: 0, initialArtsStacks: 0, firstElement: null }
};

function loadUiSettings() {
    const saved = localStorage.getItem("uiSettings");
    if (!saved) return;

    try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
            uiSettings = {
                ...uiSettings,
                ...parsed
            };
        }
    } catch (error) {
        console.error("UI settings could not be loaded:", error);
    }
}

function saveUiSettings() {
    localStorage.setItem("uiSettings", JSON.stringify(uiSettings));
}

function applyUiSettings() {
    const root = document.documentElement;
    root.classList.remove("rotation-size-small");

    // 🔥 automatisch alle size Klassen entfernen
    Object.values(UI_SIZE_OPTIONS).forEach(size => {
        root.classList.remove(`rotation-size-${size}`);
    });

    const size = Object.values(UI_SIZE_OPTIONS).includes(uiSettings.rotationSkillSize)
        ? uiSettings.rotationSkillSize
        : UI_SIZE_OPTIONS.medium;
    uiSettings.rotationSkillSize = size;
    root.classList.add(`rotation-size-${size}`);

    const timelineMode = Object.values(TIMELINE_MODE_OPTIONS).includes(uiSettings.timelineMode)
        ? uiSettings.timelineMode
        : TIMELINE_MODE_OPTIONS.slot;
    uiSettings.timelineMode = timelineMode;
    // Existing and imported simulations keep their timeline and expose the mode switch.
    uiSettings.experimentalSimulationEnabled = uiSettings.experimentalSimulationEnabled === true
        || timelineMode === TIMELINE_MODE_OPTIONS.simulation;
    root.classList.toggle("rotation-mode-simulation", timelineMode === TIMELINE_MODE_OPTIONS.simulation);
    if (timelineMode !== TIMELINE_MODE_OPTIONS.simulation && typeof closeEnemyModal === "function") {
        closeEnemyModal();
    }

    const spPerSecond = Number(uiSettings.simulationSpPerSecond);
    uiSettings.simulationSpPerSecond = Number.isFinite(spPerSecond) && spPerSecond >= 0
        ? spPerSecond
        : DEFAULT_SIMULATION_SP_PER_SECOND;

    const timelineDensity = Object.values(SIMULATION_TIMELINE_DENSITY_OPTIONS).includes(uiSettings.simulationTimelineDensity)
        ? uiSettings.simulationTimelineDensity
        : SIMULATION_TIMELINE_DENSITY_OPTIONS.normal;
    uiSettings.simulationTimelineDensity = timelineDensity;

    const damageMode = Object.values(SIMULATION_DAMAGE_MODE_OPTIONS).includes(uiSettings.simulationDamageMode)
        ? uiSettings.simulationDamageMode
        : SIMULATION_DAMAGE_MODE_OPTIONS.expected;
    uiSettings.simulationDamageMode = damageMode;

    const simulationDurationSeconds = Number(uiSettings.simulationDurationSeconds);
    uiSettings.simulationDurationSeconds = Number.isFinite(simulationDurationSeconds) && simulationDurationSeconds > 0
        ? Math.round(simulationDurationSeconds * 10) / 10
        : null;

    const simulationTimelineZoom = Number(uiSettings.simulationTimelineZoom);
    uiSettings.simulationTimelineZoom = Number.isFinite(simulationTimelineZoom)
        ? Math.max(0.2, Math.min(3, simulationTimelineZoom))
        : 1;
    uiSettings.simulationFocusMode = Boolean(uiSettings.simulationFocusMode);
    uiSettings.simulationFocusControlsCollapsed = Boolean(uiSettings.simulationFocusControlsCollapsed);
    uiSettings.simulationQuickSkillsCollapsed = Boolean(uiSettings.simulationQuickSkillsCollapsed);
    if (typeof normalizeStageMechanicSettings === "function") {
        uiSettings.stageMechanic = normalizeStageMechanicSettings(uiSettings.stageMechanic);
    }

    if (typeof applySimulationLayoutPreferences === "function") {
        applySimulationLayoutPreferences();
    }

    updateSettingsUi();
}

function setRotationSkillSize(size) {
    if (!Object.values(UI_SIZE_OPTIONS).includes(size)) return;

    uiSettings.rotationSkillSize = size;
    saveUiSettings();
    applyUiSettings();

    if (typeof renderRotation === "function") {
        renderRotation();
    }
}

let timelineModeRequestId = 0;

async function setTimelineMode(mode) {
    if (!Object.values(TIMELINE_MODE_OPTIONS).includes(mode)) return;
    if (mode === TIMELINE_MODE_OPTIONS.simulation && !uiSettings.experimentalSimulationEnabled) return;
    const requestId = ++timelineModeRequestId;
    if (mode === TIMELINE_MODE_OPTIONS.simulation && typeof ensureSimulationDataLoaded === "function") {
        try {
            await ensureSimulationDataLoaded();
        } catch (error) {
            console.error("Simulation data could not be loaded:", error);
            return false;
        }
        if (requestId !== timelineModeRequestId || !uiSettings.experimentalSimulationEnabled) return false;
    }

    uiSettings.timelineMode = mode;
    saveUiSettings();
    if (mode === TIMELINE_MODE_OPTIONS.simulation && typeof normalizeSimulationBattleSkillSpTimes === "function") {
        normalizeSimulationBattleSkillSpTimes();
    }
    applyUiSettings();

    if (typeof renderRotation === "function") {
        renderRotation();
    }

    if (typeof renderSkills === "function") {
        renderSkills();
    }

    if (typeof initSkillDragDrop === "function") {
        initSkillDragDrop();
    }
    if (typeof refreshPlannerGuide === "function") refreshPlannerGuide();
}

function setExperimentalSimulationEnabled(enabled) {
    // Hiding the mode must not silently reinterpret an active timed simulation.
    if (!enabled && uiSettings.timelineMode === TIMELINE_MODE_OPTIONS.simulation) return;
    uiSettings.experimentalSimulationEnabled = Boolean(enabled);
    saveUiSettings();
    applyUiSettings();
}

function setSimulationSpPerSecond(value) {
    const spPerSecond = Number(value);
    if (!Number.isFinite(spPerSecond) || spPerSecond < 0) return;

    uiSettings.simulationSpPerSecond = Math.round(spPerSecond * 10) / 10;
    saveUiSettings();
    if (typeof normalizeSimulationBattleSkillSpTimes === "function") {
        normalizeSimulationBattleSkillSpTimes();
    }
    applyUiSettings();

    if (typeof renderRotation === "function") {
        renderRotation();
    }
}

function setSimulationTimelineDensity(value) {
    if (!Object.values(SIMULATION_TIMELINE_DENSITY_OPTIONS).includes(value)) return;

    uiSettings.simulationTimelineDensity = value;
    saveUiSettings();
    applyUiSettings();

    if (typeof renderRotation === "function") {
        renderRotation();
    }
}

function setSimulationDamageMode(value) {
    if (!Object.values(SIMULATION_DAMAGE_MODE_OPTIONS).includes(value)) return;

    uiSettings.simulationDamageMode = value;
    saveUiSettings();
    applyUiSettings();

    if (typeof renderRotation === "function") {
        renderRotation();
    }
}

function openSettingsModal() {
    const modal = document.getElementById("settingsModal");
    if (!modal) return;

    modal.classList.add("open");
    updateSettingsUi();
}

function closeSettingsModal() {
    const modal = document.getElementById("settingsModal");
    if (!modal) return;

    modal.classList.remove("open");
}

function updateSettingsUi() {
    if (typeof updateStageMechanicUi === "function") updateStageMechanicUi();
    const simulationDataStatus = typeof getSimulationDataLoadStatus === "function" ? getSimulationDataLoadStatus() : "ready";
    const loadingSimulation = simulationDataStatus === "loading";
    const status = document.getElementById("simulationDataStatus");
    if (status) {
        status.hidden = !["loading", "error"].includes(simulationDataStatus);
        status.textContent = loadingSimulation ? "Loading simulation data…"
            : simulationDataStatus === "error" ? "Simulation data could not be loaded. Select Simulation to try again." : "";
    }
    document.querySelectorAll("[data-experimental-simulation]").forEach(element => {
        element.hidden = !uiSettings.experimentalSimulationEnabled;
    });
    const inSimulation = uiSettings.timelineMode === TIMELINE_MODE_OPTIONS.simulation;
    document.querySelectorAll("[data-simulation-settings]").forEach(element => {
        element.hidden = !inSimulation;
    });
    const experimentalToggle = document.getElementById("experimentalSimulationToggle");
    if (experimentalToggle) {
        experimentalToggle.checked = uiSettings.experimentalSimulationEnabled;
        experimentalToggle.disabled = inSimulation || loadingSimulation;
    }
    const experimentalHint = document.getElementById("experimentalSimulationHint");
    if (experimentalHint) experimentalHint.hidden = !inSimulation;

    document.querySelectorAll("[data-setting='rotationSkillSize']").forEach(btn => {
        const value = btn.dataset.value;
        btn.classList.toggle("active", value === uiSettings.rotationSkillSize);
    });

    document.querySelectorAll("[data-setting='timelineMode']").forEach(btn => {
        const value = btn.dataset.value;
        const isActive = value === uiSettings.timelineMode;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
        btn.disabled = value === TIMELINE_MODE_OPTIONS.simulation && loadingSimulation;
    });

    document.querySelectorAll("[data-setting='simulationTimelineDensity']").forEach(btn => {
        const value = btn.dataset.value;
        btn.classList.toggle("active", value === uiSettings.simulationTimelineDensity);
    });

    document.querySelectorAll("[data-setting='simulationDamageMode']").forEach(btn => {
        const value = btn.dataset.value;
        const isActive = value === uiSettings.simulationDamageMode;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
    });

    const spPerSecondInput = document.getElementById("simulationSpPerSecondInput");
    if (spPerSecondInput) {
        spPerSecondInput.value = String(uiSettings.simulationSpPerSecond);
    }
}

function initUiSettings() {
    loadUiSettings();
    applyUiSettings();
    if (typeof initStageMechanicControls === "function") initStageMechanicControls();
    if (
        uiSettings.timelineMode === TIMELINE_MODE_OPTIONS.simulation
        && typeof normalizeSimulationBattleSkillSpTimes === "function"
    ) {
        normalizeSimulationBattleSkillSpTimes();
    }

    const openBtn = document.getElementById("openSettingsBtn");
    if (openBtn) {
        openBtn.addEventListener("click", openSettingsModal);
    }

    const closeBtn = document.getElementById("closeSettingsBtn");
    if (closeBtn) {
        closeBtn.addEventListener("click", closeSettingsModal);
    }

    const modal = document.getElementById("settingsModal");
    if (modal) {
        modal.addEventListener("click", (e) => {
            if (e.target === modal) {
                closeSettingsModal();
            }
        });
    }

    document.querySelectorAll("[data-setting='rotationSkillSize']").forEach(btn => {
        btn.addEventListener("click", () => {
            const value = btn.dataset.value;
            setRotationSkillSize(value);
        });
    });

    document.querySelectorAll("[data-setting='timelineMode']").forEach(btn => {
        btn.addEventListener("click", () => {
            const value = btn.dataset.value;
            setTimelineMode(value);
        });
    });

    document.querySelectorAll("[data-setting='simulationTimelineDensity']").forEach(btn => {
        btn.addEventListener("click", () => {
            const value = btn.dataset.value;
            setSimulationTimelineDensity(value);
        });
    });

    document.querySelectorAll("[data-setting='simulationDamageMode']").forEach(btn => {
        btn.addEventListener("click", () => {
            setSimulationDamageMode(btn.dataset.value);
        });
    });

    const spPerSecondInput = document.getElementById("simulationSpPerSecondInput");
    if (spPerSecondInput) {
        spPerSecondInput.addEventListener("change", () => {
            setSimulationSpPerSecond(spPerSecondInput.value);
        });
    }

    document.getElementById("experimentalSimulationToggle")?.addEventListener("change", event => {
        setExperimentalSimulationEnabled(event.target.checked);
    });
}
