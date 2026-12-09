import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { z } from 'zod';
import { DOCS_ROUTE_SLUGS } from './data/docs-route-slugs';
import { SETUP_GUIDES } from './data/setup-guides';
import { USAGE_GUIDES } from './data/usage-guides';
import { ComponentCatalog, ComponentMetadata, LIBRARY_ALIAS_MAP, LibraryAlias } from './types/component-metadata';
import type { SetupGuide } from './types/setup-guide';
import { buildPitfalls, buildTemplate, deriveImportPath, getSelectorType } from './utils/selector-utils';

const MAX_TOOL_RESULT_BYTES = 64 * 1024;
const DEFAULT_SEARCH_LIMIT = 8;
const MAX_SEARCH_LIMIT = 10;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 100;
const SEARCH_STOP_WORDS = new Set([
    'about',
    'and',
    'are',
    'best',
    'can',
    'component',
    'components',
    'could',
    'does',
    'for',
    'from',
    'how',
    'into',
    'need',
    'please',
    'right',
    'should',
    'show',
    'the',
    'use',
    'using',
    'want',
    'what',
    'which',
    'with',
    'would',
    'your'
]);
const SELECTOR_REFERENCE_PATTERN = /\b(?:fd|fdp|fdb|fdk|ui5)-[a-z0-9-]+\b/g;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface CreateServerOptions {
    includeCatalogResource?: boolean;
}

/**
 * Strips `Signal<T>` / `WritableSignal<T>` input types from every component in
 * the catalog.  TypeDoc exposes these as public properties, but they are
 * internal state — not bindable Angular `@Input()` properties — so we remove
 * them before serving the catalog to any consumer (stdio or web).
 *
 * Exported so that the web handler can apply identical normalization without
 * duplicating the filter logic.
 */
export function normalizeCatalog(raw: ComponentCatalog): ComponentCatalog {
    return {
        ...raw,
        // isSignalWrapperType is a hoisted function declaration (defined below)
        components: raw.components.map((c) => ({
            ...c,
            inputs: c.inputs.filter((i) => !isSignalWrapperType(i.type))
        }))
    };
}

export function loadCatalogFromDisk(): ComponentCatalog {
    const dataPath = resolve(__dirname, 'data', 'components.json');
    let source: string;
    try {
        source = readFileSync(dataPath, 'utf-8');
    } catch (cause) {
        throw new Error('Component catalog file is missing or unreadable', { cause });
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(source);
    } catch (cause) {
        throw new Error('Component catalog contains invalid JSON', { cause });
    }

    if (!isRecord(parsed) || typeof parsed.generatedAt !== 'string' || !Array.isArray(parsed.components)) {
        throw new Error('Component catalog has an invalid top-level structure');
    }
    if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0) {
        throw new Error('Component catalog has an invalid version');
    }
    if (parsed.components.length === 0) {
        throw new Error('Component catalog has an empty components array');
    }
    if (parsed.components.some((component) => !isRecord(component) || !Array.isArray(component.inputs))) {
        throw new Error('Component catalog has invalid component metadata');
    }

    return normalizeCatalog(parsed as unknown as ComponentCatalog);
}

/**
 * Whether to log each tool invocation. On by default outside production so local
 * dev (e.g. the Next.js chatbot) shows tool activity without extra setup; force
 * it with `MCP_LOG_TOOLS=1` / silence it with `MCP_LOG_TOOLS=0`.
 */
const TOOL_LOGGING_ENABLED =
    process.env.MCP_LOG_TOOLS === '1' ||
    process.env.MCP_LOG_TOOLS === 'true' ||
    (process.env.MCP_LOG_TOOLS !== '0' &&
        process.env.MCP_LOG_TOOLS !== 'false' &&
        process.env.NODE_ENV !== 'production');

/**
 * Wraps a tool handler so each call logs its name, duration, and outcome.
 *
 * This is the server-side ground truth that a tool actually ran (as opposed to a
 * model answering from memory and never reaching the MCP server). Logs go to
 * `stderr` so they never corrupt the stdio MCP protocol, which owns `stdout`.
 */
function withToolLogging<F extends (...args: never[]) => unknown>(name: string, handler: F): F {
    if (!TOOL_LOGGING_ENABLED) {
        return handler;
    }
    const wrapped = async (...args: Parameters<F>): Promise<unknown> => {
        const start = Date.now();
        try {
            const result = await handler(...args);
            console.error(`[mcp:tool] ${name} duration=${Date.now() - start}ms outcome=success`);
            return result;
        } catch (error) {
            console.error(`[mcp:tool] ${name} duration=${Date.now() - start}ms outcome=failure`);
            throw error;
        }
    };
    return wrapped as unknown as F;
}

export function createServer(catalog: ComponentCatalog, options: CreateServerOptions = {}): McpServer {
    const { includeCatalogResource = true } = options;
    const server = new McpServer({
        name: 'fundamental-ngx',
        version: catalog.version
    });

    // Centrally wrap every registered tool's handler with invocation logging.
    // Intercepting `server.tool` here means all tools below — and any added
    // later — are covered without touching each registration call.
    if (TOOL_LOGGING_ENABLED) {
        const registerTool = server.tool.bind(server);
        type RegisterArgs = Parameters<typeof registerTool>;
        server.tool = ((...args: RegisterArgs): ReturnType<typeof registerTool> => {
            const name = args[0];
            const lastIndex = args.length - 1;
            const handler = args[lastIndex];
            if (typeof name === 'string' && typeof handler === 'function') {
                const callArgs = [...args] as unknown[];
                callArgs[lastIndex] = withToolLogging(name, handler as (...a: never[]) => unknown);
                return registerTool(...(callArgs as RegisterArgs));
            }
            return registerTool(...args);
        }) as typeof server.tool;
    }

    // ---------------------------------------------------------------------------
    // Tool: list_components
    // ---------------------------------------------------------------------------
    server.tool(
        'list_components',
        `List Fundamental NGX components as paginated results with a default page size of 50 and maximum of 100.
Use limit to select the page size and cursor to continue; follow nextCursor until it is omitted.
The count field is the number of components on the current page, while totalCount is the size of the matching set.
Returns name, selector, library, and description.
Optionally filter by library (core, platform, btp, cx, cdk, ui5, ui5-fiori, ui5-ai)
or category (Action, Form, Layout, Display, Navigation, etc.).
Use this to discover what components are available.`,
        {
            library: z
                .enum(['core', 'platform', 'btp', 'cx', 'cdk', 'i18n', 'ui5', 'ui5-fiori', 'ui5-ai'] as const)
                .optional()
                .describe('Filter by library'),
            category: z.string().optional().describe('Filter by category'),
            limit: z.number().int().min(1).max(MAX_LIST_LIMIT).default(DEFAULT_LIST_LIMIT).describe('Page size'),
            cursor: z
                .string()
                .regex(/^(0|[1-9]\d{0,9})$/)
                .optional()
                .describe('Continuation cursor returned by the previous page')
        },
        async ({ library, category, limit, cursor }) => {
            let components = catalog.components;

            if (library) {
                const fullLibrary = LIBRARY_ALIAS_MAP[library as LibraryAlias];
                if (fullLibrary) {
                    components = components.filter((c) => c.library === fullLibrary);
                }
            }

            if (category) {
                const lowerCategory = category.toLowerCase();
                components = components.filter((c) => c.category.toLowerCase().includes(lowerCategory));
            }

            const summary = components.map((c) => ({
                name: c.name,
                selector: c.selector,
                library: c.library,
                description: truncate(c.description, 120)
            }));

            const start = Number(cursor ?? 0);
            const page = summary.slice(start, start + limit);
            const nextOffset = start + page.length;

            return jsonToolResult({
                count: page.length,
                totalCount: summary.length,
                components: page,
                ...(nextOffset < summary.length ? { nextCursor: String(nextOffset) } : {})
            });
        }
    );

    // ---------------------------------------------------------------------------
    // Tool: search_components
    // ---------------------------------------------------------------------------
    server.tool(
        'search_components',
        `Search Fundamental NGX components by keyword. Searches across component names,
selectors, descriptions, and input/output property names.
Use this when you need to find a component by a partial name or feature keyword.`,
        {
            query: z.string().describe('Search keyword (e.g., "button", "table", "date", "navigation")'),
            library: z
                .enum(['core', 'platform', 'btp', 'cx', 'cdk', 'ui5', 'ui5-fiori', 'ui5-ai'] as const)
                .optional()
                .describe('Restrict search to a specific library'),
            limit: z
                .number()
                .int()
                .min(1)
                .max(MAX_SEARCH_LIMIT)
                .default(DEFAULT_SEARCH_LIMIT)
                .describe('Maximum number of matches')
        },
        async ({ query, library, limit }) => {
            const lowerQuery = query.toLowerCase();
            let components = catalog.components;

            if (library) {
                const fullLibrary = LIBRARY_ALIAS_MAP[library as LibraryAlias];
                if (fullLibrary) {
                    components = components.filter((c) => c.library === fullLibrary);
                }
            }

            // Natural-language questions often contain generic words that match many
            // API descriptions. Prioritize explicit selectors and their meaningful
            // suffixes so "How do I use fd-dialog?" resolves to fd-dialog.
            const queryWords = getSearchTerms(lowerQuery);
            const isMultiWord = queryWords.length > 1;

            const scored = components
                .map((c) => ({
                    component: c,
                    score: isMultiWord
                        ? queryWords.reduce((sum, word) => sum + scoreMatch(c, word, true), 0)
                        : scoreMatch(c, lowerQuery)
                }))
                .filter((s) => s.score > 0)
                .sort((a, b) => b.score - a.score)
                .slice(0, limit);

            const results = scored.map((s) => ({
                name: s.component.name,
                selector: s.component.selector,
                library: s.component.library,
                category: s.component.category,
                description: truncate(s.component.description, 150),
                relevance: s.score
            }));

            return jsonToolResult({ query, count: results.length, results });
        }
    );

    // ---------------------------------------------------------------------------
    // UI5 prerequisites — injected by get_component_api for ui5-* components
    // ---------------------------------------------------------------------------
    const UI5_LIBRARIES = new Set<string>([
        '@fundamental-ngx/ui5-webcomponents',
        '@fundamental-ngx/ui5-webcomponents-fiori',
        '@fundamental-ngx/ui5-webcomponents-ai'
    ]);

    const UI5_PREREQUISITES = {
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
    } as const;

    // ---------------------------------------------------------------------------
    // Tool: get_component_api
    // ---------------------------------------------------------------------------
    server.tool(
        'get_component_api',
        `Get full API details for a specific Fundamental NGX component.
Accepts component name (e.g., "ButtonComponent"), selector (e.g., "fd-button", "ui5-button"),
or partial match. Returns all inputs, outputs, slots, methods, and enum values.
Use this when you need to know how to use a specific component.`,
        {
            name: z.string().describe('Component name, selector, or search term')
        },
        async ({ name }) => {
            const component = findComponent(name, catalog);

            if (!component) {
                return jsonToolError(
                    `Component "${name}" not found. Use search_components to find available components.`
                );
            }

            const { examples: _examples, ...apiMetadata } = component;
            const result: Record<string, unknown> = { ...apiMetadata };
            if (component.deprecated) {
                result.deprecationWarning = `This component is deprecated: ${component.deprecated}`;
            }

            result.selectorType = getSelectorType(component.selector);
            result.templateUsage = buildTemplate(component);
            result.importPath = deriveImportPath(component);
            result.docsUrl = resolveDocsUrl(component);

            if (UI5_LIBRARIES.has(component.library)) {
                result.prerequisites = UI5_PREREQUISITES;
            }
            return jsonToolResult(result);
        }
    );

    // ---------------------------------------------------------------------------
    // Tool: get_component_examples
    // ---------------------------------------------------------------------------
    server.tool(
        'get_component_examples',
        `Get working code examples for a Fundamental NGX component.
Returns TypeScript and HTML snippets from the documentation examples.
Use this when you need real usage patterns for a component.`,
        {
            name: z.string().describe('Component name or selector'),
            exampleName: z.string().optional().describe('Exact example name to return'),
            query: z.string().optional().describe('Text to match against an example name or description')
        },
        async ({ name, exampleName, query }) => {
            const component = findComponent(name, catalog);

            if (!component) {
                return jsonToolError(
                    `Component "${name}" not found. Use search_components to find available components.`
                );
            }

            if (!component.examples || component.examples.length === 0) {
                return jsonToolResult({
                    component: component.name,
                    selector: component.selector,
                    docsUrl: resolveDocsUrl(component),
                    availableExamples: [],
                    examples: [],
                    note: 'No examples found for this component. Check the docs site for usage guidance.'
                });
            }

            const selected = selectExample(component.examples, exampleName, query);

            return jsonToolResult({
                component: component.name,
                selector: component.selector,
                docsUrl: resolveDocsUrl(component),
                availableExamples: component.examples.map((example) => example.name),
                examples: selected ? [selected] : [],
                ...(!selected ? { note: 'No example matched the requested selector.' } : {})
            });
        }
    );

    // ---------------------------------------------------------------------------
    // Tool: get_usage_guide
    // ---------------------------------------------------------------------------
    server.tool(
        'get_usage_guide',
        `Get a practical usage guide for a Fundamental NGX component.
Returns the correct import path, a minimal template snippet showing proper selector usage,
required inputs that must be provided, and common pitfalls to avoid.
Use this as the first step when adding a new component to an Angular template.
Use "setup" or "installation" as the component name to get the complete project setup guide
(angular.json configuration, ThemingService wiring, and ng add instructions).
Use "ui5" or "ui5-webcomponents" to get the UI5 package setup guide (correct package name,
peer dependencies, import paths).
Use "i18n" or "FdTranslatePipe" to get the translation guide (FD_LANGUAGE_SIGNAL, fdTranslate pipe,
patchLanguage, runtime language switching).
Use "migrate-from-ui5-webcomponents-ngx" to get the migration guide from the deprecated
@ui5/webcomponents-ngx package (camelCase inputs, ValueState renames, ThemingService bridge,
additionalText replacing status).
Use "ui5-theming" to get the complete 4-step recipe for making UI5 Web Components use the
correct theme (setTheme() before bootstrapApplication, Assets.js, AllIcons.js, provideRouter([]),
and the adoptedStyleSheets root cause explanation).`,
        {
            name: z
                .string()
                .describe(
                    'Component name or selector. Examples: "fd-button", "fdp-table", "ui5-input", "setup", "ui5", "i18n", "FdTranslatePipe", "migrate-from-ui5-webcomponents-ngx", "ui5-theming"'
                )
        },
        async ({ name }) => {
            const lowerComponent = name.toLowerCase().replace(/\s+/g, '-');
            const curatedGuide = USAGE_GUIDES[lowerComponent];
            if (curatedGuide) {
                // Curated guides carry no selector or docsUrl of their own. Attach the docs
                // link of the component they describe so the answer can cite it. Look up the
                // `fd-` selector only: a bare name such as "dialog" would also match UI5
                // components, and non-component guides ("setup", "i18n") must get no link.
                const guideSelector = /^(?:fdp|fdb|fdk|fd|cx|ui5)-/.test(lowerComponent)
                    ? lowerComponent
                    : `fd-${lowerComponent}`;
                const guideComponent = findComponent(guideSelector, catalog);
                return jsonToolResult({
                    ...toConciseUsageGuide(curatedGuide),
                    ...(guideComponent
                        ? { selector: guideComponent.selector, docsUrl: resolveDocsUrl(guideComponent) }
                        : {})
                });
            }

            const found = findComponent(name, catalog);

            if (!found) {
                return jsonToolError(
                    `Component "${name}" not found. Use search_components to find available components.`
                );
            }

            const importPath = deriveImportPath(found);
            const templateUsage = buildTemplate(found);
            const pitfalls = buildPitfalls(found, importPath);
            const requiredInputs = found.inputs.filter((i) => i.required && !i.defaultValue);
            const result: Record<string, unknown> = {
                component: found.name,
                selector: found.selector,
                library: found.library,
                importPath,
                selectorType: getSelectorType(found.selector),
                templateUsage,
                requiredInputs: requiredInputs.map((i) => ({ name: i.name, type: i.type, description: i.description })),
                pitfalls,
                docsUrl: resolveDocsUrl(found)
            };

            if (found.deprecated) {
                result.deprecated = found.deprecated;
            }

            return jsonToolResult(result);
        }
    );

    // ---------------------------------------------------------------------------
    // Tool: compare_components
    // ---------------------------------------------------------------------------
    server.tool(
        'compare_components',
        `Compare two Fundamental NGX components side by side.
Returns shared and unique inputs, outputs, slots, and methods.
Useful for choosing between core (fd-) and UI5 (ui5-) variants,
or comparing alternative components for the same use case.`,
        {
            component_a: z.string().describe('First component name or selector (e.g., "fd-button")'),
            component_b: z.string().describe('Second component name or selector (e.g., "ui5-button")')
        },
        async ({ component_a, component_b }) => {
            const compA = findComponent(component_a, catalog);
            const compB = findComponent(component_b, catalog);

            if (!compA || !compB) {
                const missing = [...(!compA ? [component_a] : []), ...(!compB ? [component_b] : [])];
                return jsonToolError(
                    `Component(s) not found: ${missing.map((m) => `"${m}"`).join(', ')}. Use search_components to find available components.`
                );
            }

            // Compare inputs by name
            const inputNamesA = new Set(compA.inputs.map((i) => i.name));
            const inputNamesB = new Set(compB.inputs.map((i) => i.name));

            const sharedInputs = compA.inputs
                .filter((i) => inputNamesB.has(i.name))
                .map((i) => {
                    const bInput = compB.inputs.find((bi) => bi.name === i.name)!;
                    return {
                        name: i.name,
                        typeA: i.type,
                        typeB: bInput.type,
                        defaultA: i.defaultValue,
                        defaultB: bInput.defaultValue
                    };
                });
            const onlyInA_inputs = compA.inputs
                .filter((i) => !inputNamesB.has(i.name))
                .map((i) => ({ name: i.name, type: i.type, defaultValue: i.defaultValue }));
            const onlyInB_inputs = compB.inputs
                .filter((i) => !inputNamesA.has(i.name))
                .map((i) => ({ name: i.name, type: i.type, defaultValue: i.defaultValue }));

            // Compare outputs by name
            const outputNamesA = new Set(compA.outputs.map((o) => o.name));
            const outputNamesB = new Set(compB.outputs.map((o) => o.name));

            const sharedOutputs = compA.outputs
                .filter((o) => outputNamesB.has(o.name))
                .map((o) => {
                    const bOutput = compB.outputs.find((bo) => bo.name === o.name)!;
                    return { name: o.name, typeA: o.type, typeB: bOutput.type };
                });
            const onlyInA_outputs = compA.outputs
                .filter((o) => !outputNamesB.has(o.name))
                .map((o) => ({ name: o.name, type: o.type }));
            const onlyInB_outputs = compB.outputs
                .filter((o) => !outputNamesA.has(o.name))
                .map((o) => ({ name: o.name, type: o.type }));

            // Build summary
            const summaryParts: string[] = [];
            summaryParts.push(
                `${compA.selector} is from ${compA.library}; ${compB.selector} is from ${compB.library}.`
            );
            summaryParts.push(
                `Inputs: ${compA.inputs.length} vs ${compB.inputs.length} (${sharedInputs.length} shared).`
            );
            summaryParts.push(
                `Outputs: ${compA.outputs.length} vs ${compB.outputs.length} (${sharedOutputs.length} shared).`
            );

            if (compA.slots.length > 0 || compB.slots.length > 0) {
                const slotsA = compA.slots.map((s) => s.name).join(', ') || 'none';
                const slotsB = compB.slots.map((s) => s.name).join(', ') || 'none';
                summaryParts.push(`Slots: ${compA.selector} [${slotsA}], ${compB.selector} [${slotsB}].`);
            }

            if (compA.deprecated) {
                summaryParts.push(`${compA.selector} is deprecated: ${compA.deprecated}`);
            }
            if (compB.deprecated) {
                summaryParts.push(`${compB.selector} is deprecated: ${compB.deprecated}`);
            }

            // Find alternatives from UI_PATTERNS
            const alternatives = findAlternatives(compA.selector, compB.selector);

            const result = {
                componentA: {
                    name: compA.name,
                    selector: compA.selector,
                    library: compA.library,
                    category: compA.category,
                    description: truncate(compA.description, 200)
                },
                componentB: {
                    name: compB.name,
                    selector: compB.selector,
                    library: compB.library,
                    category: compB.category,
                    description: truncate(compB.description, 200)
                },
                comparison: {
                    sharedInputs,
                    onlyInA: onlyInA_inputs,
                    onlyInB: onlyInB_inputs,
                    sharedOutputs,
                    onlyOutputsInA: onlyInA_outputs,
                    onlyOutputsInB: onlyInB_outputs,
                    slotsA: compA.slots.map((s) => ({ name: s.name, description: truncate(s.description, 80) })),
                    slotsB: compB.slots.map((s) => ({ name: s.name, description: truncate(s.description, 80) })),
                    methodsA: compA.methods.map((m) => m.name),
                    methodsB: compB.methods.map((m) => m.name),
                    summary: summaryParts.join(' ')
                },
                alternatives
            };

            return jsonToolResult(result);
        }
    );

    // ---------------------------------------------------------------------------
    // Tool: get_setup_guide
    // ---------------------------------------------------------------------------
    server.tool(
        'get_setup_guide',
        `Get a complete Angular project setup guide for @fundamental-ngx.
Returns the full theming dependency chain, the exact angular.json styles array in load order,
font fix steps for the esbuild application builder, and known issues with fixes.

Use this tool when:
- Setting up a new Angular project with @fundamental-ngx/core
- Diagnosing unstyled components, missing CSS variables, or empty-square icons
- Adding @fundamental-ngx/ui5-webcomponents to an existing project

Pass "core" for a project using only @fundamental-ngx/core.
Pass "core+ui5" or "ui5" for a project that also uses @fundamental-ngx/ui5-webcomponents.`,
        {
            packages: z
                .enum(['core', 'core+ui5', 'ui5'])
                .describe(
                    'Which packages are being set up. ' +
                        '"core" — @fundamental-ngx/core only. ' +
                        '"core+ui5" (or the alias "ui5") — @fundamental-ngx/core plus @fundamental-ngx/ui5-webcomponents.'
                )
        },
        async ({ packages }) => {
            const guide: SetupGuide | undefined = SETUP_GUIDES[packages];

            if (!guide) {
                return jsonToolError(
                    `No setup guide found for "${packages}". Valid options: "core", "core+ui5", "ui5".`
                );
            }

            return jsonToolResult(guide);
        }
    );

    // ---------------------------------------------------------------------------
    // Resource: component catalog
    // ---------------------------------------------------------------------------
    if (includeCatalogResource) {
        server.resource('component-catalog', 'fundamental-ngx://components/catalog', async (uri) => ({
            contents: [
                {
                    uri: uri.href,
                    mimeType: 'application/json',
                    text: JSON.stringify(catalog, null, 2)
                }
            ]
        }));
    }

    return server;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonToolResult(payload: unknown): {
    content: [{ type: 'text'; text: string }];
    isError?: boolean;
} {
    const text = JSON.stringify(payload);
    if (new TextEncoder().encode(text).byteLength <= MAX_TOOL_RESULT_BYTES) {
        return { content: [{ type: 'text', text }] };
    }

    return jsonToolError('The requested result exceeds the 64 KB tool-result limit. Narrow the request and try again.');
}

function jsonToolError(message: string): { content: [{ type: 'text'; text: string }]; isError: true } {
    return {
        content: [{ type: 'text', text: JSON.stringify({ error: message }) }],
        isError: true
    };
}

function selectExample(
    examples: NonNullable<ComponentMetadata['examples']>,
    exampleName?: string,
    query?: string
): NonNullable<ComponentMetadata['examples']>[number] | undefined {
    if (exampleName) {
        const normalizedName = exampleName.toLowerCase();
        return examples.find((example) => example.name.toLowerCase() === normalizedName);
    }

    if (query) {
        const normalizedQuery = normalizeSearchText(query);
        return examples.find((example) =>
            normalizeSearchText(`${example.name} ${example.description}`).includes(normalizedQuery)
        );
    }

    return examples[0];
}

function normalizeSearchText(value: string): string {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function toConciseUsageGuide(guide: (typeof USAGE_GUIDES)[string]): Record<string, unknown> {
    const { compositionPattern: _compositionPattern, decisionTree, ...summary } = guide;

    return {
        ...summary,
        decisionTree: decisionTree.map((node) => ({
            question: node.question,
            options: node.options.map(({ answer, recommendation }) => ({ answer, recommendation }))
        }))
    };
}

function getSearchTerms(query: string): string[] {
    const selectorReferences = query.match(SELECTOR_REFERENCE_PATTERN) ?? [];
    if (selectorReferences.length > 0) {
        return [
            ...new Set(
                selectorReferences.flatMap((selector) => [
                    selector,
                    ...selector
                        .split('-')
                        .slice(1)
                        .filter((word) => word.length > 2)
                ])
            )
        ];
    }

    const meaningfulWords = query
        .split(/[^a-z0-9-]+/)
        .filter((word) => word.length > 2 && !SEARCH_STOP_WORDS.has(word));
    return meaningfulWords.length > 0 ? meaningfulWords : [query];
}

function findComponent(nameOrSelector: string, catalog: ComponentCatalog): ComponentMetadata | undefined {
    const lower = nameOrSelector.toLowerCase();

    // Exact match on selector
    const bySelector = catalog.components.find((c) => c.selector.toLowerCase() === lower);
    if (bySelector) {
        return bySelector;
    }

    // Exact match on name
    const byName = catalog.components.find((c) => c.name.toLowerCase() === lower);
    if (byName) {
        return byName;
    }

    // Partial match on selector or name — rank by score to avoid compound
    // directives beating the primary component when selectors share a substring.
    // Selector matching requires a dash-boundary: "fd-input" must NOT match
    // "fd-input-group" because the query is a prefix segment of a longer name.
    const partialMatches = catalog.components.filter(
        (c) => selectorHasBoundaryMatch(c.selector.toLowerCase(), lower) || c.name.toLowerCase().includes(lower)
    );
    if (partialMatches.length > 0) {
        return partialMatches.sort((a, b) => scoreMatch(b, lower) - scoreMatch(a, lower))[0];
    }

    return undefined;
}

/**
 * Returns true if `query` appears in `selector` and is NOT immediately followed
 * by a dash. A trailing dash would mean the query is merely a prefix segment of
 * a longer compound name (e.g. "fd-input" in "fd-input-group"), which should not
 * count as a match.
 */
function selectorHasBoundaryMatch(selector: string, query: string): boolean {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped + '(?!-)').test(selector);
}

/**
 * Returns true when a type string is a plain Signal or WritableSignal wrapper
 * (e.g. "Signal<boolean>", "WritableSignal<number>").
 * These are internal state properties exposed by TypeDoc, not bindable @Input() members.
 */
function isSignalWrapperType(type: string | undefined): boolean {
    return !!type && /^(Writable)?Signal</.test(type);
}

// Split a value into lowercase word tokens, honoring camelCase and any
// non-alphanumeric separator (dashes, commas, brackets, spaces). Used for
// whole-word matching so a filler term like "for" cannot substring-match "form".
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

// When `wholeWord` is true, partial-field matches require a full token match
// instead of a raw substring. This is used for multi-word natural-language
// queries, where each term is scored independently and substring collisions
// (e.g. "for" inside "form") would otherwise poison the ranking.
function scoreMatch(component: ComponentMetadata, query: string, wholeWord = false): number {
    let score = 0;
    const matchField = (field: string): boolean =>
        wholeWord ? containsWord(field, query) : field.toLowerCase().includes(query);

    if (component.selector.toLowerCase() === query) {
        score += 100;
    } else if (matchField(component.selector)) {
        score += 50;
        if (!wholeWord) {
            // Prefer selectors where the query covers most of the primary part.
            // Avoids picking compound directives (e.g. [fd-button][fdbNestedButton])
            // over the primary component (e.g. button[fd-button], a[fd-button]).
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

    // Search in input/output names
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

const GENERIC_DOCS_URL = 'https://sap.github.io/fundamental-ngx';
const DOCS_PREFIXES = 'fdp|fdb|fdk|fdx|fd|cx|ui5';
const DOCS_DASHED_SELECTOR_PATTERN = new RegExp(`\\b(?:${DOCS_PREFIXES})-[a-z0-9-]+`, 'g');
const DOCS_CAMEL_SELECTOR_PATTERN = new RegExp(`\\b(?:${DOCS_PREFIXES})[A-Z][A-Za-z0-9]*`, 'g');
// Directive families whose selectors do not share their docs page's slug verbatim.
const DOCS_SLUG_ALIASES: Record<string, string> = {
    tab: 'tabs',
    'side-nav': 'side-navigation',
    settings: 'settings-dialog'
};
const DOCS_PREFIX_STRIP_PATTERN = new RegExp(`^(?:${DOCS_PREFIXES})-`);

// Resolve a component's documentation URL by mapping it to the curated docs route
// for its library. The catalog does not carry docsUrl, and docs pages group related
// components (e.g. fd-notification-footer-content lives on the `notification` page),
// so we match the component's selector to the longest route slug it falls under.
// Falls back to the generic docs site when no confident match exists.
export function resolveDocsUrl(component: ComponentMetadata): string {
    const library = component.library.replace('@fundamental-ngx/', '');
    const slugs = DOCS_ROUTE_SLUGS[library];
    if (!slugs) {
        return GENERIC_DOCS_URL;
    }
    // A selector may list several forms ("[fdNestedList], [fd-nested-list]") or only a
    // camelCase attribute ("[fdAvatarGroupItem]"), so normalise every form to its dasherized
    // spelling and keep the longest slug any of them falls under.
    const dasherizedTokens = [
        ...(component.selector.match(DOCS_DASHED_SELECTOR_PATTERN) ?? []),
        ...(component.selector.match(DOCS_CAMEL_SELECTOR_PATTERN) ?? []).map((token) =>
            token.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
        )
    ];
    let best = '';
    for (const token of dasherizedTokens) {
        let stripped = token.replace(DOCS_PREFIX_STRIP_PATTERN, '');
        for (const [family, target] of Object.entries(DOCS_SLUG_ALIASES)) {
            if ((stripped === family || stripped.startsWith(family + '-')) && slugs.includes(target)) {
                stripped = target + stripped.slice(family.length);
                break;
            }
        }
        for (const slug of slugs) {
            if ((stripped === slug || stripped.startsWith(slug + '-')) && slug.length > best.length) {
                best = slug;
            }
        }
    }
    return best ? `${GENERIC_DOCS_URL}/#/${library}/${best}` : GENERIC_DOCS_URL;
}

function truncate(text: string, maxLength: number): string {
    if (!text) {
        return '';
    }
    // Take only the first line/paragraph for summaries
    const firstLine = text.split('\n')[0];
    if (firstLine.length <= maxLength) {
        return firstLine;
    }
    return firstLine.slice(0, maxLength - 3) + '...';
}

/** Find alternative components from UI_PATTERNS that share a category with either selector. */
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
// UI Pattern recommendations
// ---------------------------------------------------------------------------
const UI_PATTERNS: Record<string, string[]> = {
    'table|data table|grid': ['fd-table', 'fdp-table', 'ui5-table'],
    // login/register are common form-building queries; replaced non-existent fd-form and fd-radio with real selectors
    'form|input form|login|register|registration': [
        'fd-form-group',
        'fd-form-item',
        'fd-form-label',
        'fd-form-control',
        'fd-input-group',
        'fd-checkbox',
        'fd-radio-button',
        'fd-select',
        'fd-switch'
    ],
    'dialog|modal|popup': ['fd-dialog', 'ui5-dialog', 'fd-message-box'],
    'date|calendar|date picker': ['fd-date-picker', 'fd-calendar', 'ui5-date-picker', 'ui5-calendar'],
    // fd-side-navigation is deprecated — use fd-vertical-navigation
    'navigation|nav|sidebar': ['fd-vertical-navigation', 'ui5-side-navigation'],
    // fd-button does not exist as an element selector; real selector is button[fd-button], a[fd-button]
    'button|action': [
        'button[fd-button], a[fd-button]',
        'fdp-button',
        'ui5-button',
        'fd-split-button',
        'fd-segmented-button'
    ],
    'list|items': ['fd-list', 'ui5-list', 'fd-grid-list'],
    'menu|dropdown': ['fd-menu', 'fd-popover', 'ui5-menu'],
    'tabs|tab': ['fd-tabs', 'ui5-tab-container'],
    'wizard|stepper|step': ['fd-wizard', 'ui5-wizard'],
    'card|tile': ['fd-card', 'fd-tile', 'ui5-card'],
    'tree|hierarchy': ['fd-tree', 'ui5-tree'],
    'upload|file': ['fd-file-uploader', 'ui5-file-uploader', 'fd-upload-collection'],
    'search|filter': ['fdb-search-field', 'fdp-search-field', 'fdp-smart-filter-bar'],
    'toolbar|header bar': ['fd-toolbar', 'fd-bar', 'ui5-toolbar'],
    'notification|alert|message': ['fd-message-strip', 'fd-message-toast', 'fd-notification', 'ui5-notification-list'],
    'avatar|user|profile': ['fd-avatar', 'fd-avatar-group', 'ui5-avatar'],
    'pagination|paging': ['fd-pagination'],
    'master detail|split|column': ['fd-flexible-column-layout', 'ui5-flexible-column-layout'],
    breadcrumb: ['fd-breadcrumb', 'ui5-breadcrumbs'],
    'progress|loading|busy': ['fd-busy-indicator', 'fd-progress-indicator', 'ui5-busy-indicator'],
    'timeline|feed': ['fd-timeline', 'fd-feed-list-item', 'ui5-timeline'],
    'approval|workflow': ['fdp-approval-flow'],
    'shell|app header': ['fdb-tool-header', 'ui5-shell-bar'],
    'slider|range': ['fd-slider', 'fdp-slider', 'ui5-slider', 'ui5-range-slider'],
    'token|tag|chip': ['fd-token', 'ui5-token', 'ui5-tag'],
    'combobox|autocomplete': ['fd-combobox', 'fd-multi-combobox', 'ui5-combo-box', 'ui5-multi-combo-box'],
    'rating|star': ['fd-rating-indicator', 'ui5-rating-indicator'],
    'icon|symbol': ['fd-icon', 'ui5-icon'],
    'skeleton|placeholder': ['fd-skeleton'],
    'panel|section': ['fd-panel', 'fd-layout-panel', 'ui5-panel'],
    'dynamic page|object page': ['fd-dynamic-page', 'fdp-dynamic-page', 'ui5-dynamic-page'],
    'splitter|resizable': ['fdb-splitter'],
    'ai|artificial intelligence|prompt': [
        'ui5-ai-button',
        'ui5-ai-prompt-input',
        'ui5-ai-text-area',
        'ui5-ai-writing-assistant'
    ]
};
