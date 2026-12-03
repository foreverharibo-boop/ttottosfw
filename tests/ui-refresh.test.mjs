import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const nsfw = source.includes("const MODULE_NAME = 'ttotto-nsfw'");
const prefix = nsfw ? 'tns' : 'tsf';
function runtime() {
    const nodes = new Map();
    const node = id => {
        if (!nodes.has(id)) nodes.set(id, { value: '', textContent: '', hidden: false,
            listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; },
            querySelector() { return null; }, classList: { toggle() {} } });
        return nodes.get(id);
    };
    const settings = { enabled: true, adultConfirmed: true, armMode: 'manual', diagnosticsEnabled: false };
    const context = { extensionSettings: { [nsfw ? 'ttotto-nsfw' : 'ttotto-sfw']: settings },
        chatMetadata: {}, chat: [], saveSettingsDebounced() {}, saveMetadataDebounced() {} };
    const calls = { scene: 0, stage: 0, report: 0, preview: 0 };
    const env = { calls, SillyTavern: { getContext: () => context }, URL, structuredClone, AbortController,
        document: { getElementById: node, querySelectorAll: () => [] }, window: {}, console,
        setTimeout() { return 1; }, clearTimeout() {} };
    vm.createContext(env);
    const script = source.slice(0, source.indexOf('const bootContext = getContext();'))
        .replaceAll('export function ', 'function ').replace('import.meta.url', "'file:///extension/index.js'");
    vm.runInContext(script + `
        getSettings(); getChatMeta(); uiReady = true;
        syncDiagnosticFetch = () => {};
        renderStatePanel = () => { calls.scene++; };
        renderSlowBurnPanel = () => { calls.stage++; };
        diagnosticReport = () => { calls.report++; return 'report'; };
        buildInjection = () => { calls.preview++; return 'preview'; };
        refreshPromptSize = () => {};
        globalThis.api = { updateUi, updateSlowBurnUi, renderDiagnostics, diagnosticRecord,
            bindUi, getChatMeta, scheduleAutoRefine,
            show(open, tab = 'state') { popupOpen = open; activeUiTab = tab; } };
    `, env);
    return { api: env.api, calls, settings, node, env };
}

test('closed settings do no scene rendering, diagnostics or preview work', () => {
    const r = runtime(); r.api.show(false, 'diagnostics'); r.settings.diagnosticsEnabled = true;
    r.api.updateUi(); r.api.updateSlowBurnUi(); r.api.renderDiagnostics();
    assert.deepEqual(r.calls, { scene: 0, stage: 0, report: 0, preview: 0 });
});

test('diagnostic payloads stay lazy while off and recording does not render a hidden tab', () => {
    const r = runtime(); let computed = 0;
    r.api.diagnosticRecord('test', () => { computed++; return { message: 1 }; });
    assert.equal(computed, 0);
    r.api.scheduleAutoRefine();
    r.api.show(true, 'diagnostics'); r.api.renderDiagnostics();
    assert.equal(r.calls.report, 0);
    r.settings.diagnosticsEnabled = true; r.api.show(true, 'state');
    r.api.diagnosticRecord('test', () => { computed++; return { message: 1 }; });
    assert.equal(computed, 1); assert.equal(r.calls.report, 0);
    r.api.show(true, 'diagnostics'); r.api.renderDiagnostics();
    assert.equal(r.calls.report, 1);
});

test('bound previous/next buttons change pacing without rebuilding state lists', () => {
    const r = runtime(); r.api.bindUi(); r.api.show(true);
    r.api.getChatMeta().slowBurnStageOverride = 3;
    r.node(`${prefix}-prompt-preview`).hidden = true;
    r.node(`${prefix}-slow-burn-next`).listeners.click();
    assert.equal(r.api.getChatMeta().slowBurnStageOverride, 4);
    r.node(`${prefix}-slow-burn-prev`).listeners.click();
    assert.equal(r.api.getChatMeta().slowBurnStageOverride, 3);
    assert.equal(r.calls.stage, 2); assert.equal(r.calls.scene, 0);
    assert.equal(r.calls.preview, 0); assert.equal(r.calls.report, 0);
    r.node(`${prefix}-prompt-preview`).hidden = false;
    r.api.updateSlowBurnUi();
    assert.equal(r.calls.preview, 1);
});
