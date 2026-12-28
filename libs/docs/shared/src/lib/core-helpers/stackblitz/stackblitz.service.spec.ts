import { TestBed } from '@angular/core/testing';
import { ThemingService } from '@fundamental-ngx/core/theming';
import sdk from '@stackblitz/sdk';
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { of } from 'rxjs';
import * as ts from 'typescript';
import { getAsset } from '../../getAsset';
import { DocsService } from '../../services/docs.service';
import { CURRENT_LIB } from '../../utilities';
import { ExampleFile } from '../code-example/example-file';
import { StackblitzProject } from './interfaces/stackblitz-project';
import { StackblitzService } from './stackblitz.service';

jest.mock('@stackblitz/sdk', () => ({ __esModule: true, default: { openProject: jest.fn() } }));
jest.mock('../../getAsset', () => ({ getAsset: jest.fn() }));

type ResolvedExample = ExampleFile<string, string, string>;

const rootPackage = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
const version = JSON.parse(readFileSync(join(process.cwd(), 'libs/core/package.json'), 'utf8')).version;
const templateDirectory = join(__dirname, 'code-example-stack');

function component(code: string): ResolvedExample {
    return {
        code,
        language: 'typescript',
        fileName: 'example',
        component: 'Example',
        main: true
    };
}

function docsExamples(fileName: string, propertyName: string): ResolvedExample[] {
    const filePath = join(process.cwd(), fileName);
    const source = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true);
    const constants = new Map<string, ts.Expression>();
    for (const statement of source.statements.filter(ts.isVariableStatement)) {
        for (const declaration of statement.declarationList.declarations) {
            if (ts.isIdentifier(declaration.name) && declaration.initializer) {
                constants.set(declaration.name.text, declaration.initializer);
            }
        }
    }
    const docsClass = source.statements.find(ts.isClassDeclaration);
    const property = docsClass?.members.find(
        (member): member is ts.PropertyDeclaration =>
            ts.isPropertyDeclaration(member) && member.name.getText(source) === propertyName
    );
    const initializer = property?.initializer;
    const entries = initializer && ts.isCallExpression(initializer) ? initializer.arguments[0] : initializer;
    if (!entries || !ts.isArrayLiteralExpression(entries)) {
        throw new Error('Docs example property is not an array: ' + fileName + '#' + propertyName);
    }
    const resolve = (expression: ts.Expression): string => {
        if (ts.isStringLiteral(expression)) {
            return expression.text;
        }
        if (ts.isIdentifier(expression)) {
            const value = constants.get(expression.text);
            if (value) {
                return resolve(value);
            }
        }
        if (
            ts.isCallExpression(expression) &&
            expression.expression.getText(source) === 'getAssetFromModuleAssets' &&
            expression.arguments[0]
        ) {
            return readFileSync(join(dirname(filePath), 'examples', resolve(expression.arguments[0])), 'utf8');
        }
        throw new Error('Unsupported docs example value: ' + expression.getText(source));
    };
    return entries.elements.map((entry) => {
        if (!ts.isObjectLiteralExpression(entry)) {
            throw new Error('Docs example entry is not an object');
        }
        return Object.fromEntries(
            entry.properties.map((value) => {
                if (!ts.isPropertyAssignment(value)) {
                    throw new Error('Docs example field is not a property assignment');
                }
                return [value.name.getText(source), resolve(value.initializer)];
            })
        ) as unknown as ResolvedExample;
    });
}

function sample(importText: string): string {
    return (
        "import { Component } from '@angular/core';\n" +
        importText +
        "\n@Component({ selector: 'test-example', template: '' })\nexport class Example {}"
    );
}

const mainExamples = docsExamples('libs/docs/ui5-webcomponents/button/button-docs.ts', 'examples');
const fioriExamples = docsExamples('libs/docs/ui5-webcomponents-fiori/shellbar/shellbar-docs.ts', 'basicExample');
const aiExamples = docsExamples('libs/docs/ui5-webcomponents-ai/button/button-docs.ts', 'basicButtonSamples');
const coreExamples = [component(sample("import { ButtonComponent } from '@fundamental-ngx/core/button';"))];
const cases = [
    { name: 'main-docs', files: mainExamples, providers: ['provideUi5Webcomponents'] },
    {
        name: 'main-root',
        files: [component(sample("import { Button } from '@fundamental-ngx/ui5-webcomponents';"))],
        providers: ['provideUi5Webcomponents']
    },
    {
        name: 'fiori-only',
        files: [component(sample("import { ShellBar } from '@fundamental-ngx/ui5-webcomponents-fiori/shell-bar';"))],
        providers: ['provideUi5WebcomponentsFiori']
    },
    {
        name: 'ai-only',
        files: [component(sample("import { Button } from '@fundamental-ngx/ui5-webcomponents-ai/button';"))],
        providers: ['provideUi5WebcomponentsAi']
    },
    {
        name: 'fiori-docs',
        files: fioriExamples,
        providers: ['provideUi5Webcomponents', 'provideUi5WebcomponentsFiori']
    },
    {
        name: 'ai-docs',
        files: aiExamples,
        providers: ['provideUi5Webcomponents', 'provideUi5WebcomponentsAi']
    },
    {
        name: 'mixed',
        files: [
            component(
                sample(
                    "import { Button } from '@fundamental-ngx/ui5-webcomponents/button';\nimport { ShellBar } from '@fundamental-ngx/ui5-webcomponents-fiori';\nimport { Button as AiButton } from '@fundamental-ngx/ui5-webcomponents-ai';"
                )
            )
        ],
        providers: ['provideUi5Webcomponents', 'provideUi5WebcomponentsFiori', 'provideUi5WebcomponentsAi']
    },
    {
        name: 'helper-imports-and-deduplication',
        files: [
            ...coreExamples,
            {
                code: "import { ShellBar } from '@fundamental-ngx/ui5-webcomponents-fiori/shell-bar';\nexport { ShellBar };",
                language: 'typescript',
                fileName: 'helper',
                pure: true
            },
            {
                code: "import { ShellBar } from '@fundamental-ngx/ui5-webcomponents-fiori/shell-bar';\nexport { ShellBar };",
                language: 'typescript',
                fileName: 'second-helper',
                pure: true
            }
        ],
        providers: ['provideUi5WebcomponentsFiori']
    },
    {
        name: 'direct-upstream-component',
        files: [component(sample("import '@ui5/webcomponents/dist/Card.js';"))],
        providers: ['provideUi5Webcomponents']
    },
    {
        name: 'url-before-dynamic-import',
        files: [
            component(
                sample(
                    "const origin = 'https://example.com'; const card = import('@ui5/webcomponents-fiori/dist/ShellBar.js');"
                )
            )
        ],
        providers: ['provideUi5WebcomponentsFiori']
    },
    {
        name: 'html-typescript-companion',
        files: [
            {
                language: 'html',
                fileName: 'example',
                component: 'Example',
                selector: 'test-example',
                code: '<ui5-card></ui5-card>',
                typescriptFileCode: sample("import { Card } from '@fundamental-ngx/ui5-webcomponents/card';")
            }
        ],
        providers: ['provideUi5Webcomponents']
    },
    { name: 'core-only', files: coreExamples, providers: [] },
    {
        name: 'icons-only',
        files: [component(sample("import '@ui5/webcomponents-icons/dist/activity-items.js';"))],
        providers: []
    },
    {
        name: 'base-only',
        files: [component(sample("import { UI5Wrapper } from '@fundamental-ngx/ui5-webcomponents-base';"))],
        providers: []
    },
    {
        name: 'commented-imports',
        files: [
            component(
                sample(
                    "// import { Button } from '@fundamental-ngx/ui5-webcomponents';\n/* import '@ui5/webcomponents-fiori/dist/ShellBar.js'; */"
                )
            )
        ],
        providers: []
    },
    {
        name: 'quoted-import-text',
        files: [
            component(
                sample(
                    'const snippet = ' +
                        JSON.stringify("import { Button } from '@fundamental-ngx/ui5-webcomponents';") +
                        ';'
                )
            )
        ],
        providers: []
    },
    {
        name: 'template-import-text',
        files: [
            component(sample('const snippet = \x60import { Button } from "@fundamental-ngx/ui5-webcomponents";\x60;'))
        ],
        providers: []
    }
];
const packageProviders: Record<string, string> = {
    provideUi5ThemingBridge: '@fundamental-ngx/ui5-webcomponents-base/theming-bridge',
    provideUi5Webcomponents: '@fundamental-ngx/ui5-webcomponents/theming-bridge',
    provideUi5WebcomponentsFiori: '@fundamental-ngx/ui5-webcomponents-fiori/theming-bridge',
    provideUi5WebcomponentsAi: '@fundamental-ngx/ui5-webcomponents-ai/theming-bridge'
};

function readBootstrap(project: StackblitzProject): {
    source: ts.SourceFile;
    bootstrap: ts.CallExpression;
    calls: ts.CallExpression[];
    imports: { name: string; imported: string; path: string }[];
} {
    const source = ts.createSourceFile('main.ts', project.files['src/main.ts'], ts.ScriptTarget.Latest, true);
    const bootstrap = source.statements
        .filter(ts.isExpressionStatement)
        .map((statement) => statement.expression)
        .find(
            (expression): expression is ts.CallExpression =>
                ts.isCallExpression(expression) &&
                ts.isIdentifier(expression.expression) &&
                expression.expression.text === 'bootstrapApplication'
        );
    const config = bootstrap?.arguments[1];
    if (!bootstrap || !config || !ts.isObjectLiteralExpression(config)) {
        throw new Error('Generated application has no bootstrap configuration');
    }
    const providers = config.properties.find(
        (property): property is ts.PropertyAssignment =>
            ts.isPropertyAssignment(property) && property.name.getText(source) === 'providers'
    );
    if (!providers || !ts.isArrayLiteralExpression(providers.initializer)) {
        throw new Error('Generated application has no provider array');
    }
    const imports = source.statements.filter(ts.isImportDeclaration).flatMap((declaration) => {
        const bindings = declaration.importClause?.namedBindings;
        if (!bindings || !ts.isNamedImports(bindings) || !ts.isStringLiteral(declaration.moduleSpecifier)) {
            return [];
        }
        const modulePath = declaration.moduleSpecifier.text;
        return bindings.elements.map((binding) => ({
            name: binding.name.text,
            imported: binding.propertyName?.text || binding.name.text,
            path: modulePath
        }));
    });
    return { source, bootstrap, calls: providers.initializer.elements.filter(ts.isCallExpression), imports };
}

describe('StackblitzService exported consumer setup', () => {
    let service: StackblitzService;
    let emitted: StackblitzProject | undefined;

    beforeEach(() => {
        emitted = undefined;
        jest.mocked(sdk.openProject)
            .mockReset()
            .mockImplementation((project) => {
                emitted = JSON.parse(JSON.stringify(project)) as StackblitzProject;
            });
        jest.mocked(getAsset).mockImplementation((path) => {
            const assetName = path.slice(path.lastIndexOf('/') + 1);
            return of(readFileSync(join(templateDirectory, assetName), 'utf8'));
        });
        TestBed.configureTestingModule({
            providers: [
                StackblitzService,
                { provide: CURRENT_LIB, useValue: 'core' },
                { provide: DocsService, useValue: { getPackageJson: () => rootPackage, getVersion: () => version } },
                { provide: ThemingService, useValue: { getCurrentTheme: () => ({ id: 'sap_horizon_dark' }) } }
            ]
        });
        service = TestBed.inject(StackblitzService);
    });

    function exportProject(files: ResolvedExample[]): StackblitzProject {
        service.openCode(files);
        if (!emitted) {
            throw new Error('openCode did not emit a consumer project');
        }
        return emitted;
    }

    it.each(cases)('registers the required providers exactly once for $name', ({ files, providers }) => {
        const project = exportProject(files);
        const { source, calls, imports } = readBootstrap(project);
        const expected = providers.length ? ['provideUi5ThemingBridge', ...providers] : [];
        const ui5Calls = calls
            .map((call) => call.expression.getText(source))
            .filter((name) => name.startsWith('provideUi5'));
        expect(ui5Calls.sort()).toEqual([...expected].sort());
        for (const provider of expected) {
            expect(imports.filter((binding) => binding.name === provider)).toEqual([
                { name: provider, imported: provider, path: packageProviders[provider] }
            ]);
        }
        if (!expected.length) {
            expect(imports.filter((binding) => binding.path.startsWith('@fundamental-ngx/ui5-webcomponents'))).toEqual(
                []
            );
        }
        expect(calls.filter((call) => call.expression.getText(source) === 'themingInitializer')).toHaveLength(1);
        const themingCalls = calls.filter((call) => call.expression.getText(source) === 'provideTheming');
        expect(themingCalls).toHaveLength(1);
        const config = themingCalls[0].arguments[0];
        if (!config || !ts.isObjectLiteralExpression(config)) {
            throw new Error('Core theming has no configuration');
        }
        const theme = config.properties.find(
            (property): property is ts.PropertyAssignment =>
                ts.isPropertyAssignment(property) && property.name.getText(source) === 'defaultTheme'
        );
        expect(theme && ts.isStringLiteral(theme.initializer) ? theme.initializer.text : undefined).toBe(
            'sap_horizon_dark'
        );
        const html = new DOMParser().parseFromString(project.files['src/index.html'], 'text/html');
        const themeLinks = Array.from(html.querySelectorAll('link[rel="stylesheet"]'))
            .map((link) => link.getAttribute('href') || '')
            .filter((href) => href.includes('/theming-base/') || href.includes('/fundamental-styles-theming/'));
        expect(themeLinks).toEqual([]);
    });

    it.each([
        { name: 'main', files: mainExamples },
        { name: 'Fiori', files: fioriExamples },
        { name: 'AI', files: aiExamples }
    ])('bootstraps the actual exported component from the $name docs metadata', ({ files }) => {
        const project = exportProject(files);
        const { source, bootstrap, imports } = readBootstrap(project);
        const componentName = bootstrap.arguments[0]?.getText(source);
        const binding = imports.find((value) => value.name === componentName);
        if (!binding) {
            throw new Error('Bootstrap component has no import');
        }
        const fileName = posix.join('src', binding.path + '.ts');
        const componentSource = ts.createSourceFile(fileName, project.files[fileName], ts.ScriptTarget.Latest, true);
        const exportedClasses = componentSource.statements
            .filter(ts.isClassDeclaration)
            .filter((declaration) =>
                ts.getModifiers(declaration)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
            )
            .map((declaration) => declaration.name?.text);
        expect(exportedClasses).toContain(binding.imported);
    });

    it('preserves existing wrapper and upstream UI5 dependency versions', () => {
        const project = exportProject(mainExamples);
        const dependencies = JSON.parse(project.files['package.json']).dependencies;
        for (const suffix of ['-base', '', '-fiori', '-ai']) {
            expect(dependencies['@fundamental-ngx/ui5-webcomponents' + suffix]).toBe(version);
        }
        for (const name of [
            '@ui5/webcomponents',
            '@ui5/webcomponents-ai',
            '@ui5/webcomponents-base',
            '@ui5/webcomponents-fiori',
            '@ui5/webcomponents-icons',
            '@ui5/webcomponents-icons-business-suite',
            '@ui5/webcomponents-icons-tnt',
            '@ui5/webcomponents-theming'
        ]) {
            expect(dependencies[name]).toBe(
                rootPackage.dependencies?.[name] ||
                    rootPackage.devDependencies?.[name] ||
                    rootPackage.peerDependencies?.[name]
            );
            expect(dependencies[name]).toBeTruthy();
        }
    });
});
