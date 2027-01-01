import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const ROUTE = '/__e2e/shellbar/search-open';

async function goTo(page: Page, params: { mode?: string; search?: string; size?: string } = {}): Promise<void> {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    await page.goto(q ? `${ROUTE}?${q}` : ROUTE);
    await expect(page.getByTestId('shellbar-search-open-fixture')).toBeVisible();
}

function input(page: Page): Locator {
    return page.locator('input[type="search"], input[type="text"]').first();
}

async function measureHostWidth(page: Page): Promise<number> {
    return page
        .locator('[data-testid="shellbar-host"] fd-shellbar')
        .evaluate((el: HTMLElement) => el.getBoundingClientRect().width);
}

async function getShellbarSizeClasses(page: Page): Promise<string[]> {
    return page
        .locator('[data-testid="shellbar-host"] .fd-shellbar')
        .evaluate((el: HTMLElement) => Array.from(el.classList).filter((c) => /^fd-shellbar--(s|m|l|xl)$/.test(c)));
}

/** Measures the width left for Search after the other Shellbar groups are laid out. */
async function availableSearchSpace(page: Page): Promise<number> {
    return page.locator('[data-testid="shellbar-host"] .fd-shellbar').evaluate((sb: HTMLElement) => {
        const cs = getComputedStyle(sb);
        const content =
            sb.clientWidth - (parseFloat(cs.paddingInlineStart) || 0) - (parseFloat(cs.paddingInlineEnd) || 0);
        const gap = parseFloat(cs.columnGap) || 0;
        const items = [
            sb.querySelector('.fd-shellbar__group--product'),
            ...Array.from(sb.querySelectorAll('.fd-shellbar__group--context-area')),
            sb.querySelector('fd-shellbar-actions')
        ];
        const widths = items.map((el) => (el ? el.getBoundingClientRect().width : 0)).filter((w) => w > 0);
        const free = content - widths.reduce((a, b) => a + b, 0) - Math.max(widths.length - 1, 0) * gap;
        return free + gap;
    });
}

async function settleAtFloor(page: Page, target: number, hintWidth: number): Promise<void> {
    let width = hintWidth;
    for (let pass = 1; pass <= 4; pass++) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);
        await expect(page.getByRole('button', { name: 'Additional Options' })).toBeHidden();
        const available = await availableSearchSpace(page);
        if (Math.floor(available) === target) {
            return;
        }
        width += target - Math.floor(available);
    }
    throw new Error(`could not settle at floor(available) === ${target} from hint ${hintWidth}`);
}

async function pressShortcut(page: Page, useCmd = false): Promise<void> {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator('body')).toBeVisible();
    if (useCmd) {
        await page.keyboard.press('Meta+Shift+F');
    } else {
        await page.keyboard.press('Control+Shift+F');
    }
}

function cancelButton(page: Page): Locator {
    return page.locator('[data-testid="shellbar-host"]').getByRole('button', { name: 'Cancel' });
}

async function isSearchInputFocused(page: Page): Promise<boolean> {
    return page.evaluate(
        () => document.activeElement === document.querySelector('input[type="search"], input[type="text"]')
    );
}

test.describe('core/shellbar search shortcut', () => {
    for (const { width, useCmd } of [
        { width: 1280, useCmd: true },
        { width: 470, useCmd: false }
    ]) {
        test(`shortcut opens Search with ${useCmd ? 'Meta' : 'Ctrl'}+Shift+F (direct, W=${width})`, async ({
            page
        }) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'direct' });

            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            const bodyFocused = await page.evaluate(
                () => document.activeElement === document.body || document.activeElement === document.documentElement
            );
            expect(bodyFocused).toBe(true);
            await pressShortcut(page, useCmd);
            await expect(input(page)).toBeVisible({ timeout: 2000 });
            expect(await isSearchInputFocused(page)).toBe(true);
            if (width < 600) {
                const classAfter = await getShellbarSizeClasses(page);
                expect(classAfter).toEqual(['fd-shellbar--s']);
            }
        });
    }

    for (const width of [470]) {
        test(`shortcut opens and focuses Search in overflow mode (W=${width})`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'overflow' });
            const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
            await expect(overflowTrigger).toBeVisible();

            const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
            const searchIconVisible = await openSearchBtn.isVisible().catch(() => false);
            expect(searchIconVisible).toBe(false);

            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

            await pressShortcut(page);
            await expect(input(page)).toBeVisible({ timeout: 2000 });
            expect(await isSearchInputFocused(page)).toBe(true);
            const classAfter = await getShellbarSizeClasses(page);
            expect(classAfter).toEqual(['fd-shellbar--s']);
        });
    }

    for (const width of [470]) {
        test(`repeated shortcut opens Search only once (W=${width})`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'direct' });

            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            for (let i = 0; i < 3; i++) {
                await pressShortcut(page);
            }
            await expect(input(page)).toBeVisible({ timeout: 2000 });
            const inputs = await page.locator('input[type="search"], input[type="text"]').count();
            expect(inputs).toBe(1);
            const cancelCount = await cancelButton(page).count();
            expect(cancelCount).toBe(1);
            const searchOpenValues = await page.getByTestId('search-open-values').textContent();
            const values: boolean[] = JSON.parse(searchOpenValues ?? '[]');
            expect(values).toEqual([true]);
        });
    }

    test('does not prevent the shortcut when Search is absent', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await goTo(page, { mode: 'direct', search: '0' });
        await page.evaluate(() => {
            (window as Window & { __shortcutPrevented?: boolean }).__shortcutPrevented = undefined;
            window.addEventListener('keydown', (e: KeyboardEvent) => {
                if (e.key.toLowerCase() === 'f' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
                    (window as Window & { __shortcutPrevented?: boolean }).__shortcutPrevented = e.defaultPrevented;
                }
            });
        });

        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await pressShortcut(page);
        const prevented = await page.evaluate(
            () => (window as Window & { __shortcutPrevented?: boolean }).__shortcutPrevented
        );
        expect(prevented).toBe(false);
    });
});

test.describe('core/shellbar responsive search', () => {
    async function nonSearchFocusables(page: Page): Promise<string[]> {
        return page.evaluate(() => {
            const host = document.querySelector('[data-testid="shellbar-host"] fd-shellbar') as HTMLElement;
            if (!host) {
                return [];
            }
            const focusable = Array.from(
                host.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
                )
            );
            return focusable
                .filter((el) => {
                    if (el.getClientRects().length === 0) {
                        return false;
                    }
                    if (el.closest('fdp-search-field')) {
                        return false;
                    }
                    if (el.getAttribute('aria-label') === 'Cancel' || el.textContent?.trim() === 'Cancel') {
                        return false;
                    }
                    return true;
                })
                .map((el) => el.tagName + (el.getAttribute('aria-label') || el.textContent?.trim() || ''));
        });
    }

    for (const width of [599]) {
        test(`Search icon opens the replacement with keyboard-accessible Cancel (W=${width})`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'direct' });

            const classBefore = await getShellbarSizeClasses(page);
            expect(classBefore).toEqual(['fd-shellbar--m']);
            const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
            await expect(openSearchBtn).toBeVisible();
            await openSearchBtn.click();
            await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
            const classAfter = await getShellbarSizeClasses(page);
            expect(classAfter).toEqual(['fd-shellbar--s']);
            const extra = await nonSearchFocusables(page);
            expect(extra).toHaveLength(0);
            await input(page).focus();
            let cancelFocused = false;
            for (let i = 0; i < 5; i++) {
                await page.keyboard.press('Tab');
                cancelFocused = await page.evaluate(() => {
                    const ae = document.activeElement;
                    return !!(
                        ae &&
                        (ae.textContent?.trim() === 'Cancel' || ae.getAttribute('aria-label') === 'Cancel')
                    );
                });
                if (cancelFocused) {
                    break;
                }
            }
            expect(cancelFocused).toBe(true);
        });
    }

    for (const width of [470]) {
        test(`Search menu item opens the replacement (W=${width})`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'overflow' });

            expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--m']);
            const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
            await expect(overflowTrigger).toBeVisible();

            const openSearch = page.getByRole('button', { name: 'Open Search' });
            const openSearchVisible = await openSearch.isVisible().catch(() => false);
            expect(openSearchVisible).toBe(false);
            await overflowTrigger.click();
            const searchRow = page.getByRole('menuitem', { name: 'Search' });
            await expect(searchRow).toBeVisible({ timeout: 2000 });
            await searchRow.click();
            await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
            const classAfter = await getShellbarSizeClasses(page);
            expect(classAfter).toEqual(['fd-shellbar--s']);
            const extra = await nonSearchFocusables(page);
            expect(extra).toHaveLength(0);
        });
    }

    test('Cancel clears the query and restores the prior controls once (W=470)', async ({ page }) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });

        const beforeControls = await nonSearchFocusables(page);
        const classBefore = await getShellbarSizeClasses(page);
        expect(classBefore).toEqual(['fd-shellbar--m']);
        await pressShortcut(page);
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--s']);
        await input(page).fill('ab');
        await cancelButton(page).click();
        await expect(async () => {
            const cls = await getShellbarSizeClasses(page);
            expect(cls).toEqual(['fd-shellbar--m']);
        }).toPass({ timeout: 2000 });
        const afterControls = await nonSearchFocusables(page);
        expect(afterControls).toEqual(beforeControls);
        const classAfter = await getShellbarSizeClasses(page);
        expect(classAfter).toEqual(['fd-shellbar--m']);
        const searchOpenValues = await page.getByTestId('search-open-values').textContent();
        const values: boolean[] = JSON.parse(searchOpenValues ?? '[]');
        expect(values.filter((v) => v === true).length).toBe(1);
        expect(values.filter((v) => v === false).length).toBe(1);
        const cancelCount = await page.getByTestId('cancel-search-count').textContent();
        expect(Number(cancelCount)).toBe(0);
        const queryAfterCancel = await input(page).inputValue();
        expect(queryAfterCancel).toBe('');
        await expect(page.getByRole('button', { name: 'Open Search' })).toBeFocused();
    });

    test('Escape closes suggestions and keeps Search open (W=470)', async ({ page }) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });

        await pressShortcut(page);
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--s']);
        await input(page).fill('Ap');
        const appleSuggestion = page.getByRole('option', { name: 'Apple' });
        await expect(appleSuggestion).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(appleSuggestion).toBeHidden();
        const classAfterEscape = await getShellbarSizeClasses(page);
        expect(classAfterEscape).toEqual(['fd-shellbar--s']);
        await expect(cancelButton(page)).toBeVisible();
        const focused = await page.evaluate(() => {
            const ae = document.activeElement;
            const inp = document.querySelector('input[type="search"], input[type="text"]') as HTMLElement | null;
            return ae === inp;
        });
        expect(focused).toBe(true);
        const val = await input(page).inputValue();
        expect(val.toLowerCase()).toBe('ap');
    });

    test('resize keeps Search open across the 600px boundary (470 → 1024 → 470)', async ({ page }) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });
        const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
        await expect(openSearchBtn).toBeVisible();
        await openSearchBtn.click();
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
        const class470Open = await getShellbarSizeClasses(page);
        expect(class470Open).toEqual(['fd-shellbar--s']);
        await input(page).fill('test');
        await page.setViewportSize({ width: 1024, height: 900 });
        await expect(cancelButton(page)).not.toBeVisible({ timeout: 2000 });
        await expect(input(page)).toBeVisible();
        const valueAtWide = await input(page).inputValue();
        expect(valueAtWide).toBe('test');
        const class1024 = await getShellbarSizeClasses(page);
        expect(class1024).toEqual(['fd-shellbar--l']);
        await page.setViewportSize({ width: 470, height: 900 });
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
        const class470Back = await getShellbarSizeClasses(page);
        expect(class470Back).toEqual(['fd-shellbar--s']);
    });
    test('keeps Search inline when size m is pinned', async ({ page }) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct', size: 'm' });
        const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
        if (await openSearchBtn.isVisible().catch(() => false)) {
            await openSearchBtn.click();
        }
        await expect(input(page)).toBeVisible();
        await expect(cancelButton(page)).toBeHidden();
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--m']);
    });

    test('l with 347px free opens the replacement (overflow mode)', async ({ page }) => {
        await page.setViewportSize({ width: 1046, height: 900 });
        await goTo(page, { mode: 'overflow' });

        await settleAtFloor(page, 347, 1046);

        await page.getByRole('button', { name: 'Open Search' }).click();
        await expect(cancelButton(page)).toBeVisible();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--s']);
        expect(await nonSearchFocusables(page)).toHaveLength(0);
        await expect(input(page)).toBeFocused();
    });

    test('keeps Search inline with 348px of free space', async ({ page }) => {
        await page.setViewportSize({ width: 1047, height: 900 });
        await goTo(page, { mode: 'overflow' });

        await settleAtFloor(page, 348, 1047);

        await page.getByRole('button', { name: 'Open Search' }).click();

        await expect(input(page)).toBeVisible();
        await expect(cancelButton(page)).toBeHidden();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);
    });

    test('opens the replacement at 600px in auto m', async ({ page }) => {
        await page.setViewportSize({ width: 600, height: 900 });
        await goTo(page, { mode: 'direct' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeGreaterThanOrEqual(600);
        expect(hostWidth).toBeLessThan(601);
        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--m']);

        await page.getByRole('button', { name: 'Open Search' }).click();
        await expect(cancelButton(page)).toBeVisible();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--s']);
    });

    test('keeps Search inline at 601px in auto l when it fits', async ({ page }) => {
        await page.setViewportSize({ width: 601, height: 900 });
        await goTo(page, { mode: 'direct' });

        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);
        const available = await availableSearchSpace(page);
        expect(available).toBeGreaterThanOrEqual(348);

        await page.getByRole('button', { name: 'Open Search' }).click();

        await expect(input(page)).toBeVisible();
        await expect(cancelButton(page)).toBeHidden();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);
    });
});

test.describe('core/shellbar responsive focus', () => {
    test('returns focus to the overflow trigger after Cancel', async ({ page }) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
        await expect(overflowTrigger).toBeVisible();
        await overflowTrigger.click();
        const searchRow = page.getByRole('menuitem', { name: 'Search' });
        await expect(searchRow).toBeVisible({ timeout: 2000 });
        await searchRow.click();
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });
        await cancelButton(page).focus();
        await expect(cancelButton(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(overflowTrigger).toBeVisible({ timeout: 3000 });
        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--m']);
        await expect(overflowTrigger).toBeFocused();
    });
    test('restores overflow-trigger focus after resizing across breakpoints', async ({ page }) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
        await expect(overflowTrigger).toBeVisible();
        await overflowTrigger.focus();
        await expect(overflowTrigger).toBeFocused();
        await page.setViewportSize({ width: 1024, height: 900 });
        await expect(overflowTrigger).not.toBeVisible({ timeout: 2000 });
        await page.setViewportSize({ width: 470, height: 900 });
        await expect(overflowTrigger).toBeVisible({ timeout: 2000 });
        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--m']);
        await expect(overflowTrigger).toBeFocused();
    });
    test('keeps focus on another action during responsive resizing', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await goTo(page, { mode: 'direct' });

        const settingsBtn = page.getByRole('button', { name: 'Settings' });
        await expect(settingsBtn).toBeVisible();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--xl']);

        await settingsBtn.focus();
        await expect(settingsBtn).toBeFocused();
        await page.setViewportSize({ width: 800, height: 900 });
        await expect.poll(() => getShellbarSizeClasses(page), { timeout: 3000 }).toEqual(['fd-shellbar--l']);
        await page.setViewportSize({ width: 1280, height: 900 });
        await expect.poll(() => getShellbarSizeClasses(page), { timeout: 3000 }).toEqual(['fd-shellbar--xl']);
        await expect(settingsBtn).toBeFocused();
    });
});
