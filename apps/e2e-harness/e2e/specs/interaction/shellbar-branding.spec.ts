import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../fixtures/base.fixture';

const sourceExamples = [
    ['__e2e/shellbar/basic', 'fd-shellbar-basic-example'],
    ['core/shellbar/context-area-events', 'fd-shellbar-context-area-events-example'],
    ['core/shellbar/context-area-overflow', 'fd-shellbar-context-area-overflow-example'],
    ['core/shellbar/dual-context-area', 'fd-shellbar-dual-context-area-example'],
    ['__e2e/shellbar/branding-context', 'fd-shellbar-branding-context-area-example'],
    ['__e2e/shellbar/growing-groups', 'fd-shellbar-growing-group-example'],
    ['__e2e/shellbar/collapsible', 'fd-shellbar-collapsible-example'],
    ['__e2e/shellbar/complex-search', 'fd-shellbar-complex-search-results-example'],
    ['__e2e/shellbar/responsive', 'fd-shellbar-responsive-example']
] as const;

type BrowserReceipts = {
    consoleErrors: string[];
    pageErrors: string[];
};

type NativeTraversalKey = 'Tab' | 'Shift+Tab' | 'Alt+Tab' | 'Alt+Shift+Tab';

type FocusReceipt = {
    tag: string | null;
    id: string | null;
    testId: string | null;
    ariaLabel: string | null;
    role: string | null;
    tabindex: string | null;
    text: string | null;
    connected: boolean;
    visible: boolean;
    inert: boolean;
    rect: DOMRect | null;
    ancestors: { tag: string; inert: boolean; hidden: boolean; display: string; visibility: string }[];
};

type FocusTraversalReceipt = {
    key: NativeTraversalKey;
    origin: FocusReceipt;
    target: FocusReceipt;
    steps: FocusReceipt[];
    reached: boolean;
};

type F5Mode = 'callback' | 'router' | 'teardown';
type F5Method = 'pointer' | 'Enter' | 'Space' | 'none';

type F5TraceEvent = Record<string, unknown> & {
    seq: number;
    kind: string;
    value?: boolean;
    key?: string;
    event?: string;
    fixtureConnected?: boolean;
    menuConnected?: boolean;
};

type F5Trace = {
    schema: string;
    observer: string;
    mode: F5Mode;
    method: F5Method;
    initialOpen: boolean;
    cleaned: boolean;
    events: F5TraceEvent[];
};

async function attachJson(info: TestInfo, name: string, value: unknown): Promise<void> {
    await info.attach(name + '.json', { body: JSON.stringify(value, null, 2), contentType: 'application/json' });
}

async function attachSurface(page: Page, info: TestInfo, name: string, surface: Locator): Promise<void> {
    await attachJson(
        info,
        name + '-geometry',
        await surface.evaluate((element) => {
            const shellbar = element.querySelector('.fd-shellbar') as HTMLElement | null;
            const branding = element.querySelector('.fd-shellbar__branding') as HTMLElement | null;
            return {
                viewport: { width: innerWidth, height: innerHeight },
                shellbar: shellbar?.getBoundingClientRect().toJSON(),
                branding: branding?.getBoundingClientRect().toJSON(),
                brandingDisplay: branding ? getComputedStyle(branding).display : null,
                hiddenMembers: Array.from(element.querySelectorAll('fd-shellbar-action')).map((member) => ({
                    label: member.getAttribute('label'),
                    display: getComputedStyle(member).display,
                    visible: (member as HTMLElement).checkVisibility()
                }))
            };
        })
    );
    await info.attach(name + '.png', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

async function visitBranding(page: Page, receipts: BrowserReceipts): Promise<void> {
    page.on('console', (message) => {
        if (message.type() === 'error') {
            receipts.consoleErrors.push(message.text());
        }
    });
    page.on('pageerror', (error) => receipts.pageErrors.push(error.message));
    await loadBranding(page);
}

async function loadBranding(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/__e2e/shellbar/branding', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('shellbar-branding-fixture')).toBeVisible();
}

async function setLayout(page: Page, surface: Locator, control: 'wide' | 'narrow' | 'narrow-router'): Promise<void> {
    await page.getByTestId(control).click();
    const expectedWidth = control === 'wide' ? 1200 : control === 'narrow-router' ? 120 : 320;
    await expect
        .poll(() => surface.evaluate((element) => Math.round(element.getBoundingClientRect().width)))
        .toBe(expectedWidth);
    const branding = surface.locator('.fd-shellbar__branding');
    const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
    if (control === 'wide') {
        await expect(branding).toBeVisible();
    } else {
        await expect(trigger).toBeVisible();
        await expect(branding).toBeHidden();
        await expect
            .poll(() =>
                surface
                    .locator('fd-shellbar-action')
                    .evaluateAll((actions) => actions.map((action) => (action as HTMLElement).checkVisibility()))
            )
            .toEqual([false, false]);
    }
    await surface.evaluate(
        (element, expected) =>
            new Promise<void>((resolve) => {
                let previous = '';
                let stableFrames = 0;
                const sample = (): void => {
                    const brandingElement = element.querySelector('.fd-shellbar__branding') as HTMLElement | null;
                    const triggerElement = element.querySelector(
                        'fd-shellbar-actions-mobile button[aria-label="Additional Options"]'
                    ) as HTMLElement | null;
                    const current = JSON.stringify({
                        width: Math.round(element.getBoundingClientRect().width),
                        branding: brandingElement?.getBoundingClientRect().toJSON(),
                        brandingDisplay: brandingElement ? getComputedStyle(brandingElement).display : null,
                        trigger: triggerElement?.getBoundingClientRect().toJSON(),
                        triggerConnected: triggerElement?.isConnected ?? false,
                        expected
                    });
                    stableFrames = current === previous ? stableFrames + 1 : 0;
                    previous = current;
                    if (stableFrames >= 2) {
                        resolve();
                    } else {
                        requestAnimationFrame(sample);
                    }
                };
                requestAnimationFrame(sample);
            }),
        expectedWidth
    );
}

async function overflowRow(
    page: Page,
    surface: Locator,
    name: string,
    narrowControl: 'narrow' | 'narrow-router' = 'narrow'
): Promise<Locator> {
    await setLayout(page, surface, narrowControl);
    const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await trigger.click();
    const row = page.getByRole('menuitem', { name, exact: true });
    await expect(row).toBeVisible();
    return row;
}

async function openSettledOverflowRow(page: Page, surface: Locator, name: string): Promise<Locator> {
    const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await trigger.click();
    const row = page.getByRole('menuitem', { name, exact: true });
    await expect(row).toBeVisible();
    await expect(row).toBeFocused();
    return row;
}

async function operationCount(page: Page, testId: string): Promise<number> {
    return Number(await page.getByTestId(testId).textContent());
}

async function navigationEndCount(page: Page): Promise<number> {
    return Number(await page.locator('body').getAttribute('data-shellbar-branding-navigation-ends'));
}

async function bodyCallbackCount(page: Page): Promise<number> {
    return Number(await page.locator('body').getAttribute('data-shellbar-branding-callback-operations'));
}

async function elementReceipt(element: Locator): Promise<FocusReceipt> {
    return element.evaluate((node: HTMLElement) => {
        const rect = node.getBoundingClientRect();
        const ancestors: FocusReceipt['ancestors'] = [];
        let ancestor: HTMLElement | null = node;
        while (ancestor) {
            const style = getComputedStyle(ancestor);
            ancestors.push({
                tag: ancestor.tagName,
                inert: ancestor.inert,
                hidden: ancestor.hidden,
                display: style.display,
                visibility: style.visibility
            });
            ancestor = ancestor.parentElement;
        }
        return {
            tag: node.tagName,
            id: node.id || null,
            testId: node.dataset.testid ?? null,
            ariaLabel: node.getAttribute('aria-label'),
            role: node.getAttribute('role'),
            tabindex: node.getAttribute('tabindex'),
            text: node.textContent?.trim() ?? null,
            connected: node.isConnected,
            visible: node.checkVisibility(),
            inert: node.inert,
            rect: rect.toJSON(),
            ancestors
        };
    });
}

async function activeElementReceipt(page: Page): Promise<FocusReceipt> {
    return page.evaluate(() => {
        const node = document.activeElement as HTMLElement;
        const rect = node.getBoundingClientRect();
        const ancestors: FocusReceipt['ancestors'] = [];
        let ancestor: HTMLElement | null = node;
        while (ancestor) {
            const style = getComputedStyle(ancestor);
            ancestors.push({
                tag: ancestor.tagName,
                inert: ancestor.inert,
                hidden: ancestor.hidden,
                display: style.display,
                visibility: style.visibility
            });
            ancestor = ancestor.parentElement;
        }
        return {
            tag: node.tagName,
            id: node.id || null,
            testId: node.dataset.testid ?? null,
            ariaLabel: node.getAttribute('aria-label'),
            role: node.getAttribute('role'),
            tabindex: node.getAttribute('tabindex'),
            text: node.textContent?.trim() ?? null,
            connected: node.isConnected,
            visible: node.checkVisibility(),
            inert: node.inert,
            rect: rect.toJSON(),
            ancestors
        };
    });
}

function nativeTraversalKeys(browserName: string): { forward: NativeTraversalKey; backward: NativeTraversalKey } {
    const macWebKit = process.platform === 'darwin' && browserName === 'webkit';
    return {
        forward: macWebKit ? 'Alt+Tab' : 'Tab',
        backward: macWebKit ? 'Alt+Shift+Tab' : 'Shift+Tab'
    };
}

async function tabTo(
    page: Page,
    target: Locator,
    key: NativeTraversalKey,
    info: TestInfo,
    label: string,
    limit = 12
): Promise<FocusTraversalReceipt> {
    const receipt: FocusTraversalReceipt = {
        key,
        origin: await activeElementReceipt(page),
        target: await elementReceipt(target),
        steps: [],
        reached: false
    };
    try {
        for (let index = 0; index < limit; index++) {
            await page.keyboard.press(key);
            receipt.steps.push(await activeElementReceipt(page));
            if (await target.evaluate((element) => element === document.activeElement)) {
                receipt.reached = true;
                return receipt;
            }
        }
        throw new Error('Native ' + key + ' traversal did not reach the requested target');
    } finally {
        await attachJson(info, label + '-focus-trace', receipt);
    }
}

async function pressAndTrace(
    page: Page,
    key: NativeTraversalKey,
    info: TestInfo,
    label: string
): Promise<FocusTraversalReceipt> {
    const receipt: FocusTraversalReceipt = {
        key,
        origin: await activeElementReceipt(page),
        target: await activeElementReceipt(page),
        steps: [],
        reached: false
    };
    try {
        await page.keyboard.press(key);
        const destination = await activeElementReceipt(page);
        receipt.target = destination;
        receipt.steps.push(destination);
        receipt.reached = true;
        return receipt;
    } finally {
        await attachJson(info, label + '-focus-trace', receipt);
    }
}

function attributableConsoleErrors(errors: string[]): string[] {
    return errors.filter(
        (message) => !message.includes('Failed to load resource: the server responded with a status of 404')
    );
}

async function attachAndAssertReceipts(info: TestInfo, name: string, receipts: BrowserReceipts): Promise<void> {
    await attachJson(info, name + '-console-pageerror', receipts);
    expect(attributableConsoleErrors(receipts.consoleErrors)).toEqual([]);
    expect(receipts.pageErrors).toEqual([]);
}

async function assertActiveMenuAxe(page: Page, info: TestInfo, name: string): Promise<void> {
    const menu = page.locator('.fd-shellbar-actions-mobile__menu:visible');
    await expect(menu).toHaveCount(1);
    const axe = await new AxeBuilder({ page })
        .include('.fd-shellbar-actions-mobile__menu')
        .withRules(['aria-prohibited-attr', 'aria-allowed-attr'])
        .analyze();
    await attachJson(info, name + '-active-menu-axe', axe);
    expect(axe.violations).toEqual([]);
}

async function invokeF5Control(page: Page, testId: string): Promise<void> {
    await page.getByTestId(testId).evaluate((control: HTMLButtonElement) => control.click());
}

async function readF5Trace(page: Page): Promise<F5Trace> {
    const value = await page.locator('body').getAttribute('data-shellbar-branding-f5-trace');
    if (!value) {
        throw new Error('F5 fixture trace is missing');
    }
    return JSON.parse(value) as F5Trace;
}

async function armF5Observer(page: Page, mode: F5Mode, method: F5Method): Promise<void> {
    const suffix = mode === 'teardown' ? 'teardown' : `${mode}-${method.toLowerCase()}`;
    await invokeF5Control(page, 'f5-arm-' + suffix);
    const trace = await readF5Trace(page);
    expect(trace).toEqual(
        expect.objectContaining({
            schema: 'sb014018-f5-v1',
            observer: 'MenuComponent.isOpen.subscribe',
            mode,
            method,
            initialOpen: false,
            cleaned: false
        })
    );
    expect(trace.events.map((event) => event.kind)).toEqual(['armed']);
}

async function expectF5Opening(page: Page): Promise<void> {
    await expect
        .poll(async () => (await readF5Trace(page)).events.filter((event) => event.kind === 'model-output'))
        .toEqual([expect.objectContaining({ value: true, fixtureConnected: true, menuConnected: true })]);
}

async function finishF5Observer(page: Page): Promise<F5Trace> {
    if (await page.getByTestId('shellbar-branding-fixture').isVisible()) {
        await invokeF5Control(page, 'f5-finish');
    }
    await expect.poll(async () => (await readF5Trace(page)).cleaned).toBe(true);
    return readF5Trace(page);
}

function expectF5ActivationTrace(trace: F5Trace, mode: Exclude<F5Mode, 'teardown'>, method: F5Method): void {
    expect(trace).toEqual(
        expect.objectContaining({
            schema: 'sb014018-f5-v1',
            observer: 'MenuComponent.isOpen.subscribe',
            mode,
            method,
            initialOpen: false,
            cleaned: true
        })
    );
    expect(trace.events.map((event) => event.seq)).toEqual(trace.events.map((_, index) => index + 1));
    const armed = trace.events.filter((event) => event.kind === 'armed');
    const opened = trace.events.filter((event) => event.kind === 'model-output' && event.value === true);
    const closed = trace.events.filter((event) => event.kind === 'model-output' && event.value === false);
    const source = trace.events.filter((event) => event.kind === 'source-operation');
    const destroyed = trace.events.filter((event) => event.kind === 'fixture-destroy');
    expect(armed).toHaveLength(1);
    expect(opened).toHaveLength(1);
    expect(closed).toHaveLength(1);
    expect(source).toHaveLength(1);
    expect(opened[0]).toEqual(expect.objectContaining({ fixtureConnected: true, menuConnected: true }));
    expect(closed[0]).toEqual(expect.objectContaining({ fixtureConnected: true, menuConnected: true }));
    expect(armed[0].seq).toBeLessThan(opened[0].seq);
    expect(opened[0].seq).toBeLessThan(source[0].seq);
    expect(source[0].seq).toBeLessThan(closed[0].seq);
    expect(destroyed.every((event) => event.seq > closed[0].seq)).toBe(true);

    if (mode === 'router') {
        const guards = trace.events.filter(
            (event) => event.kind === 'router-event' && event.event === 'GuardsCheckStart'
        );
        expect(guards).toHaveLength(1);
        expect(destroyed).toHaveLength(1);
        expect(closed[0].seq).toBeLessThan(guards[0].seq);
        expect(guards[0].seq).toBeLessThan(destroyed[0].seq);
    }

    if (method !== 'pointer') {
        const expectedKey = method === 'Space' ? ' ' : 'Enter';
        const down = trace.events.filter((event) => event.kind === 'key-down');
        const up = trace.events.filter((event) => event.kind === 'key-up');
        expect(down).toEqual([expect.objectContaining({ key: expectedKey })]);
        expect(up).toEqual([expect.objectContaining({ key: expectedKey })]);
        expect(opened[0].seq).toBeLessThan(down[0].seq);
        expect(down[0].seq).toBeLessThan(up[0].seq);
        expect(up[0].seq).toBeLessThan(source[0].seq);
    }
}

function expectF5TeardownTrace(trace: F5Trace): void {
    expect(trace).toEqual(
        expect.objectContaining({
            schema: 'sb014018-f5-v1',
            observer: 'MenuComponent.isOpen.subscribe',
            mode: 'teardown',
            method: 'none',
            initialOpen: false,
            cleaned: true
        })
    );
    expect(trace.events.map((event) => event.seq)).toEqual(trace.events.map((_, index) => index + 1));
    const opened = trace.events.filter((event) => event.kind === 'model-output' && event.value === true);
    const closed = trace.events.filter((event) => event.kind === 'model-output' && event.value === false);
    const source = trace.events.filter((event) => event.kind === 'source-operation');
    const away = trace.events.filter((event) => event.kind === 'browser-back-away');
    const beforeHistoryBack = trace.events.filter((event) => event.kind === 'before-history-back');
    const guards = trace.events.filter((event) => event.kind === 'router-event' && event.event === 'GuardsCheckStart');
    const destroyed = trace.events.filter((event) => event.kind === 'fixture-destroy');
    expect(opened).toHaveLength(1);
    expect(source).toEqual([]);
    expect(away).toHaveLength(1);
    expect(beforeHistoryBack).toEqual([
        expect.objectContaining({ menuOpen: true, fixtureConnected: true, menuConnected: true })
    ]);
    expect(guards).toHaveLength(1);
    expect(destroyed).toHaveLength(1);
    expect(opened[0].seq).toBeLessThan(away[0].seq);
    expect(away[0].seq).toBeLessThan(beforeHistoryBack[0].seq);
    expect(beforeHistoryBack[0].seq).toBeLessThan(guards[0].seq);
    expect(guards[0].seq).toBeLessThan(destroyed[0].seq);
    expect(closed.every((event) => event.seq > beforeHistoryBack[0].seq)).toBe(true);
}

async function bodyDatasetNumber(page: Page, name: string): Promise<number> {
    return Number(await page.locator('body').getAttribute('data-' + name));
}

test.describe('core/shellbar-branding source decorative logos', () => {
    for (const [route, selector] of sourceExamples) {
        test(
            'renders the existing source example ' + route + ' with decorative logo semantics',
            async ({ page }, info) => {
                const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
                page.on('console', (message) => {
                    if (message.type() === 'error') {
                        receipts.consoleErrors.push(message.text());
                    }
                });
                page.on('pageerror', (error) => receipts.pageErrors.push(error.message));
                await page.goto('/' + route, { waitUntil: 'domcontentloaded' });
                const example = page.locator(selector);
                await expect(example).toBeVisible();
                const branding = example.locator('.fd-shellbar__branding').first();
                const logo = branding.locator('.fd-shellbar__logo').first();
                await expect(logo).toBeVisible();
                await attachJson(info, 'source-identity', {
                    route,
                    selector,
                    logoClass: await logo.getAttribute('class'),
                    logoBox: await logo.boundingBox(),
                    brandingSnapshot: await branding.ariaSnapshot()
                });
                const axe = await new AxeBuilder({ page })
                    .include(selector + ' .fd-shellbar__branding')
                    .withRules(['aria-prohibited-attr', 'aria-allowed-attr'])
                    .analyze();
                await attachJson(info, 'source-branding-axe', axe);
                await attachJson(info, 'source-console-pageerror', receipts);
                await info.attach('source-branding.png', {
                    body: await example.screenshot(),
                    contentType: 'image/png'
                });
                expect(axe.violations).toEqual([]);
                expect(attributableConsoleErrors(receipts.consoleErrors)).toEqual([]);
                expect(receipts.pageErrors).toEqual([]);
                await expect(logo).toHaveAttribute('aria-hidden', 'true');
                await expect(logo).not.toHaveAttribute('aria-label');
            }
        );
    }
});

test.describe('core/shellbar-branding real overflow consumer', () => {
    test('keeps static branding visible and out of native traversal in Wide and Narrow', async ({
        page,
        browserName
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('noninteractive-shellbar');
        const branding = surface.locator('.fd-shellbar__branding');
        const logo = branding.locator('fd-shellbar-logo');
        const before = page.getByTestId('noninteractive-before');
        const after = page.getByTestId('noninteractive-after');
        const context = surface.getByText('Required informative context', { exact: true });
        const keys = nativeTraversalKeys(browserName);
        const navigationEnds = await navigationEndCount(page);
        const callbackOperations = await bodyCallbackCount(page);

        await expect(branding).not.toHaveAttribute('aria-label');
        await expect(branding).not.toHaveAttribute('role', 'link');
        await expect(branding).not.toHaveAttribute('tabindex', '0');
        await expect(branding).toContainText('Informative Product');
        await expect(logo).toBeVisible();
        await before.focus();
        const wideForward = await tabTo(page, after, keys.forward, info, 'static-wide-forward');
        expect(wideForward.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Required informative context',
            'Informative action one',
            'Informative action two',
            'After informative Shellbar'
        ]);
        const wideBackward = await tabTo(page, before, keys.backward, info, 'static-wide-backward');
        expect(wideBackward.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Informative action two',
            'Informative action one',
            'Required informative context',
            'Before informative Shellbar'
        ]);

        await setLayout(page, surface, 'narrow');
        const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
        await before.focus();
        const narrowForward = await tabTo(page, trigger, keys.forward, info, 'static-narrow-forward');
        expect(narrowForward.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Required informative context',
            'Additional Options'
        ]);
        await trigger.click();
        const action = page.getByRole('menuitem', { name: 'Informative action one', exact: true });
        await expect(action).toBeVisible();
        await expect(action).toBeFocused();
        await expect(page.getByRole('menuitem', { name: 'Informative Product Home', exact: true })).toHaveCount(0);
        const activeMenu = page.getByRole('menu').filter({ has: action });
        await expect(activeMenu).toContainText('Informative Product');
        await expect(activeMenu.locator('fd-shellbar-logo')).toBeVisible();
        await assertActiveMenuAxe(page, info, 'noninteractive-static');
        const narrowForwardClose = await pressAndTrace(page, keys.forward, info, 'static-narrow-forward-close');
        await expect(action).toBeHidden();
        await expect(after).toBeFocused();
        await after.focus();
        const narrowBackward = await tabTo(page, trigger, keys.backward, info, 'static-narrow-backward');
        await trigger.click();
        await expect(action).toBeVisible();
        await expect(action).toBeFocused();
        const narrowBackwardClose = await pressAndTrace(page, keys.backward, info, 'static-narrow-backward-close');
        await expect(action).toBeHidden();
        await expect(context).toBeFocused();
        expect(await navigationEndCount(page)).toBe(navigationEnds);
        expect(await bodyCallbackCount(page)).toBe(callbackOperations);
        await attachJson(info, 'static-native-traversal', {
            keys,
            wideForward,
            wideBackward,
            narrowForward,
            narrowForwardClose,
            narrowBackward,
            narrowBackwardClose
        });
        await attachAndAssertReceipts(info, 'noninteractive-static', receipts);
    });

    test('preserves a meaningful projected native logo link image listener and clone boundaries', async ({
        page
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('router-shellbar');
        const root = surface.locator('#router-logo-root');
        const link = surface.locator('#router-branding-origin');
        const image = surface.locator('#router-logo-image');
        const rootHandle = await root.elementHandle();
        const linkHandle = await link.elementHandle();
        const imageHandle = await image.elementHandle();
        await expect(root).toHaveAttribute('data-logo-root', 'original');
        await expect(link).toHaveAccessibleName('Router Product Home');
        await expect(link).toHaveAttribute('href', '/__e2e/shellbar/branding-home');
        await expect(link).toHaveAttribute('data-branding-origin', 'router');
        await expect(link).toHaveAttribute('data-listener-name', 'routerActivated:original');
        await expect(image).toHaveAttribute('alt', 'Router Product logo');
        await expect(image).toHaveAttribute('data-logo-control', 'image');

        const row = await overflowRow(page, surface, 'Router Product Home', 'narrow-router');
        const clone = row.locator('fd-shellbar-logo');
        await expect(clone).toHaveAttribute('aria-hidden', 'true');
        await expect(clone).toHaveAttribute('inert', '');
        await expect(clone.locator('[id]')).toHaveCount(0);
        await expect(clone).not.toHaveAttribute('id');
        await expect(clone.locator('a')).toHaveAttribute('href', '/__e2e/shellbar/branding-home');
        await expect(clone.locator('a')).toHaveAttribute('data-listener-name', 'routerActivated:original');
        await expect(clone.locator('img')).toHaveAttribute('alt', 'Router Product logo');
        await expect(clone.getByRole('link')).toHaveCount(0);
        await expect(page.getByTestId('router-source-operations')).toHaveText('0');
        await assertActiveMenuAxe(page, info, 'meaningful-projected-clone');
        await page.keyboard.press('Escape');
        await expect(row).toBeHidden();

        await setLayout(page, surface, 'wide');
        const restoredRoot = await root.elementHandle();
        const restoredLink = await link.elementHandle();
        const restoredImage = await image.elementHandle();
        expect(await rootHandle?.evaluate((element, restored) => element === restored, restoredRoot)).toBe(true);
        expect(await linkHandle?.evaluate((element, restored) => element === restored, restoredLink)).toBe(true);
        expect(await imageHandle?.evaluate((element, restored) => element === restored, restoredImage)).toBe(true);
        await expect(root).toHaveAttribute('id', 'router-logo-root');
        await expect(link).toHaveAttribute('id', 'router-branding-origin');
        await expect(image).toHaveAttribute('id', 'router-logo-image');
        const boot = await page.locator('body').getAttribute('data-shellbar-branding-boot');
        await link.click();
        await expect(page.getByTestId('branding-home')).toBeVisible();
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-last-source', 'original');
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-recorder-last-kind', 'end');
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-recorder-active', '0');
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-recorder-releases', '1');
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-boot', boot ?? '');
        await attachAndAssertReceipts(info, 'meaningful-projected-controls', receipts);
    });

    test('keeps opener Enter release inert before a distinct callback row activation', async ({ page }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('callback-shellbar');
        await setLayout(page, surface, 'wide');
        const desktop = surface.getByRole('link', { name: 'Callback Product Home', exact: true });
        const desktopBefore = await operationCount(page, 'callback-operations');
        await desktop.click();
        await expect.poll(() => operationCount(page, 'callback-operations')).toBe(desktopBefore + 1);
        await setLayout(page, surface, 'narrow');
        const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
        await trigger.focus();
        await trigger.click();
        const row = page.getByRole('menuitem', { name: 'Callback Product Home', exact: true });
        await expect(row).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        const before = {
            callback: await bodyCallbackCount(page),
            navigation: await navigationEndCount(page),
            url: page.url(),
            focus: await activeElementReceipt(page)
        };
        await page.keyboard.down('Enter');
        await expect(row).toBeVisible();
        await expect(row).toBeFocused();
        const afterKeydown = {
            callback: await bodyCallbackCount(page),
            navigation: await navigationEndCount(page),
            url: page.url(),
            focus: await activeElementReceipt(page)
        };
        await page.keyboard.up('Enter');
        const afterKeyup = {
            callback: await bodyCallbackCount(page),
            navigation: await navigationEndCount(page),
            url: page.url(),
            focus: await activeElementReceipt(page),
            menuVisible: await row.isVisible()
        };
        await attachJson(info, 'callback-opener-focus-count-trace', { before, afterKeydown, afterKeyup });
        expect(afterKeydown.callback).toBe(before.callback);
        expect(afterKeydown.navigation).toBe(before.navigation);
        expect(afterKeyup.callback).toBe(before.callback);
        expect(afterKeyup.navigation).toBe(before.navigation);
        expect(afterKeyup.url).toBe(before.url);
        await expect(row).toBeVisible();
        await expect(row).toBeFocused();
        await assertActiveMenuAxe(page, info, 'callback-opener');
        await row.press('Enter');
        await expect.poll(() => operationCount(page, 'callback-operations')).toBe(before.callback + 1);
        await expect(trigger).toBeFocused();
        await attachSurface(page, info, 'callback-overflow', surface);
        await attachAndAssertReceipts(info, 'callback-opener', receipts);
    });

    test('keeps opener Enter release inert before a distinct RouterLink row navigation', async ({ page }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const boot = await page.locator('body').getAttribute('data-shellbar-branding-boot');
        const surface = page.getByTestId('router-shellbar');
        await setLayout(page, surface, 'narrow-router');
        const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
        await trigger.focus();
        await trigger.click();
        const row = page.getByRole('menuitem', { name: 'Router Product Home', exact: true });
        await expect(row).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        const before = {
            source: await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations'),
            navigation: await navigationEndCount(page),
            url: page.url(),
            focus: await activeElementReceipt(page)
        };
        await page.keyboard.down('Enter');
        await expect(row).toBeVisible();
        await expect(row).toBeFocused();
        const afterKeydown = {
            source: await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations'),
            navigation: await navigationEndCount(page),
            url: page.url(),
            focus: await activeElementReceipt(page)
        };
        await page.keyboard.up('Enter');
        const afterKeyup = {
            source: await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations'),
            navigation: await navigationEndCount(page),
            url: page.url(),
            focus: await activeElementReceipt(page)
        };
        await attachJson(info, 'router-opener-focus-count-trace', { before, afterKeydown, afterKeyup, boot });
        expect(afterKeydown).toEqual(
            expect.objectContaining({ source: before.source, navigation: before.navigation, url: before.url })
        );
        expect(afterKeyup).toEqual(
            expect.objectContaining({ source: before.source, navigation: before.navigation, url: before.url })
        );
        await expect(row).toBeVisible();
        await assertActiveMenuAxe(page, info, 'router-opener');
        await row.press('Enter');
        await expect(page.getByTestId('branding-home')).toBeVisible();
        await expect(page).toHaveURL(/\/__e2e\/shellbar\/branding-home$/);
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-boot', boot ?? '');
        await expect.poll(() => navigationEndCount(page)).toBe(before.navigation + 1);
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-recorder-releases', '1');
        await attachAndAssertReceipts(info, 'router-opener', receipts);
    });

    for (const method of ['pointer', 'Enter', 'Space'] as const) {
        test('uses native RouterLink and one menu close for ' + method, async ({ page }, info) => {
            const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
            await visitBranding(page, receipts);
            const surface = page.getByTestId('router-shellbar');
            await setLayout(page, surface, 'wide');
            const link = surface.getByRole('link', { name: 'Router Product Home', exact: true });
            const navigationEnds = await navigationEndCount(page);
            const sourceOperations = await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations');
            if (method === 'pointer') {
                await link.click();
            } else {
                await link.focus();
                await link.press(method);
            }
            if (method === 'Space') {
                await expect(page.getByTestId('shellbar-branding-fixture')).toBeVisible();
                expect(await navigationEndCount(page)).toBe(navigationEnds);
                expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(
                    sourceOperations
                );
            } else {
                await expect(page.getByTestId('branding-home')).toBeVisible();
                await expect.poll(() => navigationEndCount(page)).toBe(navigationEnds + 1);
                expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(
                    sourceOperations + 1
                );
            }

            await loadBranding(page);
            const overflowSurface = page.getByTestId('router-shellbar');
            const boot = await page.locator('body').getAttribute('data-shellbar-branding-boot');
            const overflowNavigationEnds = await navigationEndCount(page);
            const overflowOperations = await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations');
            await setLayout(page, overflowSurface, 'narrow-router');
            await armF5Observer(page, 'router', method);
            const row = await openSettledOverflowRow(page, overflowSurface, 'Router Product Home');
            await expectF5Opening(page);
            await assertActiveMenuAxe(page, info, 'router-' + method);
            if (method === 'pointer') {
                await row.click();
            } else {
                await page.keyboard.down(method);
                expect(await navigationEndCount(page)).toBe(overflowNavigationEnds);
                expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(
                    overflowOperations
                );
                await expect(row).toBeVisible();
                const keydownTrace = await readF5Trace(page);
                expect(keydownTrace.events.filter((event) => event.kind === 'source-operation')).toEqual([]);
                expect(
                    keydownTrace.events.filter((event) => event.kind === 'model-output' && event.value === false)
                ).toEqual([]);
                await page.keyboard.up(method);
            }
            await expect(page.getByTestId('branding-home')).toBeVisible();
            await expect(page).toHaveURL(/\/__e2e\/shellbar\/branding-home$/);
            await expect.poll(() => navigationEndCount(page)).toBe(overflowNavigationEnds + 1);
            expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(
                overflowOperations + 1
            );
            await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-boot', boot ?? '');
            await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-recorder-active', '0');
            const trace = await finishF5Observer(page);
            expectF5ActivationTrace(trace, 'router', method);
            await attachJson(info, 'router-' + method + '-menu-lifecycle', trace);
            await attachAndAssertReceipts(info, 'router-' + method, receipts);
        });
    }

    for (const method of ['pointer', 'Enter', 'Space'] as const) {
        test('operates callback once and closes once for ' + method, async ({ page }, info) => {
            const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
            await visitBranding(page, receipts);
            const surface = page.getByTestId('callback-shellbar');
            await setLayout(page, surface, 'wide');
            const desktop = surface.getByRole('link', { name: 'Callback Product Home', exact: true });
            const desktopBefore = await operationCount(page, 'callback-operations');
            if (method === 'pointer') {
                await desktop.click();
            } else {
                await desktop.focus();
                await desktop.press(method);
            }
            await expect.poll(() => operationCount(page, 'callback-operations')).toBe(desktopBefore + 1);
            const expectedDesktopReceipt =
                method === 'pointer' ? 'click' : method === 'Enter' ? 'keydown:Enter' : 'keydown: ';
            await expect(page.getByTestId('callback-events')).toContainText(expectedDesktopReceipt);

            await setLayout(page, surface, 'narrow');
            await armF5Observer(page, 'callback', method);
            const row = await openSettledOverflowRow(page, surface, 'Callback Product Home');
            await expectF5Opening(page);
            await assertActiveMenuAxe(page, info, 'callback-' + method);
            const before = await operationCount(page, 'callback-operations');
            const navigationBefore = await navigationEndCount(page);
            const scrollBefore = await page.evaluate(() => scrollY);
            if (method === 'pointer') {
                await row.click();
            } else {
                await page.keyboard.down(method);
                expect(await operationCount(page, 'callback-operations')).toBe(before);
                expect(await navigationEndCount(page)).toBe(navigationBefore);
                await expect(row).toBeVisible();
                const keydownTrace = await readF5Trace(page);
                expect(keydownTrace.events.filter((event) => event.kind === 'source-operation')).toEqual([]);
                expect(
                    keydownTrace.events.filter((event) => event.kind === 'model-output' && event.value === false)
                ).toEqual([]);
                await page.keyboard.up(method);
            }
            await expect.poll(() => operationCount(page, 'callback-operations')).toBe(before + 1);
            await expect(page.getByTestId('callback-events')).toContainText(expectedDesktopReceipt + ',click');
            await expect(
                surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]')
            ).toBeFocused();
            expect(await navigationEndCount(page)).toBe(navigationBefore);
            if (method === 'Space') {
                expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);
            }
            const trace = await finishF5Observer(page);
            expectF5ActivationTrace(trace, 'callback', method);
            await attachJson(info, 'callback-' + method + '-menu-lifecycle', trace);
            await attachAndAssertReceipts(info, 'callback-' + method, receipts);
        });
    }

    test('browser-history teardown does not count cleanup as activation', async ({ page }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('router-shellbar');
        const boot = await page.locator('body').getAttribute('data-shellbar-branding-boot');
        const sourceOperations = await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations');
        await setLayout(page, surface, 'narrow-router');
        await armF5Observer(page, 'teardown', 'none');
        const row = await openSettledOverflowRow(page, surface, 'Router Product Home');
        await expectF5Opening(page);
        await assertActiveMenuAxe(page, info, 'f5-teardown-control');
        await page.evaluate(() => {
            history.replaceState(history.state, '', '/__e2e/shellbar/branding-home');
            history.pushState(history.state, '', '/__e2e/shellbar/branding');
        });
        const marker = page.getByTestId('f5-browser-back-away');
        await marker.dispatchEvent('f5-observation');
        await marker.dispatchEvent('f5-before-history-back');
        await expect(row).toBeVisible();
        await expect(row).toBeFocused();
        await expectF5Opening(page);
        const beforeHistoryBack = await readF5Trace(page);
        expect(beforeHistoryBack.events.filter((event) => event.kind === 'before-history-back')).toEqual([
            expect.objectContaining({ menuOpen: true, fixtureConnected: true, menuConnected: true })
        ]);
        await page.goBack();
        await expect(page.getByTestId('branding-home')).toBeVisible();
        await expect(page).toHaveURL(/\/__e2e\/shellbar\/branding-home$/);
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-boot', boot ?? '');
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(sourceOperations);
        await expect(row).toBeHidden();
        const trace = await finishF5Observer(page);
        expectF5TeardownTrace(trace);
        await attachJson(info, 'f5-teardown-control', trace);
        await attachAndAssertReceipts(info, 'f5-teardown-control', receipts);
    });

    test('restores original callback identity activation membership and bidirectional isolation', async ({
        page
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const callback = page.getByTestId('callback-shellbar');
        const isolated = page.getByTestId('isolated-shellbar');
        const original = callback.locator('#callback-branding-origin');
        const logoRoot = callback.locator('#callback-logo-root');
        const logoDescendant = callback.locator('#callback-logo-descendant');
        const originalHandle = await original.elementHandle();
        const logoHandle = await logoRoot.elementHandle();
        const callbackActionOne = callback.locator('#callback-action-one-original');
        const callbackActionTwo = callback.locator('#callback-action-two-original');
        await expect(original).toHaveAttribute('data-branding-origin', 'callback');
        await expect(original.locator('.fd-shellbar__branding')).toHaveAccessibleName('Callback Product Home');
        await expect(callbackActionOne).toHaveCount(1);
        await expect(callbackActionTwo).toHaveCount(1);
        await original.click();
        await expect(page.getByTestId('callback-operations')).toHaveText('1');

        let row = await overflowRow(page, callback, 'Callback Product Home');
        await expect(page.getByRole('menuitem', { name: 'Callback Product Home', exact: true })).toHaveCount(1);
        await expect(page.getByRole('menuitem', { name: 'Callback action one', exact: true })).toHaveCount(1);
        await expect(page.getByRole('menuitem', { name: 'Callback action two', exact: true })).toHaveCount(1);
        await expect(callbackActionOne).toHaveCount(1);
        await expect(callbackActionTwo).toHaveCount(1);
        await row.click();
        await expect(page.getByTestId('callback-operations')).toHaveText('2');

        await setLayout(page, callback, 'wide');
        const restoredOriginal = await original.elementHandle();
        const restoredLogo = await logoRoot.elementHandle();
        expect(await originalHandle?.evaluate((element, restored) => element === restored, restoredOriginal)).toBe(
            true
        );
        expect(await logoHandle?.evaluate((element, restored) => element === restored, restoredLogo)).toBe(true);
        await expect(original).toHaveAttribute('id', 'callback-branding-origin');
        await expect(logoRoot).toHaveAttribute('id', 'callback-logo-root');
        await expect(logoDescendant).toHaveAttribute('id', 'callback-logo-descendant');
        await expect(page.getByRole('link', { name: 'Callback Product Home', exact: true })).toHaveCount(1);
        await original.click();
        await expect(page.getByTestId('callback-operations')).toHaveText('3');

        row = await overflowRow(page, callback, 'Callback Product Home');
        await row.click();
        await expect(page.getByTestId('callback-operations')).toHaveText('4');
        const isolatedBefore = await operationCount(page, 'isolated-operations');
        const isolatedRow = await overflowRow(page, isolated, 'Independent Product Home');
        const callbackBeforeIsolation = await operationCount(page, 'callback-operations');
        await isolatedRow.click();
        await expect(page.getByTestId('isolated-operations')).toHaveText(String(isolatedBefore + 1));
        await expect(page.getByTestId('callback-operations')).toHaveText(String(callbackBeforeIsolation));
        const callbackIsolationRow = await overflowRow(page, callback, 'Callback Product Home');
        const isolatedBeforeCallback = await operationCount(page, 'isolated-operations');
        await callbackIsolationRow.click();
        await expect(page.getByTestId('isolated-operations')).toHaveText(String(isolatedBeforeCallback));
        await expect(page.getByTestId('callback-operations')).toHaveText(String(callbackBeforeIsolation + 1));
        await attachSurface(page, info, 'restored-callback-identities', callback);
        await attachAndAssertReceipts(info, 'restored-callback-identities', receipts);
    });

    test('replaces a populated Narrow target without stale activation and forwards only to the replacement', async ({
        page
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('router-shellbar');
        const original = surface.locator('#router-branding-origin');
        const originalHandle = await original.elementHandle();
        const row = await overflowRow(page, surface, 'Router Product Home', 'narrow-router');
        const before = {
            operations: await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations'),
            navigation: await navigationEndCount(page),
            url: page.url()
        };
        await page.keyboard.down('Enter');
        await expect(row).toBeVisible();
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(before.operations);
        const replace = page.getByTestId('replace-router-branding');
        await replace.click();
        await expect(row).toBeHidden();
        await replace.click();
        await expect(surface.locator('#router-branding-replacement')).toBeAttached();
        await page.keyboard.up('Enter');
        expect(await originalHandle?.evaluate((element) => element.isConnected)).toBe(false);
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(before.operations);
        expect(await navigationEndCount(page)).toBe(before.navigation);
        expect(page.url()).toBe(before.url);
        const replacement = surface.locator('#router-branding-replacement');
        await expect(replacement).toHaveAttribute('data-listener-name', 'routerActivated:replacement');
        const replacementRow = await overflowRow(page, surface, 'Router Product Home', 'narrow-router');
        await assertActiveMenuAxe(page, info, 'replacement-router');
        await replacementRow.click();
        await expect(page.getByTestId('branding-home')).toBeVisible();
        await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-last-source', 'replacement');
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(before.operations + 1);
        await attachJson(info, 'replacement-lifecycle', {
            pendingRowRetired: !(await row.isVisible()),
            originalConnected: await originalHandle?.evaluate((element) => element.isConnected),
            before
        });
        await attachAndAssertReceipts(info, 'replacement-router', receipts);
    });

    test('retires a pending Narrow row on public removal without forcing detached activation', async ({
        page
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('router-shellbar');
        const original = surface.locator('#router-branding-origin');
        const originalHandle = await original.elementHandle();
        const row = await overflowRow(page, surface, 'Router Product Home', 'narrow-router');
        const before = {
            operations: await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations'),
            callback: await bodyCallbackCount(page),
            navigation: await navigationEndCount(page),
            url: page.url()
        };
        await page.keyboard.down('Space');
        await expect(row).toBeVisible();
        const remove = page.getByTestId('remove-router-branding');
        await remove.click();
        await expect(row).toBeHidden();
        await remove.click();
        await expect(surface.locator('#router-branding-origin')).toHaveCount(0);
        await page.keyboard.up('Space');
        expect(await originalHandle?.evaluate((element) => element.isConnected)).toBe(false);
        await expect(row).toHaveCount(0);
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(before.operations);
        expect(await bodyCallbackCount(page)).toBe(before.callback);
        expect(await navigationEndCount(page)).toBe(before.navigation);
        expect(page.url()).toBe(before.url);
        const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
        await trigger.click();
        await expect(page.getByRole('menuitem', { name: 'Router action one', exact: true })).toBeVisible();
        const staleRow = page.getByRole('menuitem', { name: 'Router Product Home', exact: true });
        await expect(staleRow).toBeVisible();
        await staleRow.click();
        await expect(staleRow).toBeVisible();
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(before.operations);
        expect(await bodyCallbackCount(page)).toBe(before.callback);
        expect(await navigationEndCount(page)).toBe(before.navigation);
        expect(page.url()).toBe(before.url);
        await attachJson(info, 'removal-lifecycle', {
            pendingRowRetired: false,
            reason: 'The mounted presentation row remains while the public resolver rejects its detached original target',
            before
        });
        await attachAndAssertReceipts(info, 'removed-router', receipts);
    });

    test('uses native Wide traversal through Home and legitimate intermediate controls', async ({
        page,
        browserName
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('callback-shellbar');
        const before = page.getByTestId('callback-before');
        const home = surface.getByRole('link', { name: 'Callback Product Home', exact: true });
        const after = page.getByTestId('callback-after');
        const keys = nativeTraversalKeys(browserName);
        const callbackCount = await operationCount(page, 'callback-operations');
        await setLayout(page, surface, 'wide');
        await before.focus();
        const forwardHome = await tabTo(page, home, keys.forward, info, 'wide-forward-home');
        expect(forwardHome.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual(['Callback Product']);
        const forwardAfter = await tabTo(page, after, keys.forward, info, 'wide-forward-after');
        expect(forwardAfter.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Required callback context',
            'Callback action one',
            'Callback action two',
            'After callback Shellbar'
        ]);
        const backwardHome = await tabTo(page, home, keys.backward, info, 'wide-backward-home');
        expect(backwardHome.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Callback action two',
            'Callback action one',
            'Required callback context',
            'Callback Product'
        ]);
        const backwardBefore = await tabTo(page, before, keys.backward, info, 'wide-backward-before');
        expect(backwardBefore.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Before callback Shellbar'
        ]);
        expect(await operationCount(page, 'callback-operations')).toBe(callbackCount);
        await attachJson(info, 'wide-native-traversal', {
            keys,
            forwardHome,
            forwardAfter,
            backwardHome,
            backwardBefore
        });
        await attachAndAssertReceipts(info, 'wide-native-traversal', receipts);
    });

    test('releases Router recorders after cancellation error and bounded unsuccessful navigation', async ({
        page,
        browserName
    }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('router-shellbar');
        const link = surface.locator('#router-branding-origin');
        const results: Record<string, unknown>[] = [];
        for (const [mode, kind] of [
            ['cancel', 'cancel'],
            ['error', 'error'],
            ['timeout', 'timeout']
        ] as const) {
            await page.getByTestId('router-mode-' + mode).click();
            await link.click();
            await expect(page.locator('body')).toHaveAttribute(
                'data-shellbar-branding-router-recorder-last-kind',
                kind
            );
            await expect(page.locator('body')).toHaveAttribute('data-shellbar-branding-router-recorder-active', '0');
            await expect(page).toHaveURL(/\/__e2e\/shellbar\/branding$/);
            results.push(
                await page.locator('body').evaluate((body) => ({
                    active: body.dataset.shellbarBrandingRouterRecorderActive,
                    arms: body.dataset.shellbarBrandingRouterRecorderArms,
                    kind: body.dataset.shellbarBrandingRouterRecorderLastKind,
                    releases: body.dataset.shellbarBrandingRouterRecorderReleases,
                    sourceOperations: body.dataset.shellbarBrandingRouterSourceOperations,
                    url: body.dataset.shellbarBrandingRouterRecorderLastUrl
                }))
            );
        }
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-recorder-arms')).toBe(3);
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-recorder-releases')).toBe(3);
        expect(await bodyDatasetNumber(page, 'shellbar-branding-router-source-operations')).toBe(3);
        const expectedError = 'expected shellbar branding recorder navigation error';
        await attachJson(info, 'router-recorder-terminal-cleanup', { receipts, results });
        const consoleErrors = attributableConsoleErrors(receipts.consoleErrors);
        expect(consoleErrors).toHaveLength(1);
        if (browserName === 'firefox') {
            expect(consoleErrors[0]).toBe('ERROR Error');
        } else {
            expect(consoleErrors[0]).toContain(expectedError);
        }
        expect(receipts.pageErrors).toEqual([]);
    });

    test('uses native Tab and Shift+Tab to enter and exit the real menu row', async ({ page, browserName }, info) => {
        const receipts: BrowserReceipts = { consoleErrors: [], pageErrors: [] };
        await visitBranding(page, receipts);
        const surface = page.getByTestId('callback-shellbar');
        const trigger = surface.locator('fd-shellbar-actions-mobile button[aria-label="Additional Options"]');
        const context = surface.getByText('Required callback context', { exact: true });
        const keys = nativeTraversalKeys(browserName);
        await attachJson(info, 'native-key-selection', { browserName, platform: process.platform, ...keys });
        await setLayout(page, surface, 'narrow');
        const before = page.getByTestId('callback-before');
        const after = page.getByTestId('callback-after');
        const callbackCount = await operationCount(page, 'callback-operations');
        await before.focus();
        await expect(before).toBeFocused();
        const forwardToTrigger = await tabTo(page, trigger, keys.forward, info, 'forward-to-trigger');
        expect(forwardToTrigger.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Required callback context',
            'Additional Options'
        ]);
        await expect(trigger).toBeFocused();
        await trigger.click();
        const row = page.getByRole('menuitem', { name: 'Callback Product Home', exact: true });
        await expect(row).toBeVisible();
        await expect(row).toBeFocused();
        const clone = row.locator('fd-shellbar-logo');
        await expect(clone).toHaveAttribute('inert', '');
        await expect(clone.locator('a, button, [tabindex="0"]')).toHaveCount(0);
        const forwardClose = await pressAndTrace(page, keys.forward, info, 'forward-menu-close');
        await expect(row).toBeHidden();
        await expect(after).toBeFocused();
        await before.focus();
        await expect(before).toBeFocused();
        const forwardOut = await tabTo(page, after, keys.forward, info, 'forward-out');
        expect(forwardOut.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Required callback context',
            'Additional Options',
            'After callback Shellbar'
        ]);
        await expect(after).toBeFocused();
        const backwardToTrigger = await tabTo(page, trigger, keys.backward, info, 'backward-to-trigger');
        await expect(trigger).toBeFocused();
        await trigger.click();
        await expect(row).toBeVisible();
        await expect(row).toBeFocused();
        await expect(clone).toHaveAttribute('inert', '');
        await expect(clone.locator('a, button, [tabindex="0"]')).toHaveCount(0);
        const backwardClose = await pressAndTrace(page, keys.backward, info, 'backward-menu-close');
        await expect(row).toBeHidden();
        await expect(context).toBeFocused();
        await after.focus();
        await expect(after).toBeFocused();
        const backwardOut = await tabTo(page, before, keys.backward, info, 'backward-out');
        expect(backwardOut.steps.map(({ text, ariaLabel }) => text || ariaLabel)).toEqual([
            'Additional Options',
            'Required callback context',
            'Before callback Shellbar'
        ]);
        await expect(before).toBeFocused();
        expect(await operationCount(page, 'callback-operations')).toBe(callbackCount);
        await attachJson(info, 'tab-focus-trace', {
            browserName,
            platform: process.platform,
            keys,
            forwardToTrigger,
            forwardClose,
            forwardOut,
            backwardToTrigger,
            backwardClose,
            backwardOut
        });
        await attachAndAssertReceipts(info, 'narrow-native-traversal', receipts);
    });
});
