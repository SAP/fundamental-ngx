const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('yaml');

const workflowPath = path.join(__dirname, '../create-release.yml');
const mcpProjectPath = path.join(__dirname, '../../../libs/mcp-server/project.json');
const nxConfigPath = path.join(__dirname, '../../../nx.json');
const workflow = yaml.parse(fs.readFileSync(workflowPath, 'utf8'));
const mcpProject = JSON.parse(fs.readFileSync(mcpProjectPath, 'utf8'));
const nxConfig = JSON.parse(fs.readFileSync(nxConfigPath, 'utf8'));
const createRelease = workflow.jobs.create_release;
const steps = createRelease.steps;

function findStep(predicate, description) {
    const step = steps.find(predicate);
    assert.ok(step, `create_release must define ${description}`);
    return step;
}

const wrapperGenerationStep = findStep(
    (step) => step.run?.includes('--target=generate') && step.run.includes('ui5-webcomponents-base'),
    'UI5 wrapper generation'
);
const lintAndBuildStep = findStep(
    (step) => step.uses === './.github/actions/parallel-commands',
    'the existing parallel lint and build step'
);
const localMcpBuildStep = findStep(
    (step) => step.run?.includes('npx nx run mcp-server:build --skip-nx-cache'),
    'a dedicated local MCP build step'
);
const verificationStep = findStep(
    (step) => step.name === 'Verify components.json in dist',
    'components.json verification'
);
const genericPrepareStep = findStep(
    (step) => step.name === 'Pack libraries' && step.run?.includes('--target=prepare'),
    'the generic package preparation step'
);
const localMcpPrepareStep = findStep(
    (step) => step.run?.includes('npx nx run mcp-server:prepare --excludeTaskDependencies --skip-nx-cache'),
    'MCP preparation from the existing dist output'
);
const resetPlaceholdersStep = findStep(
    (step) => step.name === 'Reset dependency placeholders after pack',
    'post-pack placeholder reset'
);

assert.equal(workflow.env.NX_CLOUD_DISTRIBUTED_EXECUTION, true);
assert.ok(workflow.env.RELEASE_PACKAGES.split(',').includes('mcp-server'));
assert.equal(localMcpBuildStep.env?.NX_CLOUD_DISTRIBUTED_EXECUTION, false);
assert.equal(localMcpBuildStep['working-directory'], undefined);
assert.equal(verificationStep['working-directory'], undefined);
assert.equal(mcpProject.targets['extract-metadata'].options.cwd, '{workspaceRoot}');
assert.equal(mcpProject.targets.build.options.cwd, '{workspaceRoot}');
assert.match(mcpProject.targets.prepare.command, /--files=dist\/libs\/mcp-server/);
assert.ok(nxConfig.targetDefaults.prepare.dependsOn.includes('build'));
assert.equal(localMcpPrepareStep.env?.NX_CLOUD_DISTRIBUTED_EXECUTION, false);
assert.equal(localMcpPrepareStep.env?.FD_ENV_VERSION_PLACEHOLDER, '${{ steps.bumpVersion.outputs.newVersion }}');
assert.equal(localMcpPrepareStep.env?.FD_ENV_ANGULAR_VER_PLACEHOLDER, '^${{ steps.angularVersion.outputs.major }}.0.0');
assert.equal(localMcpPrepareStep['working-directory'], undefined);
assert.ok(mcpProject.targets.build.dependsOn.includes('build-tsc'));
assert.ok(mcpProject.targets['build-tsc'].dependsOn.includes('extract-metadata'));
assert.equal(steps.filter((step) => step.run?.includes('npx nx run mcp-server:extract-metadata')).length, 0);

const parallelCommands = lintAndBuildStep.with['parallel-commands'];
const lintCommand = parallelCommands.split('\n').find((command) => command.includes('--target=lint'));
const distributedBuildCommand = parallelCommands.split('\n').find((command) => command.includes('--target=build'));

assert.match(lintCommand, /--projects=\$\{\{ env\.RELEASE_PACKAGES \}\}/);
assert.match(distributedBuildCommand, /--projects=\$\{\{ env\.RELEASE_PACKAGES \}\}/);
assert.match(distributedBuildCommand, /--exclude=mcp-server/);
assert.doesNotMatch(distributedBuildCommand, /NX_CLOUD_DISTRIBUTED_EXECUTION=false/);

const genericPrepareCommand = genericPrepareStep.run;
assert.match(genericPrepareCommand, /--projects=\$\{\{ env\.RELEASE_PACKAGES \}\}/);
assert.match(genericPrepareCommand, /--exclude=mcp-server/);
assert.ok(steps.indexOf(wrapperGenerationStep) < steps.indexOf(lintAndBuildStep));
assert.ok(steps.indexOf(lintAndBuildStep) < steps.indexOf(localMcpBuildStep));
assert.ok(steps.indexOf(localMcpBuildStep) < steps.indexOf(verificationStep));
assert.ok(steps.indexOf(verificationStep) < steps.indexOf(genericPrepareStep));
assert.ok(steps.indexOf(genericPrepareStep) < steps.indexOf(localMcpPrepareStep));
assert.ok(steps.indexOf(localMcpPrepareStep) < steps.indexOf(resetPlaceholdersStep));
assert.match(verificationStep.run, /dist\/libs\/mcp-server\/src\/data\/components\.json/);
assert.equal((JSON.stringify(workflow).match(/npx nx run mcp-server:build --skip-nx-cache/g) ?? []).length, 1);

console.log('Create Release MCP artifact contract passed');

// Release credentials: GitHub App token instead of the fundamental-bot PAT.
const workflowText = fs.readFileSync(workflowPath, 'utf8');
const checkoutStep = findStep((step) => step.uses?.startsWith('actions/checkout@'), 'repository checkout');
const gitUserStep = findStep((step) => step.uses === './.github/actions/set-up-git', 'git user setup');
const appTokenStep = findStep(
    (step) => step.uses?.startsWith('actions/create-github-app-token@'),
    'GitHub App token creation'
);
const pushCredentialsStep = findStep((step) => step.name === 'Configure push credentials', 'push credentials setup');
const pushStepIndexes = steps
    .map((step, index) => (/git push/.test(step.run ?? '') ? index : -1))
    .filter((index) => index !== -1);

for (const secret of ['GHACTIONS', 'GH_NAME', 'GH_EMAIL']) {
    assert.ok(!workflowText.includes(`secrets.${secret}`), `create-release must not use secrets.${secret}`);
}
assert.equal(checkoutStep.with.token, undefined);
assert.equal(checkoutStep.with['persist-credentials'], false);
assert.equal(gitUserStep.with.name, 'sap-fundamental-release[bot]');
assert.equal(gitUserStep.with.email, '370717761+sap-fundamental-release[bot]@users.noreply.github.com');
assert.match(appTokenStep.uses, /^actions\/create-github-app-token@[0-9a-f]{40}( |$)/);
assert.equal(appTokenStep.if, undefined);
assert.equal(appTokenStep.with['client-id'], '${{ secrets.RELEASE_APP_CLIENT_ID }}');
assert.equal(appTokenStep.with['private-key'], '${{ secrets.RELEASE_APP_KEY }}');
assert.equal(appTokenStep.with.repositories, 'fundamental-ngx');
assert.equal(appTokenStep.with['app-id'], undefined);
assert.equal(pushCredentialsStep.env.APP_TOKEN, `\${{ steps.${appTokenStep.id}.outputs.token }}`);
assert.equal(pushCredentialsStep.if, undefined);
assert.ok(pushStepIndexes.length >= 3, 'release, hotfix sync and hotfix branch cleanup must push');
assert.ok(steps.indexOf(appTokenStep) < steps.indexOf(pushCredentialsStep));
assert.ok(pushStepIndexes.every((index) => index > steps.indexOf(pushCredentialsStep)));
assert.ok(steps.indexOf(appTokenStep) > steps.indexOf(localMcpPrepareStep), 'token must be created after the build');
assert.equal(createRelease.environment, 'release');
assert.equal(workflow.concurrency.group, 'create-release-${{ github.ref }}');
assert.equal(workflow.concurrency['cancel-in-progress'], false);

console.log('Create Release GitHub App credential contract passed');
