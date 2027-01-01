const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const yaml = require('yaml');

const workflow = yaml.parse(fs.readFileSync(path.join(__dirname, '../create-release.yml'), 'utf8'));

function context(event = 'workflow_dispatch', ref = 'refs/heads/main', inputs = {}, message = '') {
    return {
        github: {
            event_name: event,
            ref,
            ref_name: ref.replace('refs/heads/', ''),
            event: { head_commit: { message } }
        },
        inputs,
        secrets: {},
        env: {},
        steps: {},
        needs: { validate_release: { outputs: {} } }
    };
}

function evaluate(value, data) {
    return String(value).replace(/\$\{\{(.*?)\}\}/g, (_match, expression) => {
        const result = vm.runInNewContext(expression, {
            ...data,
            always: () => true,
            contains: (text, part) => text?.includes(part) ?? false
        });
        return result == null ? '' : String(result);
    });
}

function condition(value, data) {
    const expression = String(value);
    return evaluate(expression.includes('${{') ? expression : '${{ ' + expression + ' }}', data) === 'true';
}

function runStep(step, data) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'release-guards-'));
    const outputPath = path.join(directory, 'output');
    fs.writeFileSync(outputPath, '');
    try {
        const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step.run], {
            cwd: directory,
            env: {
                PATH: process.env.PATH,
                GITHUB_OUTPUT: outputPath,
                ...Object.fromEntries(
                    Object.entries(step.env ?? {}).map(([key, value]) => [key, evaluate(value, data)])
                )
            },
            encoding: 'utf8',
            timeout: 5000
        });
        assert.ifError(result.error);
        assert.ok(!fs.existsSync(path.join(directory, 'unexpected')), 'inputs must stay shell data');
        return {
            status: result.status,
            outputs: Object.fromEntries(
                fs
                    .readFileSync(outputPath, 'utf8')
                    .trim()
                    .split('\n')
                    .filter(Boolean)
                    .map((line) => line.split('='))
            ),
            diagnostics: result.stdout + result.stderr
        };
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

function resolveMode(data) {
    const result = runStep(
        workflow.jobs.validate_release.steps.find((step) => step.id === 'releaseMode'),
        data
    );
    data.steps.releaseMode = { outputs: result.outputs };
    data.needs.validate_release.outputs = Object.fromEntries(
        Object.entries(workflow.jobs.validate_release.outputs).map(([key, value]) => [key, evaluate(value, data)])
    );
    return result;
}

function bumpInputs(data) {
    data.env = Object.fromEntries(Object.entries(workflow.env).map(([key, value]) => [key, evaluate(value, data)]));
    Object.assign(
        data.env,
        Object.fromEntries(
            Object.entries(workflow.jobs.create_release.env ?? {}).map(([key, value]) => [key, evaluate(value, data)])
        )
    );
    const step = workflow.jobs.create_release.steps.find((step) => step.id === 'bumpVersion');
    return Object.fromEntries(Object.entries(step.with).map(([key, value]) => [key, evaluate(value, data)]));
}

function tagAllowed(data, npmTag) {
    data.steps.releaseTags = { outputs: { npm: npmTag } };
    const step = workflow.jobs.create_release.steps.find((step) => step.id === 'validateReleaseTag');
    if (step.if && !condition(step.if, data)) {
        return true;
    }
    return runStep(step, data).status === 0;
}

test('manual main releases offer only stable/prerelease and require confirmation', () => {
    const inputs = workflow.on.workflow_dispatch.inputs;
    assert.equal(inputs.channel.type, 'choice');
    assert.deepEqual(inputs.channel.options, ['prerelease', 'stable']);
    assert.equal(inputs.channel.default, 'prerelease');
    assert.equal(inputs.channel.required, true);
    assert.equal(inputs.confirmation.type, 'string');
    assert.equal(
        inputs.confirmation.required,
        false,
        'main validation enforces confirmation without requiring it for legacy hotfix dispatches'
    );
    assert.ok(!inputs.confirmation.default);
});

for (const inputs of [{}, { channel: 'prerelease' }, { channel: 'stable' }]) {
    test('main dispatch rejects missing confirmation: ' + JSON.stringify(inputs), () => {
        assert.notEqual(resolveMode(context('workflow_dispatch', 'refs/heads/main', inputs)).status, 0);
    });
}

test('stable confirmation must match exactly and cannot execute shell text', () => {
    for (const confirmation of [
        'publish prerelease',
        'publish Latest',
        ' publish latest',
        'publish latest ',
        '$(touch unexpected)'
    ]) {
        assert.notEqual(
            resolveMode(context('workflow_dispatch', 'refs/heads/main', { channel: 'stable', confirmation })).status,
            0
        );
    }
});

for (const route of [
    {
        name: 'stable dispatch',
        event: 'workflow_dispatch',
        inputs: { channel: 'stable', confirmation: 'publish latest' },
        prerelease: false,
        tag: 'latest'
    },
    {
        name: 'prerelease dispatch',
        event: 'workflow_dispatch',
        inputs: { channel: 'prerelease', confirmation: 'publish prerelease' },
        prerelease: true,
        tag: 'prerelease'
    },
    { name: 'main push', event: 'push', inputs: {}, prerelease: true, tag: 'prerelease' }
]) {
    test(route.name + ' selects the intended bump and publication tag', () => {
        const data = context(route.event, 'refs/heads/main', route.inputs);
        const result = resolveMode(data);
        assert.equal(result.status, 0, result.diagnostics);
        const inputs = bumpInputs(data);
        assert.equal(inputs.isManual, 'false');
        assert.equal(inputs.isHotfix, 'false');
        assert.equal(inputs.isPrerelease, String(route.prerelease));
        for (const tag of ['latest', 'prerelease', 'hotfix', 'ng21', '', 'unexpected']) {
            assert.equal(tagAllowed(data, tag), tag === route.tag, tag);
        }
    });
}

test('default channel cannot publish latest', () => {
    const data = context('workflow_dispatch', 'refs/heads/main', { confirmation: 'publish prerelease' });
    assert.equal(resolveMode(data).status, 0);
    assert.equal(bumpInputs(data).isPrerelease, 'true');
    assert.equal(tagAllowed(data, 'latest'), false);
    assert.notEqual(
        resolveMode(context('workflow_dispatch', 'refs/heads/main', { confirmation: 'publish latest' })).status,
        0
    );
});

test('unsupported main channels, events, and refs fail before release jobs', () => {
    for (const [event, ref, inputs] of [
        ['workflow_dispatch', 'refs/heads/main', { channel: 'archive', confirmation: 'publish archive' }],
        ['workflow_dispatch', 'refs/heads/main', { channel: 'hotfix', confirmation: 'publish hotfix' }],
        ['workflow_dispatch', 'refs/heads/feature', { channel: 'stable', confirmation: 'publish latest' }],
        ['workflow_dispatch', 'refs/tags/v0.66.0', { channel: 'stable', confirmation: 'publish latest' }],
        ['pull_request', 'refs/heads/main', {}]
    ]) {
        const data = context(event, ref, inputs);
        assert.notEqual(resolveMode(data).status, 0);
        data.needs.create_release = { result: 'skipped' };
        assert.equal(condition(workflow.jobs.stop_agents.if, data), false);
    }
});

test('a main commit mentioning chore(release) still bumps a prerelease', () => {
    const data = context('push', 'refs/heads/main', {}, 'chore(ci): document chore(release)');
    assert.equal(resolveMode(data).status, 0);
    assert.equal(bumpInputs(data).isManual, 'false');
    assert.equal(bumpInputs(data).isPrerelease, 'true');
});

test('existing per-ref non-cancelling concurrency is preserved', () => {
    const push = evaluate(workflow.concurrency.group, context('push'));
    const dispatch = evaluate(workflow.concurrency.group, context());
    assert.equal(push, 'create-release-refs/heads/main');
    assert.equal(push, dispatch);
    assert.equal(workflow.concurrency['cancel-in-progress'], false);
});

test('release workflow jobs have bounded timeouts', () => {
    for (const [name, job] of Object.entries(workflow.jobs)) {
        const timeout = Number(evaluate(job['timeout-minutes'], context()));
        assert.ok(Number.isInteger(timeout) && timeout > 0 && timeout <= 60, name);
    }
});

for (const publisher of ['skipped', 'success', 'failure', 'cancelled']) {
    test('cleanup scheduling after publisher ' + publisher, () => {
        const data = context();
        data.needs.create_release = { result: publisher };
        const cleanup = workflow.jobs.stop_agents;
        assert.equal(cleanup.needs, 'create_release');
        const hasStatusCheck = /\b(?:always|success|failure|cancelled)\s*\(/.test(cleanup.if);
        const shouldRun = (hasStatusCheck || publisher === 'success') && condition(cleanup.if, data);
        assert.equal(shouldRun, publisher !== 'skipped');
    });
}

test('unprivileged validation gates publisher and Nx agents', () => {
    const validation = workflow.jobs.validate_release;
    assert.deepEqual(validation.permissions, {});
    assert.equal(validation.environment, undefined);
    assert.ok(validation.steps.every((step) => !step.uses));
    for (const name of ['create_release', 'nx_agents']) {
        assert.equal(workflow.jobs[name].needs, 'validate_release');
        assert.equal(workflow.jobs[name].if, undefined);
    }
    const steps = workflow.jobs.create_release.steps;
    const guard = steps.findIndex((step) => step.id === 'validateReleaseTag');
    assert.ok(guard > steps.findIndex((step) => step.id === 'releaseTags'));
    assert.ok(guard < steps.findIndex((step) => step.name === 'Update version using NX Release'));
});

test('publication tag validation is scoped to main', () => {
    const step = workflow.jobs.create_release.steps.find((step) => step.id === 'validateReleaseTag');
    assert.ok(step.if);
    assert.equal(condition(step.if, context()), true);
    assert.equal(condition(step.if, context('push', 'refs/heads/tmp_hotfix_branch')), false);
});

for (const scenario of [
    { event: 'push', message: 'chore(release): publish 0.66.1', manual: true },
    { event: 'push', message: 'fix(core): apply a patch', manual: false },
    { event: 'workflow_dispatch', message: '', manual: false }
]) {
    test('existing hotfix mode is preserved: ' + scenario.event + ' ' + scenario.message, () => {
        const data = context(scenario.event, 'refs/heads/tmp_hotfix_branch', {}, scenario.message);
        assert.equal(resolveMode(data).status, 0);
        assert.deepEqual(bumpInputs(data), {
            isManual: String(scenario.manual),
            isPrerelease: 'false',
            isHotfix: 'true'
        });
    });
}

test('existing hotfix jobs retain upstream timeout defaults', () => {
    const data = context('push', 'refs/heads/tmp_hotfix_branch');
    for (const [name, expected] of Object.entries({
        nx_agents: 60,
        create_release: 360,
        pages_build: 360,
        pages_deploy: 360,
        stop_agents: 360
    })) {
        assert.equal(Number(evaluate(workflow.jobs[name]['timeout-minutes'], data)), expected, name);
    }
});

test('existing hotfix cleanup remains unconditional after its prerequisite', () => {
    for (const publisher of ['skipped', 'success', 'failure', 'cancelled']) {
        const data = context('push', 'refs/heads/tmp_hotfix_branch');
        data.needs.create_release = { result: publisher };
        assert.equal(condition(workflow.jobs.stop_agents.if, data), true, publisher);
    }
});
