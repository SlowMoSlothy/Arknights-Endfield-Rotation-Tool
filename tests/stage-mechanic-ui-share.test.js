import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const scripts = [
    "endfield/js/logic/stageMechanicEngine.js",
    "endfield/js/logic/uiSettings.js",
    "endfield/js/ui/stageMechanicControls.js",
    "endfield/js/logic/shareCode.js"
].map(path => fs.readFileSync(path, "utf8"));
const stagger = { id: "heavy-armor-b", initialVulnerability: 4, initialArtsStacks: 4, firstElement: "electric" };
const plain = value => JSON.parse(JSON.stringify(value));

function mount(savedSettings = null) {
    const values = new Map(savedSettings ? [["uiSettings", JSON.stringify(savedSettings)]] : []);
    const element = () => ({ value: "", dataset: {}, listeners: {}, hidden: false, disabled: false,
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {},
        addEventListener(name, callback) { this.listeners[name] = callback; },
        setCustomValidity(message) { this.validationMessage = message; }, reportValidity() {} });
    const ids = ["stageMechanicPanel", "stageMechanicForm", "stageMechanicSelect", "stageMechanicSetupFields",
        "stageMechanicPreset", "stageMechanicFirstElement", "stageMechanicVulnerability", "stageMechanicArtsStacks", "stageMechanicSummary"];
    const elements = Object.fromEntries(ids.map(id => [id, element()]));
    const normalizedStages = [];
    const c = {
        console, TextEncoder, TextDecoder, URL, URLSearchParams,
        btoa: value => Buffer.from(value, "binary").toString("base64"),
        atob: value => Buffer.from(value, "base64").toString("binary"),
        crypto: { randomUUID: () => "test-entry" },
        document: { readyState: "loading", documentElement: element(), addEventListener() {},
            getElementById: id => elements[id] || null, querySelectorAll: () => [] },
        localStorage: { getItem: key => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) },
        selectedTeam: [27, 34, 5, 11], rotation: [{ id: 2703 }, { id: 2705 }, { id: 2706 }],
        operatorUltimateStates: {}, activeSlotIndex: null,
        operators: [27, 34, 5, 11].map(id => ({ id })),
        BASIC_ATTACK_ACTION_TYPE: "basicAttack", DEFAULT_BASIC_ATTACK_HITS: 4, DEFAULT_BASIC_ATTACK_FINAL_HITS: 1,
        getSkillById: id => ({ id }), compactRotation() {}, ensureSlotCount() {}, saveTeam() {},
        saveRotation() { values.set("rotation", JSON.stringify(c.rotation)); },
        normalizeQingboMovesInRotation() { normalizedStages.push(plain(c.getActiveStageMechanicSettings())); },
        renderRotation() {}, renderSkills() {}, initSkillDragDrop() {}
    };
    c.window = c;
    vm.createContext(c);
    scripts.forEach(source => vm.runInContext(source, c));
    c.initUiSettings();
    return { c, values, elements, normalizedStages, settings: () => vm.runInContext("uiSettings", c) };
}

test("stage mechanic is opt-in and editing its form does not mutate the current rotation", () => {
    const m = mount();
    assert.equal(m.settings().stageMechanic.id, "none");
    assert.equal(m.elements.stageMechanicSetupFields.hidden, true);
    m.elements.stageMechanicSelect.value = "heavy-armor-b";
    m.elements.stageMechanicSelect.listeners.change();
    m.elements.stageMechanicPreset.value = "stagger";
    m.elements.stageMechanicPreset.listeners.change({ target: m.elements.stageMechanicPreset });
    assert.equal(m.elements.stageMechanicArtsStacks.value, "4");
    assert.equal(m.settings().stageMechanic.id, "none");
    assert.equal(m.normalizedStages.length, 0);
    m.elements.stageMechanicForm.listeners.submit({ preventDefault() {} });
    assert.deepEqual(plain(m.settings().stageMechanic), stagger);
    assert.deepEqual(m.normalizedStages, [stagger]);
    assert.deepEqual(JSON.parse(m.values.get("uiSettings")).stageMechanic, stagger);
    assert.deepEqual(plain(m.c.rotation.map(entry => entry.id)), [2703, 2705, 2706]);
});

test("starting Arts stacks require an explicit element and settings survive a reload", () => {
    const m = mount();
    m.elements.stageMechanicSelect.value = "heavy-armor-b";
    m.elements.stageMechanicFirstElement.value = "auto";
    m.elements.stageMechanicArtsStacks.value = "4";
    assert.equal(m.c.applyStageMechanicDraft(), false);
    assert.match(m.elements.stageMechanicFirstElement.validationMessage, /Choose the element/);
    assert.equal(m.settings().stageMechanic.id, "none");
    m.c.setStageMechanicSettings(stagger);
    const reloaded = mount(JSON.parse(m.values.get("uiSettings")));
    assert.deepEqual(plain(reloaded.settings().stageMechanic), stagger);
    assert.equal(reloaded.elements.stageMechanicPreset.value, "stagger");
});

test("version 14 preserves mechanic settings, all skill IDs and ultimate states", () => {
    const m = mount();
    m.c.setStageMechanicSettings(stagger);
    m.c.operatorUltimateStates = { 27: true, 34: true };
    const payload = m.c.parseBuildShareCode(m.c.createBuildShareCode());
    assert.equal(payload.v, 14);
    assert.deepEqual(plain(payload.uiSettings.stageMechanic), stagger);
    assert.deepEqual(plain(payload.rotation.map(entry => entry.id)), [2703, 2705, 2706]);
    assert.deepEqual(plain(payload.operatorUltimateStates), { 27: true, 34: true });
    const none = mount();
    assert.equal(none.c.parseBuildShareCode(none.c.createBuildShareCode()).uiSettings.stageMechanic.id, "none");
});

test("version 14 rejects malformed stacks instead of importing a different setup", () => {
    const m = mount();
    const bytes = m.c.createCompactShareBytesV13();
    bytes.push(1, 5, 4, 3);
    const malformed = "AERT14:" + m.c.encodeShareBytes(bytes);
    assert.throws(() => m.c.parseBuildShareCode(malformed), /Invalid stage mechanic/);
});

test("Discover previews version 14 stage rotations and retains version 13 support", () => {
    const m = mount();
    m.c.setStageMechanicSettings(stagger);
    const currentCode = m.c.createBuildShareCode();
    const legacyCode = m.c.encodeShareBytes([13, ...m.c.createCompactShareBytesV13()]);
    const source = fs.readFileSync("endfield/community/community-page.js", "utf8");
    m.c.text = value => String(value ?? "");
    vm.runInContext(source.slice(source.indexOf("function decodeShareBytes"), source.indexOf("async function loadPreviewActions")), m.c);
    for (const code of [currentCode, legacyCode]) {
        assert.deepEqual(plain(m.c.parsePreviewActions(code).map(action => action.id)), [2703, 2705, 2706]);
    }
});

test("version 13 remains readable and importing it clears a previous boss mechanic", async () => {
    const m = mount();
    const legacy = "AERT13:" + m.c.encodeShareBytes(m.c.createCompactShareBytesV13());
    assert.equal(m.c.parseBuildShareCode(legacy).v, 13);
    m.c.setStageMechanicSettings(stagger);
    await m.c.applyBuildShareCode(legacy);
    assert.equal(m.settings().stageMechanic.id, "none");
    assert.equal(m.normalizedStages.at(-1).id, "none");
});

test("imported stage setup is applied before normalizing Mi Fu's prepared World Splitter", async () => {
    const source = mount();
    source.c.setStageMechanicSettings(stagger);
    const code = source.c.createBuildShareCode();
    const target = mount();
    await target.c.applyBuildShareCode(code);
    assert.deepEqual(target.normalizedStages, [stagger]);
    assert.deepEqual(plain(target.c.rotation.map(entry => entry.id)), [2703, 2705, 2706]);
});
