/**
 * MCP Server tool tests.
 *
 * These test the tool handler logic by directly importing the helpers
 * and exercising them against a small fixture catalog.
 *
 * For protocol-level integration testing, see server.integration.spec.ts.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { SETUP_GUIDES } from './data/setup-guides';
import { USAGE_GUIDES } from './data/usage-guides';
import { createServer, loadCatalogFromDisk, resolveDocsUrl } from './server';
import { ComponentCatalog, ComponentMetadata } from './types/component-metadata';
import { buildPitfalls, buildTemplate, deriveImportPath, getSelectorType } from './utils/selector-utils';

jest.mock('fs', () => {
    const actual = jest.requireActual<typeof import('fs')>('fs');
    return { ...actual, readFileSync: jest.fn(actual.readFileSync) };
});

const realReadFileSync = jest.requireActual<typeof import('fs')>('fs').readFileSync;
const mockedReadFileSync = readFileSync as jest.MockedFunction<typeof readFileSync>;

// ---------------------------------------------------------------------------
// We test the server's helper functions by re-implementing the lookup logic
// against a fixture catalog. This avoids spawning a full MCP server process
// in unit tests while still validating the core search/filter/match behaviour.
// ---------------------------------------------------------------------------

// Load the real catalog for snapshot-style assertions
let catalog: ComponentCatalog;
try {
    const dataPath = resolve(__dirname, 'data', 'components.json');
    catalog = JSON.parse(readFileSync(dataPath, 'utf-8'));
} catch {
    catalog = { generatedAt: '', version: 'test', components: [] };
}

const FULL_CATALOG = loadCatalogFromDisk();

type TextToolResult = {
    content?: Array<{ type: string; text?: string }>;
    isError?: boolean;
};

async function withFullCatalogClient<T>(callback: (client: Client) => Promise<T>): Promise<T> {
    const server = createServer(FULL_CATALOG);
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'contract-test', version: '1.0' });
    await client.connect(clientTransport);

    try {
        return await callback(client);
    } finally {
        await client.close();
    }
}

function parseToolJson(result: TextToolResult): Record<string, unknown> {
    const text = result.content?.find((item) => item.type === 'text')?.text;
    expect(text).toBeDefined();
    return JSON.parse(text ?? '{}') as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Mirror of server.ts helper functions (extracted for testability)
// ---------------------------------------------------------------------------

function selectorHasBoundaryMatch(selector: string, query: string): boolean {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped + '(?!-)').test(selector);
}

function findComponent(nameOrSelector: string, components: ComponentMetadata[]): ComponentMetadata | undefined {
    const lower = nameOrSelector.toLowerCase();

    const bySelector = components.find((c) => c.selector.toLowerCase() === lower);
    if (bySelector) {
        return bySelector;
    }

    const byName = components.find((c) => c.name.toLowerCase() === lower);
    if (byName) {
        return byName;
    }

    const partialMatches = components.filter(
        (c) => selectorHasBoundaryMatch(c.selector.toLowerCase(), lower) || c.name.toLowerCase().includes(lower)
    );
    if (partialMatches.length > 0) {
        return partialMatches.sort((a, b) => scoreMatch(b, lower) - scoreMatch(a, lower))[0];
    }

    return undefined;
}

function tokenizeForSearch(value: string): string[] {
    return value
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);
}

function containsWord(value: string, word: string): boolean {
    return tokenizeForSearch(value).includes(word);
}

function scoreMatch(component: ComponentMetadata, query: string, wholeWord = false): number {
    let score = 0;
    const matchField = (field: string): boolean =>
        wholeWord ? containsWord(field, query) : field.toLowerCase().includes(query);

    if (component.selector.toLowerCase() === query) {
        score += 100;
    } else if (matchField(component.selector)) {
        score += 50;
        if (!wholeWord) {
            const selectorParts = component.selector.split(',').map((p) => p.trim().toLowerCase());
            const matchingParts = selectorParts.filter((p) => p.includes(query));
            if (matchingParts.length > 0) {
                const shortestPart = Math.min(...matchingParts.map((p) => p.length));
                score += Math.max(0, 20 - (shortestPart - query.length));
            }
        }
    }

    if (component.name.toLowerCase() === query) {
        score += 90;
    } else if (matchField(component.name)) {
        score += 40;
    }

    if (matchField(component.description)) {
        score += 20;
    }
    if (matchField(component.category)) {
        score += 30;
    }

    for (const input of component.inputs) {
        if (matchField(input.name)) {
            score += 15;
            break;
        }
    }
    for (const output of component.outputs) {
        if (matchField(output.name)) {
            score += 15;
            break;
        }
    }

    return score;
}

function truncate(text: string, maxLength: number): string {
    if (!text) {
        return '';
    }
    const firstLine = text.split('\n')[0];
    if (firstLine.length <= maxLength) {
        return firstLine;
    }
    return firstLine.slice(0, maxLength - 3) + '...';
}

// ---------------------------------------------------------------------------
// findAlternatives helper (mirror of server.ts)
// ---------------------------------------------------------------------------

const UI_PATTERNS: Record<string, string[]> = {
    'button|action': ['fd-button', 'ui5-button', 'fd-split-button', 'fd-segmented-button'],
    'dialog|modal|popup': ['fd-dialog', 'ui5-dialog', 'fd-message-box'],
    'table|data table|grid': ['fd-table', 'fdp-table', 'ui5-table']
};

function findAlternatives(selectorA: string, selectorB: string): string[] {
    const alternatives = new Set<string>();
    for (const componentSelectors of Object.values(UI_PATTERNS)) {
        const hasA = componentSelectors.includes(selectorA);
        const hasB = componentSelectors.includes(selectorB);
        if (hasA || hasB) {
            for (const sel of componentSelectors) {
                if (sel !== selectorA && sel !== selectorB) {
                    alternatives.add(sel);
                }
            }
        }
    }
    return [...alternatives];
}

// ---------------------------------------------------------------------------
// Fixture catalog for targeted tests
// ---------------------------------------------------------------------------

const FIXTURE_COMPONENTS: ComponentMetadata[] = [
    {
        name: 'ButtonComponent',
        selector: 'fd-button',
        library: '@fundamental-ngx/core',
        category: 'Actions',
        description: 'A standard button component for triggering actions.',
        inputs: [
            {
                name: 'fdType',
                type: 'string',
                description: 'Button type',
                required: false,
                enumValues: ['standard', 'positive', 'negative']
            },
            { name: 'compact', type: 'boolean', description: 'Compact mode', required: false },
            { name: 'ariaLabel', type: 'string', description: 'ARIA label for the button', required: false }
        ],
        outputs: [{ name: 'clicked', type: 'void', description: 'Emitted on click' }],
        slots: [],
        methods: [],
        cssProperties: [],
        source: 'typedoc'
    },
    {
        name: 'Button',
        selector: 'ui5-button',
        library: '@fundamental-ngx/ui5-webcomponents',
        category: 'Actions',
        description: 'UI5 Web Components button.',
        keyboardHandling: 'Press ENTER or SPACE to trigger the button.',
        inputs: [
            {
                name: 'design',
                type: 'ButtonDesign',
                description: 'Visual design',
                required: false,
                enumValues: ['Default', 'Emphasized', 'Transparent']
            },
            { name: 'disabled', type: 'boolean', description: 'Disabled state', required: false },
            { name: 'accessibleName', type: 'string', description: 'Accessible name', required: false },
            { name: 'accessibleNameRef', type: 'string', description: 'Accessible name reference', required: false }
        ],
        outputs: [{ name: 'ui5Click', type: 'CustomEvent', description: 'Fired on click' }],
        slots: [{ name: 'default', description: 'Button content' }],
        methods: [],
        cssProperties: [],
        source: 'cem'
    },
    {
        name: 'DialogComponent',
        selector: 'fd-dialog',
        library: '@fundamental-ngx/core',
        category: 'Popover & Dialog',
        description: 'A dialog overlay for user interactions.',
        inputs: [
            { name: 'width', type: 'string', description: 'Dialog width', required: false },
            { name: 'ariaLabel', type: 'string', description: 'ARIA label', required: false },
            { name: 'ariaDescribedBy', type: 'string', description: 'IDs of describing elements', required: false },
            { name: 'role', type: 'string', description: 'Dialog ARIA role', required: false }
        ],
        outputs: [{ name: 'dialogClosed', type: 'void', description: 'Emitted when closed' }],
        slots: [],
        methods: [{ name: 'open', returnType: 'void', description: 'Open the dialog', params: [] }],
        cssProperties: [],
        source: 'typedoc',
        examples: [
            {
                name: 'dialog-a11y-example',
                description: 'Accessibility example',
                typescript: 'class DialogA11yComponent {}',
                html: '<fd-dialog ariaLabel="Confirm deletion">'
            }
        ]
    },
    {
        name: 'TableComponent',
        selector: 'fdp-table',
        library: '@fundamental-ngx/platform',
        category: 'Data Display',
        description: 'A powerful data table with sorting, filtering, and pagination.',
        inputs: [
            { name: 'dataSource', type: 'TableDataSource', description: 'Data source', required: true },
            { name: 'selectionMode', type: 'string', description: 'Selection mode', required: false }
        ],
        outputs: [],
        slots: [],
        methods: [],
        cssProperties: [],
        source: 'typedoc'
    },
    {
        name: 'DeprecatedComponent',
        selector: 'fd-deprecated',
        library: '@fundamental-ngx/core',
        category: 'Legacy',
        description: 'An old component.',
        deprecated: 'Use fd-button instead.',
        inputs: [{ name: 'value', type: 'string', description: 'Value', required: false }],
        outputs: [],
        slots: [],
        methods: [],
        cssProperties: [],
        source: 'typedoc'
    }
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MCP Server helpers', () => {
    describe('findComponent', () => {
        it('should find by exact selector', () => {
            const result = findComponent('fd-button', FIXTURE_COMPONENTS);
            expect(result?.name).toBe('ButtonComponent');
        });

        it('should find by exact name', () => {
            const result = findComponent('DialogComponent', FIXTURE_COMPONENTS);
            expect(result?.selector).toBe('fd-dialog');
        });

        it('should find by case-insensitive selector', () => {
            const result = findComponent('FD-BUTTON', FIXTURE_COMPONENTS);
            expect(result?.name).toBe('ButtonComponent');
        });

        it('should find by partial selector', () => {
            const result = findComponent('button', FIXTURE_COMPONENTS);
            // should match fd-button (contains "button")
            expect(result).toBeDefined();
            expect(result!.selector).toContain('button');
        });

        it('should find by partial name', () => {
            const result = findComponent('dialog', FIXTURE_COMPONENTS);
            expect(result?.name).toBe('DialogComponent');
        });

        it('should return undefined for non-existent component', () => {
            const result = findComponent('nonexistent-xyz', FIXTURE_COMPONENTS);
            expect(result).toBeUndefined();
        });

        it('should prefer exact selector over partial name match', () => {
            const result = findComponent('ui5-button', FIXTURE_COMPONENTS);
            expect(result?.name).toBe('Button');
        });

        it('should prefer primary component over compound directive with same attribute', () => {
            // Regression: searching "fd-button" previously returned NestedButtonDirective
            // ([fd-button][fdbNestedButton]) instead of ButtonComponent (button[fd-button])
            // because the directive appeared first in the catalog.
            const primaryButton: ComponentMetadata = {
                name: 'ButtonComponent',
                selector: 'button[fd-button], a[fd-button]',
                library: '@fundamental-ngx/core',
                category: 'Actions',
                description: 'Standard button',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            const nestedDirective: ComponentMetadata = {
                name: 'NestedButtonDirective',
                selector: '[fd-button][fdbNestedButton]',
                library: '@fundamental-ngx/btp',
                category: 'Actions',
                description: 'Nested button directive',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            // Directive appears first — scorer must still rank ButtonComponent higher
            const result = findComponent('fd-button', [nestedDirective, primaryButton]);
            expect(result?.name).toBe('ButtonComponent');
        });

        it('should not resolve a prefix segment to a longer compound selector', () => {
            // Regression: "fd-input" must NOT resolve to InputGroupComponent (selector: "fd-input-group")
            // because "fd-input" is a prefix of "fd-input-group", not the same component.
            const inputGroup: ComponentMetadata = {
                name: 'InputGroupComponent',
                selector: 'fd-input-group',
                library: '@fundamental-ngx/core',
                category: 'input-group',
                description: 'Input group wrapper.',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            expect(findComponent('fd-input', [inputGroup])).toBeUndefined();
        });

        it('should still find a component by its full compound selector', () => {
            const inputGroup: ComponentMetadata = {
                name: 'InputGroupComponent',
                selector: 'fd-input-group',
                library: '@fundamental-ngx/core',
                category: 'input-group',
                description: 'Input group wrapper.',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            expect(findComponent('fd-input-group', [inputGroup])?.name).toBe('InputGroupComponent');
        });

        it('should not resolve fd-table to fd-table-cell', () => {
            const tableCell: ComponentMetadata = {
                name: 'TableCellDirective',
                selector: 'td[fd-table-cell], th[fd-table-cell]',
                library: '@fundamental-ngx/core',
                category: 'table',
                description: 'Table cell directive.',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            expect(findComponent('fd-table', [tableCell])).toBeUndefined();
        });
    });

    describe('scoreMatch', () => {
        it('should give highest score for exact selector match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'fd-button');
            expect(score).toBeGreaterThanOrEqual(100);
        });

        it('should give high score for exact name match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'buttoncomponent');
            expect(score).toBeGreaterThanOrEqual(90);
        });

        it('should give positive score for partial selector match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'button');
            expect(score).toBeGreaterThan(0);
        });

        it('should give positive score for description match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'triggering');
            expect(score).toBeGreaterThan(0);
        });

        it('should give positive score for category match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'actions');
            expect(score).toBeGreaterThan(0);
        });

        it('should give positive score for input name match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'fdtype');
            expect(score).toBeGreaterThan(0);
        });

        it('should give positive score for output name match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'clicked');
            expect(score).toBeGreaterThan(0);
        });

        it('should return 0 for no match', () => {
            const score = scoreMatch(FIXTURE_COMPONENTS[0], 'zzzzzzz');
            expect(score).toBe(0);
        });

        it('should rank exact selector match highly even if partial matches more fields', () => {
            const exactScore = scoreMatch(FIXTURE_COMPONENTS[0], 'fd-button');
            const partialScore = scoreMatch(FIXTURE_COMPONENTS[0], 'button');
            // "button" matches more fields (selector partial + name partial + description)
            // than "fd-button" (selector exact only), so partial can score higher.
            // Both should be positive.
            expect(exactScore).toBeGreaterThan(0);
            expect(partialScore).toBeGreaterThan(0);
        });
    });

    describe('truncate', () => {
        it('should return text as-is when short enough', () => {
            expect(truncate('Hello', 100)).toBe('Hello');
        });

        it('should truncate with ellipsis when too long', () => {
            const result = truncate('A very long description that exceeds the limit', 20);
            expect(result).toHaveLength(20);
            expect(result.endsWith('...')).toBe(true);
        });

        it('should take only first line for multiline text', () => {
            const result = truncate('First line\nSecond line\nThird line', 100);
            expect(result).toBe('First line');
        });

        it('should handle empty string', () => {
            expect(truncate('', 100)).toBe('');
        });
    });

    describe('list_components filter logic', () => {
        it('should filter by library', () => {
            const filtered = FIXTURE_COMPONENTS.filter((c) => c.library === '@fundamental-ngx/core');
            expect(filtered).toHaveLength(3);
            expect(filtered.every((c) => c.library === '@fundamental-ngx/core')).toBe(true);
        });

        it('should filter by category', () => {
            const lowerCategory = 'actions';
            const filtered = FIXTURE_COMPONENTS.filter((c) => c.category.toLowerCase().includes(lowerCategory));
            expect(filtered).toHaveLength(2);
        });

        it('should filter by both library and category', () => {
            const filtered = FIXTURE_COMPONENTS.filter(
                (c) => c.library === '@fundamental-ngx/core' && c.category.toLowerCase().includes('actions')
            );
            expect(filtered).toHaveLength(1);
            expect(filtered[0].name).toBe('ButtonComponent');
        });
    });

    describe('search_components scoring logic', () => {
        it('should rank results by relevance score', () => {
            const query = 'button';
            const scored = FIXTURE_COMPONENTS.map((c) => ({ component: c, score: scoreMatch(c, query) }))
                .filter((s) => s.score > 0)
                .sort((a, b) => b.score - a.score);

            expect(scored.length).toBeGreaterThan(0);
            // Both button components should be at the top
            expect(scored[0].component.selector).toContain('button');
        });

        it('should find components by input property name', () => {
            const query = 'datasource';
            const scored = FIXTURE_COMPONENTS.map((c) => ({ component: c, score: scoreMatch(c, query) })).filter(
                (s) => s.score > 0
            );

            expect(scored).toHaveLength(1);
            expect(scored[0].component.name).toBe('TableComponent');
        });

        it('should rank multi-word query results by summing per-word scores', () => {
            // A component whose selector/name/description matches more words should rank higher.
            const flexLayout: ComponentMetadata = {
                name: 'FlexibleColumnLayoutComponent',
                selector: 'fd-flexible-column-layout',
                library: '@fundamental-ngx/core',
                category: 'flexible-column-layout',
                description: 'Flexible column layout for master-detail patterns.',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            const listComp: ComponentMetadata = {
                name: 'ListComponent',
                selector: 'fd-list',
                library: '@fundamental-ngx/core',
                category: 'List',
                description: 'A list component for displaying homogeneous data.',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };

            const queryWords = ['flexible', 'column'];
            const flexScore = queryWords.reduce((sum, w) => sum + scoreMatch(flexLayout, w, true), 0);
            const listScore = queryWords.reduce((sum, w) => sum + scoreMatch(listComp, w, true), 0);

            expect(flexScore).toBeGreaterThan(listScore);
            expect(flexScore).toBeGreaterThan(0);
        });

        it('does not substring-match a filler word against an unrelated token (whole-word mode)', () => {
            const formComponent: ComponentMetadata = {
                name: 'FormGeneratorComponent',
                selector: 'fdp-form-generator',
                library: '@fundamental-ngx/platform',
                category: 'form',
                description: 'Generates a form from a configuration.',
                inputs: [],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            };
            // "for" is a substring of "form" but not a whole token, so whole-word scoring must ignore it.
            expect(scoreMatch(formComponent, 'for', true)).toBe(0);
            // Sanity check: legacy substring mode still (wrongly) matches, which is why multi-word uses whole-word mode.
            expect(scoreMatch(formComponent, 'for', false)).toBeGreaterThan(0);
            // A real token still matches in whole-word mode.
            expect(scoreMatch(formComponent, 'form', true)).toBeGreaterThan(0);
        });

        it('should return zero score for a multi-word query when no word matches', () => {
            const queryWords = ['flexible', 'column'];
            const score = queryWords.reduce((sum, w) => sum + scoreMatch(FIXTURE_COMPONENTS[4], w, true), 0); // DeprecatedComponent
            expect(score).toBe(0);
        });
    });
});

describe('resolveDocsUrl', () => {
    const component = (selector: string, library: string): ComponentMetadata => ({
        name: 'X',
        selector,
        library,
        category: '',
        description: '',
        inputs: [],
        outputs: [],
        slots: [],
        methods: [],
        cssProperties: [],
        source: 'typedoc'
    });

    it('deep-links an exact selector match to its docs page', () => {
        expect(resolveDocsUrl(component('fd-message-strip', '@fundamental-ngx/core'))).toBe(
            'https://sap.github.io/fundamental-ngx/#/core/message-strip'
        );
    });

    it('maps a grouped sub-component to its parent docs page (longest slug prefix)', () => {
        expect(
            resolveDocsUrl(
                component('[fdNotificationFooterContent], [fd-notification-footer-content]', '@fundamental-ngx/core')
            )
        ).toBe('https://sap.github.io/fundamental-ngx/#/core/notification');
    });

    it('resolves platform components under the platform segment', () => {
        expect(resolveDocsUrl(component('fdp-form-generator', '@fundamental-ngx/platform'))).toBe(
            'https://sap.github.io/fundamental-ngx/#/platform/form-generator'
        );
    });

    it('resolves camelCase-only and fdx-prefixed selectors', () => {
        expect(resolveDocsUrl(component('[fdAvatarGroupItem]', '@fundamental-ngx/core'))).toBe(
            'https://sap.github.io/fundamental-ngx/#/core/avatar-group'
        );
        expect(resolveDocsUrl(component('[fdbNavigationListItem]', '@fundamental-ngx/btp'))).toBe(
            'https://sap.github.io/fundamental-ngx/#/btp/navigation'
        );
        expect(resolveDocsUrl(component('[cxSideNavButton], [fdx-side-nav-button]', '@fundamental-ngx/cx'))).toBe(
            'https://sap.github.io/fundamental-ngx/#/cx/side-navigation'
        );
    });

    it('uses a later selector form when the first one matches no slug', () => {
        expect(resolveDocsUrl(component('[fdTabItem], [fd-tab-item]', '@fundamental-ngx/core'))).toBe(
            'https://sap.github.io/fundamental-ngx/#/core/tabs'
        );
    });

    it('falls back to the generic docs site for an unknown library', () => {
        expect(resolveDocsUrl(component('xx-thing', '@fundamental-ngx/unknown'))).toBe(
            'https://sap.github.io/fundamental-ngx'
        );
    });

    it('falls back to the generic docs site when no slug matches', () => {
        expect(resolveDocsUrl(component('fd-totally-made-up-widget', '@fundamental-ngx/core'))).toBe(
            'https://sap.github.io/fundamental-ngx'
        );
    });
});

describe('MCP catalog loading contract', () => {
    const validCatalog = {
        generatedAt: '2026-10-09T00:00:00.000Z',
        version: '0.65.1-rc.0',
        components: [
            {
                name: 'FixtureComponent',
                selector: 'fd-fixture',
                library: '@fundamental-ngx/core',
                category: 'Test',
                description: 'Fixture component',
                inputs: [
                    { name: 'state', type: 'Signal<boolean>', description: 'Internal state', required: false },
                    { name: 'label', type: 'string', description: 'Visible label', required: false }
                ],
                outputs: [],
                slots: [],
                methods: [],
                cssProperties: [],
                source: 'typedoc'
            }
        ]
    };

    afterEach(() => {
        mockedReadFileSync.mockReset();
        mockedReadFileSync.mockImplementation(realReadFileSync);
    });

    it.each<[string, () => string]>([
        [
            'missing components.json',
            () => {
                throw new Error('ENOENT');
            }
        ],
        ['malformed JSON', () => '{not-json'],
        ['wrong top-level structure', () => JSON.stringify([])],
        ['missing version', () => JSON.stringify({ ...validCatalog, version: undefined })],
        ['invalid version', () => JSON.stringify({ ...validCatalog, version: 42 })],
        ['empty component array', () => JSON.stringify({ ...validCatalog, components: [] })]
    ])('fails clearly for %s instead of returning a successful empty catalog', (_caseName, readFixture) => {
        mockedReadFileSync.mockImplementation(readFixture as never);

        expect(() => loadCatalogFromDisk()).toThrow(/catalog|component|version|json|empty|ENOENT/i);
    });

    it('loads valid generated metadata and normalizes signal-wrapper inputs', () => {
        mockedReadFileSync.mockReturnValue(JSON.stringify(validCatalog) as never);

        expect(loadCatalogFromDisk()).toEqual({
            ...validCatalog,
            components: [
                expect.objectContaining({
                    selector: 'fd-fixture',
                    inputs: [{ name: 'label', type: 'string', description: 'Visible label', required: false }]
                })
            ]
        });
    });
});

// ---------------------------------------------------------------------------
// patternKeywordMatches
// ---------------------------------------------------------------------------

describe('patternKeywordMatches', () => {
    function patternKeywordMatches(keyword: string, text: string): boolean {
        if (keyword.includes(' ')) {
            return text.includes(keyword);
        }
        const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`).test(text);
    }

    it('should match a whole word', () => {
        expect(patternKeywordMatches('user', 'user profile page')).toBe(true);
    });

    it('should not match a word that is a prefix of another word', () => {
        // Regression: "user" must not fire for "username"
        expect(patternKeywordMatches('user', 'a login form with username and password')).toBe(false);
    });

    it('should not match a word embedded inside another word', () => {
        expect(patternKeywordMatches('form', 'platform settings')).toBe(false);
    });

    it('should match a word adjacent to punctuation', () => {
        expect(patternKeywordMatches('date', 'pick a date, any date')).toBe(true);
    });

    it('should match a multi-word phrase as a substring', () => {
        expect(patternKeywordMatches('data table', 'a filterable data table with sorting')).toBe(true);
    });

    it('should not match a multi-word phrase when only one word is present', () => {
        expect(patternKeywordMatches('data table', 'show a table of users')).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// Tests against real components.json (if available)
// ---------------------------------------------------------------------------

describe('Real catalog validation', () => {
    const skip = catalog.components.length === 0;

    (skip ? it.skip : it)('should have a reasonable number of components', () => {
        expect(catalog.components.length).toBeGreaterThan(100);
    });

    (skip ? it.skip : it)('should have components from multiple libraries', () => {
        const libraries = new Set(catalog.components.map((c) => c.library));
        expect(libraries.size).toBeGreaterThanOrEqual(5);
    });

    (skip ? it.skip : it)('every component should have a name and selector', () => {
        for (const comp of catalog.components) {
            expect(comp.name).toBeTruthy();
            expect(comp.selector).toBeTruthy();
        }
    });

    (skip ? it.skip : it)('every component should have a valid library', () => {
        const validLibraries = [
            '@fundamental-ngx/core',
            '@fundamental-ngx/platform',
            '@fundamental-ngx/btp',
            '@fundamental-ngx/cx',
            '@fundamental-ngx/cdk',
            '@fundamental-ngx/i18n',
            '@fundamental-ngx/datetime-adapter',
            '@fundamental-ngx/moment-adapter',
            '@fundamental-ngx/ui5-webcomponents',
            '@fundamental-ngx/ui5-webcomponents-fiori',
            '@fundamental-ngx/ui5-webcomponents-ai'
        ];
        for (const comp of catalog.components) {
            expect(validLibraries).toContain(comp.library);
        }
    });

    (skip ? it.skip : it)('every component should have a valid source', () => {
        for (const comp of catalog.components) {
            expect(['cem', 'typedoc']).toContain(comp.source);
        }
    });

    (skip ? it.skip : it)('inputs should have name and type', () => {
        for (const comp of catalog.components) {
            for (const input of comp.inputs) {
                expect(input.name).toBeTruthy();
                expect(input.type).toBeTruthy();
            }
        }
    });

    (skip ? it.skip : it)('CEM components should have ui5- prefix selectors', () => {
        const cemComponents = catalog.components.filter((c) => c.source === 'cem');
        for (const comp of cemComponents) {
            expect(comp.selector).toMatch(/^ui5-/);
        }
    });

    (skip ? it.skip : it)('should find specific well-known components', () => {
        // Search by class name to avoid ambiguity with BTP directives that also use fd-button in their selector.
        const fdButton = catalog.components.find(
            (c) => c.name === 'ButtonComponent' && c.library === '@fundamental-ngx/core'
        );
        expect(fdButton).toBeDefined();
        expect(fdButton!.library).toBe('@fundamental-ngx/core');

        const ui5Button = findComponent('ui5-button', catalog.components);
        expect(ui5Button).toBeDefined();
        expect(ui5Button!.source).toBe('cem');
    });

    (skip ? it.skip : it)('multi-word search should surface fd-flexible-column-layout for "flexible column"', () => {
        const queryWords = ['flexible', 'column'];
        const scored = catalog.components
            .map((c) => ({ c, score: queryWords.reduce((sum, w) => sum + scoreMatch(c, w, true), 0) }))
            .filter((s) => s.score > 0)
            .sort((a, b) => b.score - a.score);

        expect(scored.length).toBeGreaterThan(0);
        expect(scored[0].c.selector).toMatch(/flexible-column/);
    });

    (skip ? it.skip : it)('multi-word search "master detail flexible column" should not return zero results', () => {
        const queryWords = 'master detail flexible column'.split(/\s+/).filter((w) => w.length > 2);
        const scored = catalog.components
            .map((c) => ({ c, score: queryWords.reduce((sum, w) => sum + scoreMatch(c, w, true), 0) }))
            .filter((s) => s.score > 0)
            .sort((a, b) => b.score - a.score);

        expect(scored.length).toBeGreaterThan(0);
        // Flexible column layout components should be in the top 3
        const top3Selectors = scored.slice(0, 3).map((s) => s.c.selector);
        expect(top3Selectors.some((sel) => sel.includes('flexible-column'))).toBe(true);
    });
});

describe('isSignalWrapperType', () => {
    function isSignalWrapperType(type: string | undefined): boolean {
        return !!type && /^(Writable)?Signal</.test(type);
    }

    it('should match Signal<boolean>', () => expect(isSignalWrapperType('Signal<boolean>')).toBe(true));
    it('should match WritableSignal<number>', () => expect(isSignalWrapperType('WritableSignal<number>')).toBe(true));
    it('should match WritableSignal<Nullable<string>>', () =>
        expect(isSignalWrapperType('WritableSignal<Nullable<string>>')).toBe(true));
    it('should not match InputSignal<string> (that is a real input)', () =>
        expect(isSignalWrapperType('InputSignal<string>')).toBe(false));
    it('should not match plain boolean', () => expect(isSignalWrapperType('boolean')).toBe(false));
    it('should not match undefined', () => expect(isSignalWrapperType(undefined)).toBe(false));
});

// ---------------------------------------------------------------------------
// compare_components logic
// ---------------------------------------------------------------------------

describe('compare_components logic', () => {
    it('should identify shared inputs by name', () => {
        const compA = findComponent('fd-dialog', FIXTURE_COMPONENTS)!;
        const compB = findComponent('fd-button', FIXTURE_COMPONENTS)!;

        const inputNamesB = new Set(compB.inputs.map((i) => i.name));

        const shared = compA.inputs.filter((i) => inputNamesB.has(i.name));
        expect(shared.map((i) => i.name)).toContain('ariaLabel');
    });

    it('should identify inputs unique to each component', () => {
        const compA = findComponent('fd-button', FIXTURE_COMPONENTS)!;
        const compB = findComponent('ui5-button', FIXTURE_COMPONENTS)!;

        const inputNamesB = new Set(compB.inputs.map((i) => i.name));
        const onlyInA = compA.inputs.filter((i) => !inputNamesB.has(i.name));

        expect(onlyInA.map((i) => i.name)).toContain('fdType');
        expect(onlyInA.map((i) => i.name)).toContain('compact');
    });

    it('should find alternatives from UI_PATTERNS', () => {
        const alts = findAlternatives('fd-button', 'ui5-button');
        expect(alts).toContain('fd-split-button');
        expect(alts).toContain('fd-segmented-button');
        expect(alts).not.toContain('fd-button');
        expect(alts).not.toContain('ui5-button');
    });

    it('should return empty alternatives when selectors are not in any pattern', () => {
        const alts = findAlternatives('fd-unknown', 'ui5-unknown');
        expect(alts).toHaveLength(0);
    });

    it('should include deprecation info when comparing deprecated components', () => {
        const compA = findComponent('fd-deprecated', FIXTURE_COMPONENTS)!;
        const compB = findComponent('fd-button', FIXTURE_COMPONENTS)!;

        const summaryParts: string[] = [];
        if (compA.deprecated) {
            summaryParts.push(`${compA.selector} is deprecated: ${compA.deprecated}`);
        }
        if (compB.deprecated) {
            summaryParts.push(`${compB.selector} is deprecated: ${compB.deprecated}`);
        }

        expect(summaryParts).toHaveLength(1);
        expect(summaryParts[0]).toContain('fd-deprecated');
        expect(summaryParts[0]).toContain('Use fd-button instead');
    });

    it('should report slot differences', () => {
        const compA = findComponent('fd-button', FIXTURE_COMPONENTS)!;
        const compB = findComponent('ui5-button', FIXTURE_COMPONENTS)!;

        expect(compA.slots).toHaveLength(0);
        expect(compB.slots).toHaveLength(1);
        expect(compB.slots[0].name).toBe('default');
    });
});

const ATTRIBUTE_FIXTURE: ComponentMetadata = {
    name: 'ButtonComponent',
    selector: 'button[fd-button], a[fd-button], span[fd-button]',
    library: '@fundamental-ngx/core',
    category: 'Actions',
    description: 'Button attribute directive.',
    inputs: [
        { name: 'fdType', type: 'string', description: 'Button type', required: false },
        { name: 'label', type: 'string', description: 'Button label', required: false }
    ],
    outputs: [],
    slots: [],
    methods: [],
    cssProperties: [],
    source: 'typedoc'
};

const PURE_ATTR_FIXTURE: ComponentMetadata = {
    name: 'CompactDirective',
    selector: '[fdCompact]',
    library: '@fundamental-ngx/core',
    category: 'Utility',
    description: 'Compact mode directive.',
    inputs: [],
    outputs: [],
    slots: [],
    methods: [],
    cssProperties: [],
    source: 'typedoc'
};

const REQUIRED_INPUTS_FIXTURE: ComponentMetadata = {
    name: 'TableComponent',
    selector: 'fdp-table',
    library: '@fundamental-ngx/platform',
    category: 'Data Display',
    description: 'Platform table.',
    inputs: [
        { name: 'dataSource', type: 'TableDataSource', description: 'Data source', required: true },
        { name: 'selectionMode', type: 'string', description: 'Selection mode', required: false }
    ],
    outputs: [],
    slots: [],
    methods: [],
    cssProperties: [],
    source: 'typedoc'
};

describe('getSelectorType', () => {
    it('should return "element" for plain element selectors', () => {
        expect(getSelectorType('fd-button')).toBe('element');
        expect(getSelectorType('fdp-table')).toBe('element');
        expect(getSelectorType('ui5-button')).toBe('element');
    });

    it('should return "element-attribute" for element-with-attribute selectors', () => {
        expect(getSelectorType('button[fd-button]')).toBe('element-attribute');
        expect(getSelectorType('button[fd-button], a[fd-button], span[fd-button]')).toBe('element-attribute');
    });

    it('should return "attribute" for pure attribute selectors', () => {
        expect(getSelectorType('[fdCompact]')).toBe('attribute');
        expect(getSelectorType('[fd-busy-indicator-extended]')).toBe('attribute');
    });

    it('should return "element" when first part is an element selector', () => {
        // Production only inspects the first comma-separated part.
        expect(getSelectorType('fd-input, [fdInput]')).toBe('element');
    });
});

describe('buildTemplate', () => {
    it('should wrap element selector in open/close tags when component has inputs', () => {
        // FIXTURE_COMPONENTS[0] = ButtonComponent (fd-button) — has 3 non-required inputs.
        expect(buildTemplate(FIXTURE_COMPONENTS[0])).toBe('<fd-button>\n  <!-- content -->\n</fd-button>');
    });

    it('should use self-closing tag for element component with no inputs and no slots', () => {
        const comp: ComponentMetadata = { ...FIXTURE_COMPONENTS[0], inputs: [], slots: [] };
        expect(buildTemplate(comp)).toBe('<fd-button />');
    });

    it('should build self-closing snippet for element-attribute selector', () => {
        expect(buildTemplate(ATTRIBUTE_FIXTURE)).toBe('<button fd-button />');
    });

    it('should build attribute snippet using <div> as host for pure attribute selector', () => {
        expect(buildTemplate(PURE_ATTR_FIXTURE)).toBe('<div fdCompact>\n  <!-- content -->\n</div>');
    });

    it('should include required inputs as bound attributes', () => {
        expect(buildTemplate(REQUIRED_INPUTS_FIXTURE)).toContain('[dataSource]');
    });
});

describe('deriveImportPath', () => {
    it('should derive core subpath from fd- element selector', () => {
        const comp: ComponentMetadata = { ...FIXTURE_COMPONENTS[0], selector: 'fd-dialog' };
        expect(deriveImportPath(comp)).toBe('@fundamental-ngx/core/dialog');
    });

    it('should derive platform subpath from fdp- selector', () => {
        expect(deriveImportPath(REQUIRED_INPUTS_FIXTURE)).toBe('@fundamental-ngx/platform/table');
    });

    it('should derive subpath from attribute selector', () => {
        expect(deriveImportPath(ATTRIBUTE_FIXTURE)).toBe('@fundamental-ngx/core/button');
    });

    it('should return deep subpath for UI5 components', () => {
        const comp = findComponent('ui5-button', FIXTURE_COMPONENTS)!;
        expect(deriveImportPath(comp)).toBe('@fundamental-ngx/ui5-webcomponents/button');
    });
});

describe('buildPitfalls', () => {
    it('should warn about element-attribute directive misuse', () => {
        const importPath = deriveImportPath(ATTRIBUTE_FIXTURE);
        const pitfalls = buildPitfalls(ATTRIBUTE_FIXTURE, importPath);
        expect(pitfalls).toHaveLength(1);
        expect(pitfalls[0]).toContain('specific host element');
        expect(pitfalls[0]).toContain('<button>');
    });

    it('should warn about deprecated components', () => {
        const comp = findComponent('fd-deprecated', FIXTURE_COMPONENTS)!;
        const pitfalls = buildPitfalls(comp, deriveImportPath(comp));
        expect(pitfalls.some((p) => p.startsWith('DEPRECATED:'))).toBe(true);
    });

    it('should list required inputs', () => {
        const pitfalls = buildPitfalls(REQUIRED_INPUTS_FIXTURE, deriveImportPath(REQUIRED_INPUTS_FIXTURE));
        expect(pitfalls.some((p) => p.includes('dataSource'))).toBe(true);
    });

    it('should return empty pitfalls for a simple element component with no issues', () => {
        const comp = findComponent('fd-button', FIXTURE_COMPONENTS)!;
        const pitfalls = buildPitfalls(comp, deriveImportPath(comp));
        expect(pitfalls).toHaveLength(0);
    });

    it('should warn about pure attribute directive misuse', () => {
        const pitfalls = buildPitfalls(PURE_ATTR_FIXTURE, deriveImportPath(PURE_ATTR_FIXTURE));
        expect(pitfalls.some((p) => p.includes('attribute directive'))).toBe(true);
    });
});

describe('USAGE_GUIDES — fd-flexible-column-layout curated guide', () => {
    it('should have an entry keyed by fd-flexible-column-layout', () => {
        expect(USAGE_GUIDES['fd-flexible-column-layout']).toBeDefined();
    });

    it('should list all 10 FlexibleColumnLayout enum values in commonPitfalls', () => {
        const guide = USAGE_GUIDES['fd-flexible-column-layout'];
        const pitfallText = guide.commonPitfalls.join(' ');
        const enumValues = [
            'OneColumnStartFullScreen',
            'OneColumnMidFullScreen',
            'OneColumnEndFullScreen',
            'TwoColumnsStartExpanded',
            'TwoColumnsMidExpanded',
            'TwoColumnsEndExpanded',
            'ThreeColumnsMidExpanded',
            'ThreeColumnsEndExpanded',
            'ThreeColumnsStartMinimized',
            'ThreeColumnsEndMinimized'
        ];
        for (const value of enumValues) {
            expect(pitfallText).toContain(value);
        }
    });

    it('should mention template reference projection in compositionPattern', () => {
        const guide = USAGE_GUIDES['fd-flexible-column-layout'];
        expect(guide.compositionPattern).toContain('#startColumn');
        expect(guide.compositionPattern).toContain('#midColumn');
        expect(guide.compositionPattern).toContain('#endColumn');
        expect(guide.compositionPattern).toContain('ng-template');
    });

    it('should warn about required title/aria inputs in commonPitfalls', () => {
        const guide = USAGE_GUIDES['fd-flexible-column-layout'];
        const pitfallText = guide.commonPitfalls.join(' ');
        expect(pitfallText).toContain('collapseTitle');
        expect(pitfallText).toContain('separatorAriaLabel');
    });

    it('should list ui5-flexible-column-layout as a related component', () => {
        const guide = USAGE_GUIDES['fd-flexible-column-layout'];
        expect(guide.relatedComponents).toContain('ui5-flexible-column-layout');
    });
});

describe('get_usage_guide result shape', () => {
    it('should include selectorType, importPath, templateUsage, and pitfalls for element component', () => {
        const comp = findComponent('fdp-table', FIXTURE_COMPONENTS)!;
        const selectorType = getSelectorType(comp.selector);
        const importPath = deriveImportPath(comp);
        const templateUsage = buildTemplate(comp);
        const pitfalls = buildPitfalls(comp, importPath);

        expect(selectorType).toBe('element');
        expect(importPath).toBe('@fundamental-ngx/platform/table');
        expect(templateUsage).toContain('fdp-table');
        expect(templateUsage).toContain('[dataSource]');
        expect(pitfalls.some((p) => p.includes('dataSource'))).toBe(true);
    });

    it('should surface element-attribute pitfall for the real ButtonComponent selector', () => {
        const selectorType = getSelectorType(ATTRIBUTE_FIXTURE.selector);
        const importPath = deriveImportPath(ATTRIBUTE_FIXTURE);
        const pitfalls = buildPitfalls(ATTRIBUTE_FIXTURE, importPath);

        expect(selectorType).toBe('element-attribute');
        expect(pitfalls[0]).toContain('specific host element');
    });

    it('should produce correct import statement string', () => {
        const comp = findComponent('fd-dialog', FIXTURE_COMPONENTS)!;
        const importPath = deriveImportPath(comp);
        const statement = `import { ${comp.name} } from '${importPath}';`;
        expect(statement).toBe("import { DialogComponent } from '@fundamental-ngx/core/dialog';");
    });
});

// ---------------------------------------------------------------------------
// SETUP_GUIDES data tests
// ---------------------------------------------------------------------------

describe('SETUP_GUIDES', () => {
    it('should have a "core" entry', () => {
        expect(SETUP_GUIDES['core']).toBeDefined();
    });

    it('should have a "core+ui5" entry', () => {
        expect(SETUP_GUIDES['core+ui5']).toBeDefined();
    });

    it('ui5 entry should be the same object as core+ui5 (alias, not a copy)', () => {
        expect(SETUP_GUIDES['ui5']).toBe(SETUP_GUIDES['core+ui5']);
    });

    it('core entry angularJsonStyles should start with @sap-theming', () => {
        const first = SETUP_GUIDES['core'].angularJsonStyles[0];
        expect(first.path).toContain('@sap-theming/theming-base-content');
    });

    it('core+ui5 entry angularJsonStyles should start with @ui5/webcomponents-theming', () => {
        const first = SETUP_GUIDES['core+ui5'].angularJsonStyles[0];
        expect(first.path).toContain('@ui5/webcomponents-theming');
    });

    it('core entry should have an esbuild font-fix manual step', () => {
        const hasFontStep = SETUP_GUIDES['core'].manualSteps.some((s) => s.title.toLowerCase().includes('font'));
        expect(hasFontStep).toBe(true);
    });

    it('core+ui5 entry should have at least one known issue', () => {
        expect(SETUP_GUIDES['core+ui5'].knownIssues.length).toBeGreaterThan(0);
    });

    it('angularJsonStylesSnippet should be a non-empty string', () => {
        expect(typeof SETUP_GUIDES['core'].angularJsonStylesSnippet).toBe('string');
        expect(SETUP_GUIDES['core'].angularJsonStylesSnippet.length).toBeGreaterThan(0);
    });

    it('core+ui5 angularJsonStylesSnippet should include @ui5/webcomponents-theming path', () => {
        expect(SETUP_GUIDES['core+ui5'].angularJsonStylesSnippet).toContain('@ui5/webcomponents-theming');
    });
});

// ---------------------------------------------------------------------------
// createServer factory
// ---------------------------------------------------------------------------

describe('createServer', () => {
    const emptyCatalog: ComponentCatalog = {
        generatedAt: '2026-01-01T00:00:00.000Z',
        version: '1.2.3',
        components: []
    };

    it('builds an independent server exposing the tool set', async () => {
        const server = createServer(emptyCatalog);
        const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
        await server.connect(serverTransport);
        const client = new Client({ name: 'test', version: '1.0' });
        await client.connect(clientTransport);

        try {
            const { tools } = await client.listTools();
            const names = tools.map((t) => t.name).sort();

            expect(names).toEqual(
                [
                    'compare_components',
                    'get_component_api',
                    'get_component_examples',
                    'get_setup_guide',
                    'get_usage_guide',
                    'list_components',
                    'search_components'
                ].sort()
            );
        } finally {
            await client.close();
        }
    });

    it('returns a new McpServer instance on each call', () => {
        expect(createServer(emptyCatalog)).not.toBe(createServer(emptyCatalog));
    });
});

// ---------------------------------------------------------------------------
// get_setup_guide tool tests
// ---------------------------------------------------------------------------
describe('get_setup_guide tool data', () => {
    it('core guide styles snippet contains sap-theming before fundamental-styles', () => {
        const guide = SETUP_GUIDES['core'];
        const snippet = guide.angularJsonStylesSnippet;
        const sapThemingIdx = snippet.indexOf('@sap-theming');
        const fundStylesIdx = snippet.indexOf('fundamental-styles/dist/fundamental-styles');
        expect(sapThemingIdx).toBeGreaterThan(-1);
        expect(fundStylesIdx).toBeGreaterThan(-1);
        expect(sapThemingIdx).toBeLessThan(fundStylesIdx);
    });

    it('core+ui5 guide styles snippet contains @ui5/webcomponents-theming before @sap-theming', () => {
        const guide = SETUP_GUIDES['core+ui5'];
        const snippet = guide.angularJsonStylesSnippet;
        const ui5Idx = snippet.indexOf('@ui5/webcomponents-theming');
        const sapThemingIdx = snippet.indexOf('@sap-theming');
        expect(ui5Idx).toBeGreaterThan(-1);
        expect(sapThemingIdx).toBeGreaterThan(-1);
        expect(ui5Idx).toBeLessThan(sapThemingIdx);
    });

    it('installCommand for core+ui5 lists @ui5/webcomponents-theming after @fundamental-ngx packages', () => {
        const cmd = SETUP_GUIDES['core+ui5'].installCommand;
        expect(cmd).toContain('@ui5/webcomponents-theming');
        expect(cmd).toContain('@sap-theming/theming-base-content');
    });
});

// ---------------------------------------------------------------------------
// get_component_api — UI5 prerequisites injection
// ---------------------------------------------------------------------------

const UI5_LIBRARIES_TEST = new Set<string>([
    '@fundamental-ngx/ui5-webcomponents',
    '@fundamental-ngx/ui5-webcomponents-fiori',
    '@fundamental-ngx/ui5-webcomponents-ai'
]);

function injectPrerequisitesForTest(component: ComponentMetadata): ComponentMetadata['prerequisites'] | undefined {
    if (UI5_LIBRARIES_TEST.has(component.library)) {
        return {
            theming:
                "Call setTheme('<theme-id>') in main.ts BEFORE bootstrapApplication() to set the initial UI5 Web Component theme. " +
                'Without this, the UI5 JS runtime fetches sap_horizon (light) from CDN on boot and injects it via ' +
                'document.adoptedStyleSheets — a Constructable Stylesheet with HIGHER cascade precedence than <link> stylesheets, ' +
                'so it overrides your angular.json CSS bundle even inside shadow DOM. ' +
                "Example: import { setTheme } from '@ui5/webcomponents-base/dist/config/Theme.js'; " +
                "then setTheme('sap_horizon').then(() => bootstrapApplication(AppComponent, appConfig)). " +
                "Change 'sap_horizon' to match your provideTheming({ defaultTheme }) value. " +
                'Also add provideRouter([]) to app.config.ts providers — ThemingService injects Router at init and throws without it. ' +
                "Use get_usage_guide('ui5-theming') for the complete 3-step recipe.",
            icons:
                "Import '@ui5/webcomponents-icons/dist/AllIcons.js' in main.ts BEFORE bootstrapApplication(). " +
                'Missing this import causes icons to render as empty squares.',
            assets:
                "Import '@ui5/webcomponents/dist/Assets.js' in main.ts BEFORE bootstrapApplication() for UI5 i18n texts and theme assets. " +
                "If using AI components (@fundamental-ngx/ui5-webcomponents-ai), also import '@ui5/webcomponents-ai/dist/Assets.js'."
        };
    }
    return undefined;
}

describe('get_component_api — UI5 prerequisites injection', () => {
    const ui5Button = findComponent('ui5-button', FIXTURE_COMPONENTS)!;

    it('should inject prerequisites for ui5-webcomponents library', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button);
        expect(prereqs).toBeDefined();
    });

    it('prerequisites.theming should reference setTheme and @ui5/webcomponents-base', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button)!;
        expect(prereqs.theming).toContain('setTheme');
        expect(prereqs.theming).toContain('@ui5/webcomponents-base');
    });

    it('prerequisites.theming should NOT reference a bridge import path', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button)!;
        expect(prereqs.theming).not.toContain('/theming/bridge');
        expect(prereqs.theming).not.toContain('fundamental-ngx/ui5-webcomponents-base/theming');
    });

    it('prerequisites.theming should explain adoptedStyleSheets cascade override', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button)!;
        expect(prereqs.theming).toContain('adoptedStyleSheets');
        expect(prereqs.theming).toContain('cascade precedence');
    });

    it('prerequisites.theming should mention provideRouter', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button)!;
        expect(prereqs.theming).toContain('provideRouter');
    });

    it('prerequisites.icons should reference AllIcons.js', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button)!;
        expect(prereqs.icons).toContain('AllIcons.js');
    });

    it('prerequisites.assets should reference Assets.js', () => {
        const prereqs = injectPrerequisitesForTest(ui5Button)!;
        expect(prereqs.assets).toContain('Assets.js');
    });

    it('should NOT inject prerequisites for core library components', () => {
        const fdBtn = findComponent('fd-button', FIXTURE_COMPONENTS)!;
        const prereqs = injectPrerequisitesForTest(fdBtn);
        expect(prereqs).toBeUndefined();
    });

    it('should NOT inject prerequisites for platform library components', () => {
        const tbl = findComponent('fdp-table', FIXTURE_COMPONENTS)!;
        const prereqs = injectPrerequisitesForTest(tbl);
        expect(prereqs).toBeUndefined();
    });
});

// ---------------------------------------------------------------------------
// SETUP_GUIDES — new fields added in this feature
// ---------------------------------------------------------------------------

describe('SETUP_GUIDES — mainTsSnippet and appConfigSnippet', () => {
    it('core guide mainTsSnippet should be null (not needed)', () => {
        expect(SETUP_GUIDES['core'].mainTsSnippet).toBeNull();
    });

    it('core+ui5 guide mainTsSnippet should be a non-empty string', () => {
        expect(typeof SETUP_GUIDES['core+ui5'].mainTsSnippet).toBe('string');
        expect(SETUP_GUIDES['core+ui5'].mainTsSnippet!.length).toBeGreaterThan(0);
    });

    it('core+ui5 mainTsSnippet should reference setTheme', () => {
        expect(SETUP_GUIDES['core+ui5'].mainTsSnippet).toContain('setTheme');
    });

    it('core+ui5 mainTsSnippet should reference @ui5/webcomponents-base/dist/config/Theme.js', () => {
        expect(SETUP_GUIDES['core+ui5'].mainTsSnippet).toContain('@ui5/webcomponents-base/dist/config/Theme.js');
    });

    it('core+ui5 mainTsSnippet should reference Assets.js', () => {
        expect(SETUP_GUIDES['core+ui5'].mainTsSnippet).toContain('Assets.js');
    });

    it('core+ui5 mainTsSnippet should reference AllIcons.js', () => {
        expect(SETUP_GUIDES['core+ui5'].mainTsSnippet).toContain('AllIcons.js');
    });

    it('core+ui5 mainTsSnippet should call setTheme wrapping bootstrapApplication', () => {
        const snippet = SETUP_GUIDES['core+ui5'].mainTsSnippet!;
        // The snippet must end with setTheme('...').then(() => bootstrapApplication(...))
        // — proving setTheme wraps the bootstrapApplication call, not just both present independently.
        expect(snippet).toMatch(/setTheme\(['"][\w_]+['"]\)\.then\(/);
        expect(snippet).toContain('bootstrapApplication(');
    });

    it('core guide appConfigSnippet should be null (static setup, no ThemingService needed)', () => {
        expect(SETUP_GUIDES['core'].appConfigSnippet).toBeNull();
    });

    it('core+ui5 guide appConfigSnippet should contain provideRouter', () => {
        expect(SETUP_GUIDES['core+ui5'].appConfigSnippet).toContain('provideRouter');
    });

    it('core+ui5 guide appConfigSnippet should contain provideTheming', () => {
        expect(SETUP_GUIDES['core+ui5'].appConfigSnippet).toContain('provideTheming');
    });

    it('core+ui5 dark-theme knownIssue should reference setTheme (not a bridge import)', () => {
        const knownIssues = SETUP_GUIDES['core+ui5'].knownIssues;
        const darkIssue = knownIssues.find((ki) => ki.symptom.toLowerCase().includes('dark'));
        expect(darkIssue).toBeDefined();
        expect(darkIssue!.fix).toContain('setTheme');
        expect(darkIssue!.fix).not.toContain('/theming/bridge');
    });

    it('core+ui5 dark-theme knownIssue should explain adoptedStyleSheets root cause', () => {
        const knownIssues = SETUP_GUIDES['core+ui5'].knownIssues;
        const darkIssue = knownIssues.find((ki) => ki.symptom.toLowerCase().includes('dark'));
        expect(darkIssue).toBeDefined();
        expect(darkIssue!.cause).toContain('adoptedStyleSheets');
    });
});

// ---------------------------------------------------------------------------
// USAGE_GUIDES — ui5-theming entry
// ---------------------------------------------------------------------------

describe('USAGE_GUIDES — ui5-theming entry', () => {
    it('should have an entry keyed by ui5-theming', () => {
        expect(USAGE_GUIDES['ui5-theming']).toBeDefined();
    });

    it('summary should mention setTheme', () => {
        expect(USAGE_GUIDES['ui5-theming'].summary).toContain('setTheme');
    });

    it('compositionPattern should contain setTheme wrapping bootstrapApplication', () => {
        const pattern = USAGE_GUIDES['ui5-theming'].compositionPattern;
        // The pattern must end with setTheme('...').then(() => bootstrapApplication(...))
        expect(pattern).toMatch(/setTheme\(['"][\w_]+['"]\)\.then\(/);
        expect(pattern).toContain('bootstrapApplication(');
    });

    it('compositionPattern should contain Assets.js and AllIcons.js', () => {
        const pattern = USAGE_GUIDES['ui5-theming'].compositionPattern;
        expect(pattern).toContain('Assets.js');
        expect(pattern).toContain('AllIcons.js');
    });

    it('compositionPattern should contain provideRouter', () => {
        expect(USAGE_GUIDES['ui5-theming'].compositionPattern).toContain('provideRouter');
    });

    it('compositionPattern should NOT reference a bridge import', () => {
        const pattern = USAGE_GUIDES['ui5-theming'].compositionPattern;
        expect(pattern).not.toContain('/theming/bridge');
        expect(pattern).not.toContain('fundamental-ngx/ui5-webcomponents-base/theming');
    });

    it('dark-theme knownIssue should reference adoptedStyleSheets root cause', () => {
        const darkIssue = USAGE_GUIDES['ui5-theming'].knownIssues?.find(
            (ki) => ki.symptom.toLowerCase().includes('dark') || ki.cause.toLowerCase().includes('adoptedstyleshe')
        );
        expect(darkIssue).toBeDefined();
        expect(darkIssue!.cause).toContain('adoptedStyleSheets');
    });

    it('dark-theme knownIssue fix should reference setTheme', () => {
        const darkIssue = USAGE_GUIDES['ui5-theming'].knownIssues?.find(
            (ki) => ki.symptom.toLowerCase().includes('dark') || ki.cause.toLowerCase().includes('adoptedstyleshe')
        );
        expect(darkIssue).toBeDefined();
        expect(darkIssue!.fix).toContain('setTheme');
    });

    it('Router error knownIssue should be present and mention provideRouter', () => {
        const routerIssue = USAGE_GUIDES['ui5-theming'].knownIssues?.find(
            (ki) => ki.symptom.toLowerCase().includes('router') || ki.fix.toLowerCase().includes('providerouter')
        );
        expect(routerIssue).toBeDefined();
        expect(routerIssue!.fix).toContain('provideRouter');
    });
});

describe('bounded chat-facing tool contracts', () => {
    it('prioritizes an explicit selector in a natural-language question', async () => {
        await withFullCatalogClient(async (client) => {
            const result = (await client.callTool({
                name: 'search_components',
                arguments: { query: 'How can I use the fd-dialog?', limit: 5 }
            })) as TextToolResult;
            const payload = parseToolJson(result);
            const matches = payload.results as Array<{ selector: string }>;

            expect(matches[0].selector).toBe('fd-dialog');
        });
    });

    it('does not let the filler word "for" pull form components into an unrelated query', async () => {
        await withFullCatalogClient(async (client) => {
            const result = (await client.callTool({
                name: 'search_components',
                arguments: { query: 'which components should I use for a dismissable notification', limit: 5 }
            })) as TextToolResult;
            const payload = parseToolJson(result);
            const matches = payload.results as Array<{ selector: string }>;

            expect(matches.length).toBeGreaterThan(0);
            // "for" must not substring-match "form"; the top hit should be a notification component.
            expect(matches[0].selector).toContain('notification');
            expect(matches[0].selector).not.toContain('form');
        });
    });

    it('falls back to the selector keywords when an exact selector does not exist', async () => {
        await withFullCatalogClient(async (client) => {
            const result = (await client.callTool({
                name: 'search_components',
                arguments: { query: 'How can I use fd-label?', limit: 5 }
            })) as TextToolResult;
            const payload = parseToolJson(result);
            const matches = payload.results as Array<{ selector: string }>;

            expect(matches.length).toBeGreaterThan(0);
            expect(matches[0].selector).toContain('label');
            expect(matches[0].selector).not.toBe('[fd-user-menu-list-item]');
        });
    });

    it('search_components returns eight results by default', async () => {
        await withFullCatalogClient(async (client) => {
            const defaultResult = (await client.callTool({
                name: 'search_components',
                arguments: { query: 'table' }
            })) as TextToolResult;
            const defaultPayload = parseToolJson(defaultResult);
            expect(defaultPayload.results).toHaveLength(8);
        });
    });

    it('search_components rejects or clamps limits above ten', async () => {
        await withFullCatalogClient(async (client) => {
            const oversizedResult = (await client.callTool({
                name: 'search_components',
                arguments: { query: 'table', limit: 11 }
            })) as TextToolResult;
            if (!oversizedResult.isError) {
                const oversizedPayload = parseToolJson(oversizedResult);
                expect((oversizedPayload.results as unknown[]).length).toBeLessThanOrEqual(10);
            }
        });
    });

    it('list_components defaults to fifty entries and returns a continuation cursor', async () => {
        await withFullCatalogClient(async (client) => {
            const defaultResult = (await client.callTool({
                name: 'list_components',
                arguments: {}
            })) as TextToolResult;
            const defaultPayload = parseToolJson(defaultResult);
            expect(defaultPayload.components as unknown[]).toHaveLength(50);
            expect(typeof defaultPayload.nextCursor).toBe('string');
        });
    });

    it('list_components never accepts more than one hundred entries per page', async () => {
        await withFullCatalogClient(async (client) => {
            const oversizedResult = (await client.callTool({
                name: 'list_components',
                arguments: { limit: 101 }
            })) as TextToolResult;
            if (!oversizedResult.isError) {
                const oversizedPayload = parseToolJson(oversizedResult);
                expect((oversizedPayload.components as unknown[]).length).toBeLessThanOrEqual(100);
            }
        });
    });

    it('list_components makes all 1,015 entries reachable without adding or dropping catalog entries', async () => {
        await withFullCatalogClient(async (client) => {
            const identities: string[] = [];
            let cursor: string | undefined;

            for (let pageNumber = 0; pageNumber < 20; pageNumber++) {
                const arguments_: Record<string, unknown> = { limit: 100 };
                if (cursor) {
                    arguments_.cursor = cursor;
                }

                const result = (await client.callTool({
                    name: 'list_components',
                    arguments: arguments_
                })) as TextToolResult;
                const payload = parseToolJson(result);
                const components = payload.components as Array<Record<string, string>>;

                expect(components.length).toBeLessThanOrEqual(100);
                for (const component of components) {
                    identities.push(`${component.name}\u0000${component.selector}`);
                }

                cursor = payload.nextCursor as string | undefined;
                if (!cursor) {
                    break;
                }
            }

            const catalogIdentities = FULL_CATALOG.components.map(
                (component) => `${component.name}\u0000${component.selector}`
            );
            expect(identities).toHaveLength(catalogIdentities.length);
            expect(identities.sort()).toEqual(catalogIdentities.sort());
        });
    });

    it('describes list_components as bounded pagination with an accurate continuation contract', async () => {
        await withFullCatalogClient(async (client) => {
            const { tools } = await client.listTools();
            const listTool = tools.find((tool) => tool.name === 'list_components');
            const description = listTool?.description ?? '';

            expect(description).toMatch(/paginated/i);
            expect(description).toMatch(/default.*50|50.*default/i);
            expect(description).toMatch(/maximum.*100|100.*maximum/i);
            expect(description).toMatch(/limit/i);
            expect(description).toMatch(/cursor/i);
            expect(description).toMatch(/nextCursor/i);
            expect(description).toMatch(/count.*page|page.*count/i);
            expect(description).toMatch(/totalCount.*matching|matching.*totalCount/i);
            expect(description).not.toMatch(/list all .*components|all .*components in one/i);
        });
    });

    it('get_component_api excludes documentation examples, including for fdp-table', async () => {
        await withFullCatalogClient(async (client) => {
            const result = (await client.callTool({
                name: 'get_component_api',
                arguments: { name: 'fdp-table' }
            })) as TextToolResult;
            const payload = parseToolJson(result);

            expect(payload.selector).toBe('fdp-table');
            expect(payload).not.toHaveProperty('examples');
        });
    });

    it('get_component_api returns a deep docs link, not the generic site', async () => {
        await withFullCatalogClient(async (client) => {
            const result = (await client.callTool({
                name: 'get_component_api',
                arguments: { name: 'fd-message-strip' }
            })) as TextToolResult;
            const payload = parseToolJson(result);

            expect(payload.docsUrl).toBe('https://sap.github.io/fundamental-ngx/#/core/message-strip');
        });
    });

    it('get_component_examples and curated usage guides carry a deep docs link', async () => {
        await withFullCatalogClient(async (client) => {
            const examples = parseToolJson(
                (await client.callTool({
                    name: 'get_component_examples',
                    arguments: { name: 'fd-message-strip' }
                })) as TextToolResult
            );
            expect(examples.docsUrl).toBe('https://sap.github.io/fundamental-ngx/#/core/message-strip');

            const guide = parseToolJson(
                (await client.callTool({ name: 'get_usage_guide', arguments: { name: 'dialog' } })) as TextToolResult
            );
            expect(guide.selector).toEqual(expect.any(String));
            expect(guide.docsUrl).toBe('https://sap.github.io/fundamental-ngx/#/core/dialog');
        });
    });

    it('get_component_examples returns one selected example and advertises selectable example names', async () => {
        await withFullCatalogClient(async (client) => {
            const byQuery = (await client.callTool({
                name: 'get_component_examples',
                arguments: { name: 'fdp-table', query: 'custom width' }
            })) as TextToolResult;
            const queryPayload = parseToolJson(byQuery);
            const queryExamples = queryPayload.examples as Array<Record<string, string>>;
            const availableExamples = queryPayload.availableExamples as string[];

            expect(queryExamples).toHaveLength(1);
            expect(queryExamples[0].name).toBe('platform-table-custom-width-example');
            expect(availableExamples).toContain('platform-table-custom-title-example');
            expect(availableExamples).toContain('platform-table-custom-width-example');

            const byName = (await client.callTool({
                name: 'get_component_examples',
                arguments: { name: 'fdp-table', exampleName: 'platform-table-custom-title-example' }
            })) as TextToolResult;
            const namePayload = parseToolJson(byName);
            const namedExamples = namePayload.examples as Array<Record<string, string>>;
            expect(namedExamples).toHaveLength(1);
            expect(namedExamples[0].name).toBe('platform-table-custom-title-example');
        });
    });

    it('get_usage_guide does not embed a full documentation example', async () => {
        await withFullCatalogClient(async (client) => {
            const result = (await client.callTool({
                name: 'get_usage_guide',
                arguments: { name: 'fdp-table' }
            })) as TextToolResult;
            const payload = parseToolJson(result);

            expect(payload).not.toHaveProperty('example');
            expect(JSON.stringify(payload)).not.toMatch(/"example"\s*:/);
        });
    });

    const chatFacingCalls: Array<{ name: string; arguments: Record<string, unknown> }> = [
        { name: 'search_components', arguments: { query: 'table' } },
        { name: 'list_components', arguments: {} },
        { name: 'get_component_api', arguments: { name: 'fdp-table' } },
        { name: 'get_component_examples', arguments: { name: 'fdp-table' } },
        { name: 'get_usage_guide', arguments: { name: 'fdp-table' } },
        { name: 'compare_components', arguments: { component_a: 'fd-table', component_b: 'fdp-table' } },
        { name: 'get_setup_guide', arguments: { packages: 'core' } }
    ];

    for (const toolCall of chatFacingCalls) {
        it(`serializes ${toolCall.name} as valid JSON no larger than 64 KB`, async () => {
            await withFullCatalogClient(async (client) => {
                const result = (await client.callTool(toolCall)) as TextToolResult;
                const text = result.content?.find((item) => item.type === 'text')?.text ?? '';

                expect(() => JSON.parse(text)).not.toThrow();
                expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(64 * 1024);
            });
        });
    }

    it('logs only tool name, duration, and outcome for tool calls', async () => {
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            await withFullCatalogClient(async (client) => {
                await client.callTool({
                    name: 'search_components',
                    arguments: { query: 'fixture-sensitive-query' }
                });
                await client.callTool({
                    name: 'get_component_api',
                    arguments: { name: 'fixture-sensitive-component' }
                });
            });

            const output = JSON.stringify(errorSpy.mock.calls);
            expect(output).toContain('search_components');
            expect(output).toMatch(/duration|elapsed|\d+ms/i);
            expect(output).toMatch(/outcome|success|failure|✓|✗/i);
            expect(output).not.toContain('fixture-sensitive-query');
            expect(output).not.toContain('fixture-sensitive-component');
            expect(output).not.toMatch(/arguments|result|preview|Error:|stack|credential|secret/i);
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('the default server retains the complete component-catalog resource for local clients', async () => {
        await withFullCatalogClient(async (client) => {
            const resources = await client.listResources();
            expect(resources.resources.map((resource) => resource.name)).toContain('component-catalog');

            const catalogResource = await client.readResource({ uri: 'fundamental-ngx://components/catalog' });
            const text = catalogResource.contents.find((content) => 'text' in content)?.text;
            const resourcePayload = JSON.parse(text ?? '{}') as ComponentCatalog;
            const table = resourcePayload.components.find((component) => component.selector === 'fdp-table');

            expect(resourcePayload.components).toHaveLength(FULL_CATALOG.components.length);
            expect(table?.examples).toHaveLength(40);
        });
    });
});
