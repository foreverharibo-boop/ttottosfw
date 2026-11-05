import test from 'node:test';
import assert from 'node:assert/strict';
import { compactReportLines, initialSceneCollectionLines, sceneCollectionFields, readCompactReport } from '../compact-report.js';
for (const kind of ['sfw', 'nsfw']) {
    for (const mode of ['off', 'none', 'partial', 'all']) test(`${kind} ${mode}: collection guidance and schema preserve control reports`, () => {
        const fields = Object.fromEntries(Object.keys(sceneCollectionFields()).map(key => [key, mode === 'all' || (mode === 'partial' && key === 'position')]));
        const settings = { sceneCollection: { enabled: mode !== 'off', fields }, nextBeatHints: true, repeatGuard: true, slowBurnEnabled: true };
        const expected = mode === 'partial' || mode === 'all';
        assert.equal(initialSceneCollectionLines(settings, kind).length > 0, expected);
        const options = { [kind]: settings, monitor: true };
        const lines = compactReportLines(kind, options), text = lines.join('\n');
        const report = readCompactReport(text);
        assert.ok(report.scene.scene_type); assert.ok('intensity' in report.scene);
        assert.ok(report.scene.next); assert.ok(report.scene.acts); assert.ok('heat' in report);
        assert.equal('location' in report.scene, mode === 'all');
        assert.equal('characters' in report.scene, expected);
        if (mode === 'partial') assert.deepEqual(report.scene.characters.name, { position: '' });
        assert.match(text, /need not be the final part/);
        assert.match(text, /extension hides the report/);
        assert.doesNotMatch(text, /End your response with|Record facts at the END|Establish it in your response/);
        const wrapped = `Story<CustomStatus>visible</CustomStatus>${lines[1]}<other-report>data</other-report>`;
        assert.deepEqual(readCompactReport(wrapped), report);
        const repair = compactReportLines(kind, options, { repair: true }).join('\n');
        assert.match(repair, /return ONLY one JSON/);
        assert.doesNotMatch(repair, /Place this report|extension hides/);
    });
}
test('SFW with every visible collection checkbox off does not request initialization', () => {
    const fields = Object.fromEntries(Object.keys(sceneCollectionFields()).filter(key => key !== 'contact').map(key => [key, false]));
    assert.deepEqual(initialSceneCollectionLines({ sceneCollection: { enabled: true, fields } }, 'sfw'), []);
});
