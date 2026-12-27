import type { Page, TestInfo } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { test as cspTest, expect, expectNoStyleViolations, STYLE_POLICY } from '../../fixtures/style-csp.fixture';

const DARK = { token: '#12171c', background: 'rgb(18, 23, 28)', card: 'rgb(29, 35, 42)' };
const LIGHT = { token: '#f5f6f7', background: 'rgb(245, 246, 247)', card: 'rgb(255, 255, 255)' };
const ROOT = '/__e2e/ui5-theming';

interface ThemeState {
    url: string;
    coreTheme: string | undefined;
    rootToken: string;
    bodyToken: string;
    bodyBackground: string;
    cardBackground: string | null;
    cardRegistered: boolean;
    links: { id: string; href: string }[];
}

async function themeState(page: Page): Promise<ThemeState> {
    return page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const body = getComputedStyle(document.body);
        const card = document.querySelector('ui5-card')?.shadowRoot?.querySelector('.ui5-card-root');
        return {
            url: location.href,
            coreTheme: document.querySelector('[data-testid="core-theme"]')?.textContent?.trim(),
            rootToken: root.getPropertyValue('--sapBackgroundColor').trim(),
            bodyToken: body.getPropertyValue('--sapBackgroundColor').trim(),
            bodyBackground: body.backgroundColor,
            cardBackground: card ? getComputedStyle(card).backgroundColor : null,
            cardRegistered: !!customElements.get('ui5-card'),
            links: Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map((link) => ({
                id: link.id,
                href: link.href
            }))
        };
    });
}

async function expectTheme(page: Page, coreTheme: string, colors: typeof DARK, home = true): Promise<void> {
    await expect(page.getByTestId('core-theme')).toHaveText(coreTheme);
    await expect
        .poll(async () => {
            const state = await themeState(page);
            return {
                root: state.rootToken,
                body: state.bodyToken,
                background: state.bodyBackground,
                ...(home ? { card: state.cardBackground } : {})
            };
        })
        .toEqual({
            root: colors.token,
            body: colors.token,
            background: colors.background,
            ...(home ? { card: colors.card } : {})
        });
    if (home) {
        await expect(page.locator('ui5-card .ui5-card-root')).toBeVisible();
    }
}

async function withEvidence(
    page: Page,
    testInfo: TestInfo,
    scenario: (record: (name: string) => Promise<void>) => Promise<void>
): Promise<void> {
    const responses: { url: string; status: number; type: string }[] = [];
    const failedRequests: { url: string; error: string | undefined }[] = [];
    const consoleMessages: { type: string; text: string }[] = [];
    const errors: string[] = [];
    const states: { name: string; state: Awaited<ReturnType<typeof themeState>> }[] = [];
    page.on('response', (response) =>
        responses.push({
            url: response.url(),
            status: response.status(),
            type: response.request().resourceType()
        })
    );
    page.on('requestfailed', (request) =>
        failedRequests.push({ url: request.url(), error: request.failure()?.errorText })
    );
    page.on('console', (message) => consoleMessages.push({ type: message.type(), text: message.text() }));
    page.on('pageerror', (error) => errors.push(error.message));
    const record = async (name: string): Promise<void> => {
        const state = await themeState(page);
        states.push({ name, state });
        const links = state.links.filter((link) => ['base-theme-styles', 'custom-theme-styles'].includes(link.id));
        expect(links).toHaveLength(2);
        for (const link of links) {
            expect(link.href).toContain(state.coreTheme);
            expect(
                responses.some((response) => response.url === link.href && response.status === 200),
                link.href
            ).toBe(true);
        }
    };
    try {
        await scenario(record);
        expect(errors, 'Angular/UI5 bootstrap and runtime errors').toEqual([]);
        expect(failedRequests, 'Locale, font and bootstrap requests must succeed locally').toEqual([]);
        expect(
            responses.filter(
                (response) =>
                    ['stylesheet', 'script', 'font', 'fetch'].includes(response.type) && response.status >= 400
            ),
            'Theme, locale, font and bootstrap HTTP responses'
        ).toEqual([]);
        expect(
            consoleMessages.filter((message) =>
                /(?:theme.*(?:not registered|not found|missing|failed))|(?:no.*theme.*found)/i.test(message.text)
            ),
            'Missing UI5 package theme data'
        ).toEqual([]);
    } finally {
        const evidencePath = testInfo.outputPath('theme-runtime.json');
        writeFileSync(
            evidencePath,
            JSON.stringify(
                {
                    browser: page.context().browser()?.version(),
                    responses,
                    failedRequests,
                    consoleMessages,
                    errors,
                    states,
                    final: await themeState(page).catch(() => null)
                },
                null,
                2
            )
        );
        await testInfo.attach('theme-runtime.json', {
            path: evidencePath,
            contentType: 'application/json'
        });
    }
}

async function openBridged(page: Page, child: string): Promise<void> {
    const response = await page.goto(ROOT + '/bridged/' + child);
    expect(response?.headers()['content-security-policy']).toBe(STYLE_POLICY);
    await expect(page.getByRole('heading', { name: 'Core and UI5 theming', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Theme fixture' })).toHaveCSS('display', 'flex');
}

async function checkStyles(page: Page): Promise<void> {
    await expectNoStyleViolations(page);
    expect(
        await page.evaluate(
            () => (window as Window & { __styleCsp?: { violations: unknown[] } }).__styleCsp?.violations
        ),
        'No stylesheet, font, locale or bootstrap CSP denial'
    ).toEqual([]);
}

cspTest.describe('ui5/mixed-theme/strict-csp', () => {
    cspTest('eager UI5 waits for delayed package themes through switching and reload', async ({ page }, testInfo) => {
        await withEvidence(page, testInfo, async (record) => {
            const initialResponse = await page.goto('/__e2e/ui5-theming-eager');
            expect(initialResponse?.headers()['content-security-policy']).toBe(STYLE_POLICY);
            await expect(page.getByRole('heading', { name: 'Eager UI5 theming', exact: true })).toBeVisible();
            await expect(page.getByTestId('core-theme')).toHaveText('sap_horizon_dark');
            await expect(page.getByTestId('package-themes')).toHaveText('loading');
            await expect(page.locator('ui5-card .ui5-card-root')).toBeVisible();
            await checkStyles(page);

            // Change the selected theme while the real package theme import is still pending.
            await page.getByRole('button', { name: 'Light', exact: true }).click();
            await expect(page.getByTestId('core-theme')).toHaveText('sap_horizon');
            await page.getByRole('button', { name: 'Load package themes', exact: true }).click();
            await expect(page.getByTestId('package-themes')).toHaveText('ready');
            await expectTheme(page, 'sap_horizon', LIGHT);
            await checkStyles(page);
            await record('eager-light-after-delayed-registration');

            await page.getByRole('button', { name: 'Dark', exact: true }).click();
            await expectTheme(page, 'sap_horizon_dark', DARK);
            await checkStyles(page);
            await record('eager-runtime-dark');

            const response = await page.reload();
            expect(response?.headers()['content-security-policy']).toBe(STYLE_POLICY);
            await expect(page.getByTestId('package-themes')).toHaveText('loading');
            await page.getByRole('button', { name: 'Load package themes', exact: true }).click();
            await expect(page.getByTestId('package-themes')).toHaveText('ready');
            await expectTheme(page, 'sap_horizon_dark', DARK);
            await checkStyles(page);
            await record('eager-reloaded-dark');
        });
    });

    cspTest('bridged Login to Home preserves dark and follows light/dark controls', async ({ page }, testInfo) => {
        await withEvidence(page, testInfo, async (record) => {
            await openBridged(page, 'login');
            await expectTheme(page, 'sap_horizon_dark', DARK, false);
            expect((await themeState(page)).cardRegistered).toBe(false);
            await checkStyles(page);
            await record('login-dark-before-ui5');
            const home = page.getByRole('link', { name: 'Home', exact: true });
            await home.focus();
            await expect(home).toBeFocused();
            await home.press('Enter');
            await expectTheme(page, 'sap_horizon_dark', DARK);
            await checkStyles(page);
            await record('home-dark');
            await page.getByRole('button', { name: 'Light', exact: true }).click();
            await expectTheme(page, 'sap_horizon', LIGHT);
            await checkStyles(page);
            await record('runtime-light');
            await page.getByRole('button', { name: 'Dark', exact: true }).click();
            await expectTheme(page, 'sap_horizon_dark', DARK);
            await checkStyles(page);
            await record('runtime-dark');
            await page.getByRole('link', { name: 'Login', exact: true }).click();
            await expect(page.getByRole('heading', { name: 'Login', exact: true })).toBeVisible();
            await expectTheme(page, 'sap_horizon_dark', DARK, false);
            await checkStyles(page);
            await record('return-login-after-ui5');
        });
    });

    cspTest('bridged direct Home and reload stay dark', async ({ page }, testInfo) => {
        await withEvidence(page, testInfo, async (record) => {
            await openBridged(page, 'home');
            await expectTheme(page, 'sap_horizon_dark', DARK);
            await checkStyles(page);
            await record('direct-home-dark');
            const response = await page.reload();
            expect(response?.headers()['content-security-policy']).toBe(STYLE_POLICY);
            await expectTheme(page, 'sap_horizon_dark', DARK);
            await checkStyles(page);
            await record('reloaded-home-dark');
        });
    });
});

cspTest('ui5/mixed-theme/strict-csp authorized styles and forbidden attribute control', async ({ page }, testInfo) => {
    await withEvidence(page, testInfo, async (record) => {
        await openBridged(page, 'home');
        await expectTheme(page, 'sap_horizon_dark', DARK);
        await checkStyles(page);
        await record('authorized-bootstrap-before-control');
        const dimensions = await page.evaluate(() => {
            const element = document.createElement('div');
            document.body.append(element);
            element.style.width = '117px';
            element.style.height = '23px';
            const allowed = { width: getComputedStyle(element).width, height: getComputedStyle(element).height };
            // This isolated negative control must be rejected by the enforced attribute policy.
            element.setAttribute('style', 'width: 151px');
            return { allowed, deniedWidth: getComputedStyle(element).width };
        });
        expect(dimensions.allowed).toEqual({ width: '117px', height: '23px' });
        expect(dimensions.deniedWidth).not.toBe('151px');
        await expect
            .poll(() =>
                page.evaluate(() =>
                    (
                        window as Window & { __styleCsp?: { violations: { directive: string; disposition: string }[] } }
                    ).__styleCsp?.violations.some(
                        (event) => event.directive === 'style-src-attr' && event.disposition === 'enforce'
                    )
                )
            )
            .toBe(true);
        await record('forbidden-attribute-blocked');
    });
});
