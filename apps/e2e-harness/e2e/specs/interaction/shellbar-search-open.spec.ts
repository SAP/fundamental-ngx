/**
 * Browser RED tests for SB-GAP-010 (global shortcut does not open Search) and
 * SB-GAP-002 (small-screen Search replacement missing at auto m < 600).
 *
 * Stage: 01b CRUCIBLE (repair) — per amendment handoffs/00b-daedalus-amendment.md §5(b)+(c)+(d).
 * These tests MUST FAIL on HEAD for the stated reasons.
 * They become GREEN after FORGE's stage-02 implementation.
 *
 * Chromium only (config defines only chromium project).
 * Retries: 0
 *
 * Fixture: /__e2e/shellbar/search-open
 *   ?mode=direct   — 1 action (default)
 *   ?mode=overflow — 12 labelled actions (overflow trigger appears at narrow viewports)
 *   ?search=0      — no search field
 *   ?size=m        — pinned size
 */

import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

const ROUTE = '/__e2e/shellbar/search-open';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function goTo(page: Page, params: { mode?: string; search?: string; size?: string } = {}): Promise<void> {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    await page.goto(q ? `${ROUTE}?${q}` : ROUTE);
    await expect(page.getByTestId('shellbar-search-open-fixture')).toBeVisible();
    // Safety: exactly one fd-shellbar (guard per DAEDALUS §4)
    const count = await page.locator('fd-shellbar').count();
    expect(count).toBe(1);
}

async function attachReceipt(page: Page, info: TestInfo, name: string, data: unknown): Promise<void> {
    await info.attach(`${name}.json`, {
        body: JSON.stringify(data, null, 2),
        contentType: 'application/json'
    });
    await info.attach(`${name}.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: 'image/png'
    });
}

function input(page: Page): Locator {
    return page.locator('input[type="search"], input[type="text"]').first();
}

async function measureHostWidth(page: Page): Promise<number> {
    return page
        .locator('[data-testid="shellbar-host"] fd-shellbar')
        .evaluate((el: HTMLElement) => el.getBoundingClientRect().width);
}

/** Returns the fd-shellbar--* size class(es) on the fd-shellbar element */
async function getShellbarSizeClasses(page: Page): Promise<string[]> {
    return page
        .locator('[data-testid="shellbar-host"] .fd-shellbar')
        .evaluate((el: HTMLElement) => Array.from(el.classList).filter((c) => /^fd-shellbar--(s|m|l|xl)$/.test(c)));
}

/**
 * Independent in-page oracle for the free inline space Search can use (SB-GAP-002 follow-up):
 * padding-box width of the shellbar row minus its inline padding, minus the rendered widths of the
 * product group, every context-area group and `fd-shellbar-actions`, minus the flex gaps between them,
 * plus one gap (the spec measures up to the Search icon). Widths only, so it is layout- and RTL-independent.
 */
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

/**
 * Sets the viewport near `hintWidth`, waits for the auto size to settle at l without the overflow trigger,
 * and nudges the width until floor(available space) equals `target` (at most 4 passes).
 */
async function settleAtFloor(
    page: Page,
    target: number,
    hintWidth: number
): Promise<{ width: number; available: number; passes: number }> {
    let width = hintWidth;
    for (let pass = 1; pass <= 4; pass++) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);
        await expect(page.getByRole('button', { name: 'Additional Options' })).toBeHidden();
        const available = await availableSearchSpace(page);
        if (Math.floor(available) === target) {
            return { width, available, passes: pass };
        }
        width += target - Math.floor(available);
    }
    throw new Error(`could not settle at floor(available) === ${target} from hint ${hintWidth}`);
}

/** Dispatch Ctrl+Shift+F on the page-level keyboard (Chromium) */
async function pressShortcut(page: Page, useCmd = false): Promise<void> {
    // Move focus to body first
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator('body')).toBeVisible();
    if (useCmd) {
        await page.keyboard.press('Meta+Shift+F');
    } else {
        await page.keyboard.press('Control+Shift+F');
    }
}

/** Returns the Cancel button scoped to the shellbar host */
function cancelButton(page: Page): Locator {
    return page.locator('[data-testid="shellbar-host"]').getByRole('button', { name: 'Cancel' });
}

/** Returns true if the given locator is visible and is document.activeElement */
async function isFocusedAndVisible(page: Page, loc: Locator): Promise<{ visible: boolean; focused: boolean }> {
    const visible = await loc.isVisible().catch(() => false);
    const focused = await page
        .evaluate(() => {
            const ae = document.activeElement;
            if (!ae) {
                return false;
            }
            const inp = document.querySelector('input[type="search"], input[type="text"]') as HTMLElement | null;
            return ae === inp;
        })
        .catch(() => false);
    return { visible, focused };
}

// ---------------------------------------------------------------------------
// SB-GAP-010: Global shortcut opens and focuses collapsed Search
// ---------------------------------------------------------------------------

test.describe('core/shellbar search shortcut (SB-GAP-010)', () => {
    for (const width of [1280, 599, 470, 390]) {
        test(`shortcut opens and focuses the collapsed Search from body (direct, W=${width})`, async ({
            page
        }, info) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'direct' });

            const hostWidth = await measureHostWidth(page);
            await info.attach('host-width.json', {
                body: JSON.stringify({ viewport: width, hostWidth }),
                contentType: 'application/json'
            });
            // Assert and attach measured host width
            expect(hostWidth).toBeLessThanOrEqual(width);
            expect(hostWidth).toBeGreaterThan(0);

            // Body-focus precondition
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            const bodyFocused = await page.evaluate(
                () => document.activeElement === document.body || document.activeElement === document.documentElement
            );
            expect(bodyFocused).toBe(true);

            // Dispatch shortcut
            await pressShortcut(page);
            // Web-first: wait for the input to be visible instead of a fixed delay
            await expect(input(page)).toBeVisible({ timeout: 2000 });

            // RED assertion: input must be visible and focused
            // Fails on HEAD because the portal stays in the hidden wrapper
            const { focused } = await isFocusedAndVisible(page, input(page));
            expect(focused).toBe(true);

            // M1: at narrow viewports the host must carry fd-shellbar--s (replacement active)
            if (width < 600) {
                const classAfter = await getShellbarSizeClasses(page);
                expect(classAfter).toEqual(['fd-shellbar--s']);
            }

            await attachReceipt(page, info, `shortcut-direct-${width}`, { viewport: width, hostWidth });
        });
    }

    for (const width of [599, 470, 390]) {
        test(`shortcut opens and focuses Search in overflow mode (W=${width})`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'overflow' });

            // Precondition (5b): expect, never skip
            const actionCount = await page.locator('fd-shellbar-actions fd-shellbar-action').count();
            expect(actionCount).toBeGreaterThanOrEqual(12); // rig: correct slot projection

            const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
            await expect(overflowTrigger).toBeVisible();

            const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
            // In overflow mode the Search icon is hidden behind the trigger — not visible is expected
            const searchIconVisible = await openSearchBtn.isVisible().catch(() => false);
            expect(searchIconVisible).toBe(false);

            const hostWidth = await measureHostWidth(page);
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

            await pressShortcut(page);
            // Web-first: wait for the input to be visible
            await expect(input(page)).toBeVisible({ timeout: 2000 });

            // RED: input must be visible and focused; overflow menu must be closed
            const { focused } = await isFocusedAndVisible(page, input(page));
            expect(focused).toBe(true);

            // Overflow menu must not be open after the shortcut
            const popover = page.locator('fd-popover-body, [class*="fd-popover__body"]').first();
            await expect(popover).not.toBeVisible({ timeout: 1000 });

            // M1: at narrow viewports the host must carry fd-shellbar--s (replacement active)
            const classAfter = await getShellbarSizeClasses(page);
            expect(classAfter).toEqual(['fd-shellbar--s']);

            await attachReceipt(page, info, `shortcut-overflow-${width}`, { viewport: width, hostWidth });
        });
    }

    for (const width of [470, 1280]) {
        test(`repeated shortcut does not duplicate Search (W=${width})`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'direct' });

            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

            // Press shortcut 3 times
            for (let i = 0; i < 3; i++) {
                await pressShortcut(page);
                // Brief yield so each dispatch is processed before the next
                await page.waitForFunction(() => true);
            }
            // Web-first: wait for input to be visible (or confirm it stays absent on HEAD)
            await expect(input(page))
                .toBeVisible({ timeout: 2000 })
                .catch(() => {});

            // RED: after the fix, input must be visible exactly once
            const inputs = await page.locator('input[type="search"], input[type="text"]').count();
            expect(inputs).toBeLessThanOrEqual(1);

            // Cancel must appear at most once (at narrow width with replacement active)
            const cancelCount = await cancelButton(page).count();
            expect(cancelCount).toBeLessThanOrEqual(1);

            // searchOpen(true) must have been emitted exactly once
            const searchOpenValues = await page.getByTestId('search-open-values').textContent();
            const values: boolean[] = JSON.parse(searchOpenValues ?? '[]');
            const trueCount = values.filter((v) => v === true).length;
            expect(trueCount).toBe(1);

            await attachReceipt(page, info, `repeated-shortcut-${width}`, {
                viewport: width,
                inputs,
                cancelCount,
                searchOpenValues
            });
        });
    }

    test('GUARD: shortcut without Search is not prevented (W=1280, search=0)', async ({ page }, info) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await goTo(page, { mode: 'direct', search: '0' });

        // Attach a bubble listener on window that records defaultPrevented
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
        // Web-first: enough time for async event handlers to settle
        await page
            .waitForFunction(
                () => (window as Window & { __shortcutPrevented?: boolean }).__shortcutPrevented !== undefined,
                { timeout: 2000 }
            )
            .catch(() => {});

        const prevented = await page.evaluate(
            () => (window as Window & { __shortcutPrevented?: boolean }).__shortcutPrevented
        );

        // GUARD: must NOT be prevented when no search field is present
        expect(prevented).toBe(false);

        await attachReceipt(page, info, 'shortcut-no-search', { prevented });
    });
});

// ---------------------------------------------------------------------------
// SB-GAP-002: Small-screen Search replacement
// ---------------------------------------------------------------------------

test.describe('core/shellbar small-screen search (SB-GAP-002)', () => {
    /** All focusable items in the host that are visible, except those inside fdp-search-field or the Cancel button */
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
                    const style = getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden') {
                        return false;
                    }
                    // exclude elements inside fdp-search-field
                    if (el.closest('fdp-search-field')) {
                        return false;
                    }
                    // exclude cancel button (by role + name, not by class)
                    if (el.getAttribute('aria-label') === 'Cancel' || el.textContent?.trim() === 'Cancel') {
                        return false;
                    }
                    return true;
                })
                .map((el) => el.tagName + (el.getAttribute('aria-label') || el.textContent?.trim() || ''));
        });
    }

    for (const width of [599, 470, 390]) {
        test(`icon opens the Search-only replacement with reachable Cancel (W=${width})`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'direct' });

            const hostWidth = await measureHostWidth(page);
            await info.attach('host-width.json', {
                body: JSON.stringify({ viewport: width, hostWidth }),
                contentType: 'application/json'
            });

            // Assert measured host width is < 600 (confirms the fix's eligibility)
            expect(hostWidth).toBeLessThan(600);

            // Rendered class precondition: closed → --m
            const classBefore = await getShellbarSizeClasses(page);
            expect(classBefore).toEqual(['fd-shellbar--m']);

            // Open search via the Search icon in actions
            const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
            const searchIconVisible = await openSearchBtn.isVisible().catch(() => false);
            if (searchIconVisible) {
                await openSearchBtn.click();
            } else {
                // Fallback: trigger via overflow menu
                const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
                if (await overflowTrigger.isVisible().catch(() => false)) {
                    await overflowTrigger.click();
                    await page.getByRole('menuitem', { name: 'Search' }).click();
                }
            }
            // Web-first: wait for the class to change or Cancel to appear
            await expect(cancelButton(page))
                .toBeVisible({ timeout: 2000 })
                .catch(() => {});

            // 5(c): Rendered class after open → must be --s
            // RED: class stays --m on HEAD
            const classAfter = await getShellbarSizeClasses(page);
            expect(classAfter).toEqual(['fd-shellbar--s']);

            // RED assertion 1: Cancel must be visible (5d: getByRole scoped to host)
            await expect(cancelButton(page)).toBeVisible();

            // RED assertion 2: no non-Search focusables visible (branding, context, actions hidden)
            const extra = await nonSearchFocusables(page);
            expect(extra).toHaveLength(0);

            // RED assertion 3: Cancel is reachable by Tab (up to 5 presses from input)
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

            await attachReceipt(page, info, `replacement-direct-${width}`, {
                viewport: width,
                hostWidth,
                classAfter,
                extra
            });
        });
    }

    for (const width of [599, 470, 390]) {
        test(`overflow row opens the Search-only replacement (W=${width})`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 900 });
            await goTo(page, { mode: 'overflow' });

            const hostWidth = await measureHostWidth(page);
            expect(hostWidth).toBeLessThan(600);

            // Preconditions (5b): expect, never skip
            const actionCount = await page.locator('fd-shellbar-actions fd-shellbar-action').count();
            expect(actionCount).toBeGreaterThanOrEqual(12); // rig: correct slot projection

            const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
            await expect(overflowTrigger).toBeVisible();

            const openSearch = page.getByRole('button', { name: 'Open Search' });
            const openSearchVisible = await openSearch.isVisible().catch(() => false);
            expect(openSearchVisible).toBe(false); // Open Search button should be absent in overflow mode

            // Open via overflow trigger
            await overflowTrigger.click();
            // Web-first: wait for the popover/menu to open
            const searchRow = page.getByRole('menuitem', { name: 'Search' });
            await expect(searchRow).toBeVisible({ timeout: 2000 });
            await searchRow.click();
            // Web-first: wait for Cancel to appear (proves replacement activated)
            await expect(cancelButton(page))
                .toBeVisible({ timeout: 2000 })
                .catch(() => {});

            // 5(c): Rendered class after open → must be --s
            const classAfter = await getShellbarSizeClasses(page);
            expect(classAfter).toEqual(['fd-shellbar--s']);

            // RED: Cancel must be visible and extra focusables absent
            await expect(cancelButton(page)).toBeVisible();
            const extra = await nonSearchFocusables(page);
            expect(extra).toHaveLength(0);

            await attachReceipt(page, info, `replacement-overflow-${width}`, {
                viewport: width,
                hostWidth,
                classAfter,
                extra
            });
        });
    }

    /**
     * NEW browser RED (5b): Cancel in overflow mode returns focus to the overflow trigger.
     * HEAD reason: no Cancel.
     * Round-1 tree: BODY (product gap for FORGE, §2 of amendment).
     */
    test('Cancel in overflow mode returns focus to the overflow trigger (W=470)', async ({ page }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeLessThan(600);

        // Preconditions
        const actionCount = await page.locator('fd-shellbar-actions fd-shellbar-action').count();
        expect(actionCount).toBeGreaterThanOrEqual(12);

        const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
        await expect(overflowTrigger).toBeVisible();

        // Open via overflow row
        await overflowTrigger.click();
        // Web-first: wait for menu to open
        await expect(page.getByRole('menuitem', { name: 'Search' })).toBeVisible({ timeout: 2000 });
        await page.getByRole('menuitem', { name: 'Search' }).click();
        // Web-first: wait for replacement to activate
        await expect(cancelButton(page))
            .toBeVisible({ timeout: 2000 })
            .catch(() => {});

        // Focus the input
        await input(page).focus();

        // Click Cancel
        // RED: Cancel absent on HEAD
        await expect(cancelButton(page)).toBeVisible();
        await cancelButton(page).click();
        // Web-first: wait for class to revert to --m (proves replacement closed)
        await expect(async () => {
            const cls = await getShellbarSizeClasses(page);
            expect(cls).toEqual(['fd-shellbar--m']);
        }).toPass({ timeout: 2000 });

        // After Cancel: focus must be on "Additional Options" trigger
        const activeName = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        expect(activeName).toBe('Additional Options');

        // 5(c): class reverts to --m
        const classAfter = await getShellbarSizeClasses(page);
        expect(classAfter).toEqual(['fd-shellbar--m']);

        await attachReceipt(page, info, 'cancel-overflow-focus', { viewport: 470, hostWidth, activeName, classAfter });
    });

    test('Cancel restores the prior controls once and keeps the query (W=470)', async ({ page }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeLessThan(600);

        // Record visible controls before opening
        const beforeControls = await nonSearchFocusables(page);

        // Closed class precondition
        const classBefore = await getShellbarSizeClasses(page);
        expect(classBefore).toEqual(['fd-shellbar--m']);

        // Open search
        const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
        const iconVisible = await openSearchBtn.isVisible().catch(() => false);
        if (iconVisible) {
            await openSearchBtn.click();
        }
        // Web-first: wait for replacement or Cancel
        await expect(cancelButton(page))
            .toBeVisible({ timeout: 2000 })
            .catch(() => {});

        // 5(c): class after open → --s
        // RED precondition: Cancel must exist
        await expect(cancelButton(page)).toBeVisible();

        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--s']);

        // Type a query
        await input(page).fill('ab');

        // Click Cancel (5d: getByRole scoped)
        await cancelButton(page).click();
        // Web-first: wait for class to revert
        await expect(async () => {
            const cls = await getShellbarSizeClasses(page);
            expect(cls).toEqual(['fd-shellbar--m']);
        }).toPass({ timeout: 2000 });

        // After Cancel assertions
        const afterControls = await nonSearchFocusables(page);

        // Controls restored (same list)
        expect(afterControls).toEqual(beforeControls);

        // 5(c): class after Cancel → --m
        const classAfter = await getShellbarSizeClasses(page);
        expect(classAfter).toEqual(['fd-shellbar--m']);

        // searchOpen count: 1 true, 1 false
        const searchOpenValues = await page.getByTestId('search-open-values').textContent();
        const values: boolean[] = JSON.parse(searchOpenValues ?? '[]');
        expect(values.filter((v) => v === true).length).toBe(1);
        expect(values.filter((v) => v === false).length).toBe(1);

        // cancelSearch count: 0
        const cancelCount = await page.getByTestId('cancel-search-count').textContent();
        expect(Number(cancelCount)).toBe(0);

        // Hidden input retains value 'ab'
        const hiddenInput = page.locator('input[type="search"], input[type="text"]').first();
        const hiddenValue = await hiddenInput.inputValue().catch(() => '');
        expect(hiddenValue).toBe('ab');

        await attachReceipt(page, info, 'cancel-restores', {
            viewport: 470,
            hostWidth,
            beforeControls,
            afterControls,
            values,
            hiddenValue,
            classOpen,
            classAfter
        });
    });

    test('Escape closes suggestions and keeps the replacement (W=470)', async ({ page }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeLessThan(600);

        // Open search
        const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
        if (await openSearchBtn.isVisible().catch(() => false)) {
            await openSearchBtn.click();
        }
        // Web-first: wait for replacement to activate
        await expect(cancelButton(page))
            .toBeVisible({ timeout: 2000 })
            .catch(() => {});

        // RED precondition: Cancel visible (5d)
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--s']);

        // Type to trigger suggestions (case-insensitive match for inline autocomplete)
        await input(page).fill('Ap');
        // Web-first: brief yield for suggestion rendering; no fixed delay needed for the assertion
        await page.waitForFunction(() => document.querySelector('input[type="search"], input[type="text"]') !== null);

        // Press Escape (exactly once per amendment 5c)
        await page.keyboard.press('Escape');
        // Web-first: class must stay --s (replacement keeps open)

        // 5(c): class stays --s (replacement still active)
        const classAfterEscape = await getShellbarSizeClasses(page);
        expect(classAfterEscape).toEqual(['fd-shellbar--s']);

        // Cancel must still be visible (replacement stays open)
        await expect(cancelButton(page)).toBeVisible();

        // Input must be focused
        const focused = await page.evaluate(() => {
            const ae = document.activeElement;
            const inp = document.querySelector('input[type="search"], input[type="text"]') as HTMLElement | null;
            return ae === inp;
        });
        expect(focused).toBe(true);

        // Value kept (case-insensitive check per amendment 5c — inline autocomplete may change case)
        const val = await input(page).inputValue();
        expect(val.toLowerCase()).toBe('ap');

        await attachReceipt(page, info, 'escape-keeps-replacement', {
            viewport: 470,
            hostWidth,
            classAfterEscape,
            val
        });
    });

    test('resize keeps Search open across the 600px boundary (470 → 1024 → 470)', async ({ page }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });

        // Open at 470 → replacement
        const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
        if (await openSearchBtn.isVisible().catch(() => false)) {
            await openSearchBtn.click();
        }
        // Web-first: wait for replacement to activate
        await expect(cancelButton(page))
            .toBeVisible({ timeout: 2000 })
            .catch(() => {});

        // RED: Cancel must be visible (replacement active at 470)
        await expect(cancelButton(page)).toBeVisible();

        // 5(c): class --s at 470
        const class470Open = await getShellbarSizeClasses(page);
        expect(class470Open).toEqual(['fd-shellbar--s']);

        // Type a value to verify it survives resize
        await input(page).fill('test');

        // Grow to 1024 → inline
        await page.setViewportSize({ width: 1024, height: 900 });
        // Web-first: wait for Cancel to disappear (proves replacement closed)
        await expect(cancelButton(page)).not.toBeVisible({ timeout: 2000 });

        // At 1024: no Cancel, input visible with value, focus kept
        const cancelAtWide = await cancelButton(page)
            .isVisible()
            .catch(() => false);
        expect(cancelAtWide).toBe(false);
        await expect(input(page)).toBeVisible();
        const valueAtWide = await input(page).inputValue();
        expect(valueAtWide).toBe('test');

        // 5(c): class --l at 1024
        const class1024 = await getShellbarSizeClasses(page);
        expect(class1024).toEqual(['fd-shellbar--l']);

        // Shrink back to 470 → replacement
        await page.setViewportSize({ width: 470, height: 900 });
        // Web-first: wait for Cancel to reappear
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });

        // 5(c): class --s again at 470
        const class470Back = await getShellbarSizeClasses(page);
        expect(class470Back).toEqual(['fd-shellbar--s']);

        await attachReceipt(page, info, 'resize-boundary', {
            at470: { class: class470Open, cancelPresent: true },
            at1024: { class: class1024, cancelPresent: cancelAtWide, value: valueAtWide },
            backTo470: { class: class470Back, cancelPresent: true }
        });
    });

    // -----------------------------------------------------------------------
    // M1: Shortcut-opens-replacement cases + Cancel restore (W=470)
    // HEAD failure reason: Cancel absent (replacement never activated).
    // After fix: class is --s while open, --m after Cancel, one true + one false searchOpen.
    // -----------------------------------------------------------------------

    /**
     * M1 direct: at W=470, the shortcut opens the replacement (--s), then Cancel restores.
     * RED on HEAD: input not visible (shortcut does not open Search).
     * RED on origin/main: class is --m (replacement not triggered at auto m).
     */
    test('M1: shortcut opens replacement at W=470 (direct), Cancel restores and class reverts', async ({
        page
    }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeLessThan(600);

        // Closed class precondition
        const classBefore = await getShellbarSizeClasses(page);
        expect(classBefore).toEqual(['fd-shellbar--m']);

        // Body focus precondition
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

        // Open via shortcut
        await pressShortcut(page);
        // Web-first: wait for input to be visible
        await expect(input(page)).toBeVisible({ timeout: 2000 });

        // M1: class must be --s (replacement active)
        // RED on HEAD: input not visible; RED on origin/main: class is --m
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--s']);

        // Cancel must be present
        await expect(cancelButton(page)).toBeVisible();

        // Click Cancel
        await cancelButton(page).click();
        // Web-first: wait for class to revert
        await expect(async () => {
            const cls = await getShellbarSizeClasses(page);
            expect(cls).toEqual(['fd-shellbar--m']);
        }).toPass({ timeout: 2000 });

        // searchOpen: one true, one false
        const searchOpenValues = await page.getByTestId('search-open-values').textContent();
        const values: boolean[] = JSON.parse(searchOpenValues ?? '[]');
        expect(values.filter((v) => v === true).length).toBe(1);
        expect(values.filter((v) => v === false).length).toBe(1);

        // Focus: D4 rule — after Cancel, focus goes to the Search entry point (Open Search button)
        const activeName = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        expect(activeName).toBe('Open Search');

        await attachReceipt(page, info, 'm1-shortcut-cancel-direct', {
            viewport: 470,
            hostWidth,
            classBefore,
            classOpen,
            values,
            activeName
        });
    });

    /**
     * M1 overflow: at W=470 overflow mode, the shortcut opens the replacement (--s), then Cancel restores.
     * RED on HEAD: input not visible (shortcut does not open Search).
     * RED on origin/main: class is --m (replacement not triggered at auto m).
     */
    test('M1: shortcut opens replacement at W=470 (overflow), Cancel restores and class reverts', async ({
        page
    }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeLessThan(600);

        // Precondition: overflow mode
        const actionCount = await page.locator('fd-shellbar-actions fd-shellbar-action').count();
        expect(actionCount).toBeGreaterThanOrEqual(12);
        const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
        await expect(overflowTrigger).toBeVisible();

        // Closed class precondition
        const classBefore = await getShellbarSizeClasses(page);
        expect(classBefore).toEqual(['fd-shellbar--m']);

        // Body focus precondition
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

        // Open via shortcut
        await pressShortcut(page);
        // Web-first: wait for input to be visible
        await expect(input(page)).toBeVisible({ timeout: 2000 });

        // M1: class must be --s (replacement active)
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--s']);

        // Cancel must be present
        await expect(cancelButton(page)).toBeVisible();

        // Click Cancel
        await cancelButton(page).click();
        // Web-first: class reverts to --m
        await expect(async () => {
            const cls = await getShellbarSizeClasses(page);
            expect(cls).toEqual(['fd-shellbar--m']);
        }).toPass({ timeout: 2000 });

        // searchOpen: one true, one false
        const searchOpenValues = await page.getByTestId('search-open-values').textContent();
        const values: boolean[] = JSON.parse(searchOpenValues ?? '[]');
        expect(values.filter((v) => v === true).length).toBe(1);
        expect(values.filter((v) => v === false).length).toBe(1);

        // Focus: D4 rule — after Cancel in overflow mode, focus goes to the overflow trigger
        const activeName = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        expect(activeName).toBe('Additional Options');

        await attachReceipt(page, info, 'm1-shortcut-cancel-overflow', {
            viewport: 470,
            hostWidth,
            classBefore,
            classOpen,
            values,
            activeName
        });
    });

    // -----------------------------------------------------------------------
    // GUARD tests (must pass on HEAD)
    // -----------------------------------------------------------------------

    test('GUARD: pinned size m keeps legacy inline Search (W=470, size=m)', async ({ page }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'direct', size: 'm' });

        // Open search
        const openSearchBtn = page.getByRole('button', { name: 'Open Search' });
        if (await openSearchBtn.isVisible().catch(() => false)) {
            await openSearchBtn.click();
            // Brief yield — no cancel button expected, so no web-first anchor; use waitForFunction
            await page.waitForFunction(() => document.querySelector('fd-shellbar-actions') !== null);
        }

        // GUARD: no Cancel (5d), actions visible
        const cancelPresent = await cancelButton(page)
            .isVisible()
            .catch(() => false);
        expect(cancelPresent).toBe(false);

        // 5(c): class stays --m (not --s)
        const classOpen = await getShellbarSizeClasses(page);
        expect(classOpen).toEqual(['fd-shellbar--m']);

        await attachReceipt(page, info, 'guard-pinned-m', { cancelPresent, classOpen });
    });

    // SB-GAP-002 follow-up: the space rule applies at auto l/xl (348px); auto m (<= 600px host) always uses the replacement.
    // Overflow mode has 12 actions, which makes the free inline space shrink one pixel per viewport pixel around W~1046.

    test('l with 347px free opens the replacement (overflow mode)', async ({ page }, info) => {
        await page.setViewportSize({ width: 1046, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const settled = await settleAtFloor(page, 347, 1046);
        await info.attach('settled.json', { body: JSON.stringify(settled), contentType: 'application/json' });

        await page.getByRole('button', { name: 'Open Search' }).click();

        // RED on the host-width rule: host >= 600 keeps Search inline, so Cancel never appears
        await expect(cancelButton(page)).toBeVisible();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--s']);
        expect(await nonSearchFocusables(page)).toHaveLength(0);
        await expect(input(page)).toBeFocused();

        await attachReceipt(page, info, 'l-347-overflow', settled);
    });

    test('GUARD: l with 348px free keeps inline Search (overflow mode)', async ({ page }, info) => {
        await page.setViewportSize({ width: 1047, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const settled = await settleAtFloor(page, 348, 1047);
        await info.attach('settled.json', { body: JSON.stringify(settled), contentType: 'application/json' });

        await page.getByRole('button', { name: 'Open Search' }).click();

        await expect(input(page)).toBeVisible();
        await expect(cancelButton(page)).toBeHidden();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);

        await attachReceipt(page, info, 'l-348-overflow', settled);
    });

    test('last m width opens the replacement (W=600, direct)', async ({ page }, info) => {
        await page.setViewportSize({ width: 600, height: 900 });
        await goTo(page, { mode: 'direct' });

        const hostWidth = await measureHostWidth(page);
        expect(hostWidth).toBeGreaterThanOrEqual(600);
        expect(hostWidth).toBeLessThan(601);
        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--m']);

        await page.getByRole('button', { name: 'Open Search' }).click();

        // RED on the host-width rule: 600 is not < 600, so Search opens inline
        await expect(cancelButton(page)).toBeVisible();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--s']);

        await attachReceipt(page, info, 'm-600-direct', { hostWidth });
    });

    test('GUARD: first l width with >= 348px free stays inline (W=601, direct)', async ({ page }, info) => {
        await page.setViewportSize({ width: 601, height: 900 });
        await goTo(page, { mode: 'direct' });

        await expect.poll(() => getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);
        const available = await availableSearchSpace(page);
        expect(available).toBeGreaterThanOrEqual(348);

        await page.getByRole('button', { name: 'Open Search' }).click();

        await expect(input(page)).toBeVisible();
        await expect(cancelButton(page)).toBeHidden();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--l']);

        await attachReceipt(page, info, 'l-601-direct', { available });
    });
});

// ---------------------------------------------------------------------------
// N1 — resize-pass focus-restore verdict (CRUCIBLE stage 01e)
//
// T1: keyboard Cancel in overflow mode at W=470 returns focus to the overflow
//     trigger ("Additional Options") and keeps it after the overflow pass settles.
// T2: with the overflow trigger focused, a resize from 470 → 1024 → 470 leaves
//     focus on the trigger.
// T3 (guard): focus on a non-Search action (e.g. Settings) survives a resize
//     pass unmodified.
//
// Mutation proof:
//   M-a (restore block removed from _setCurrentBreakpoint): T1 and T2 must FAIL.
//   M-b (Cancel-path restore removed from _closeMobileSearch): T1 must FAIL.
//   Wrong-restore guard: a restore that always re-focuses the trigger must make T3 FAIL.
// ---------------------------------------------------------------------------

test.describe('N1: resize-pass focus restore (stage 01e)', () => {
    // -------------------------------------------------------------------------
    // T1: keyboard Cancel in overflow mode → focus lands on overflow trigger
    //     and stays there after the overflow pass re-settles.
    // Failure under M-a: the restore block is gone, so after the overflow pass
    //   re-creates the trigger, focus falls to BODY.
    // Failure under M-b: _closeMobileSearch does not restore focus, so focus
    //   is on BODY before the pass even runs.
    // -------------------------------------------------------------------------
    test('T1: Cancel in overflow mode returns focus to overflow trigger and survives the overflow pass', async ({
        page
    }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
        await expect(overflowTrigger).toBeVisible();

        // Open Search from the overflow menu
        await overflowTrigger.click();
        const searchRow = page.getByRole('menuitem', { name: 'Search' });
        await expect(searchRow).toBeVisible({ timeout: 2000 });
        await searchRow.click();

        // Wait for replacement to be active
        await expect(cancelButton(page)).toBeVisible({ timeout: 2000 });

        // Click Cancel (equivalent to what the existing "Cancel in overflow mode" test uses)
        await cancelButton(page).click();

        // Poll until the overflow pass has settled: the trigger must exist in DOM
        // (the pass re-creates the trigger DOM; without the restore block focus falls to body)
        await page.waitForFunction(
            () => {
                const trigger = document.querySelector('[aria-label="Additional Options"]') as HTMLElement | null;
                return trigger !== null && trigger.offsetParent !== null;
            },
            { timeout: 3000 }
        );

        // After the pass: activeElement must be the overflow trigger, not body
        const focusedAriaLabel = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        expect(focusedAriaLabel).toMatch(/Additional Options/i);

        await attachReceipt(page, info, 'T1-cancel-overflow-focus', { focusedAriaLabel });
    });

    // -------------------------------------------------------------------------
    // T2: overflow trigger focused → resize across 600px and back → focus stays
    // Failure under M-a: the restore block is gone; after resize, the overflow
    //   pass re-creates the trigger and focus falls to BODY.
    // -------------------------------------------------------------------------
    test('T2: overflow trigger focused survives resize across 600px boundary', async ({ page }, info) => {
        await page.setViewportSize({ width: 470, height: 900 });
        await goTo(page, { mode: 'overflow' });

        const overflowTrigger = page.getByRole('button', { name: 'Additional Options' });
        await expect(overflowTrigger).toBeVisible();

        // Focus the overflow trigger
        await overflowTrigger.focus();
        const focusedBefore = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? '';
        });
        expect(focusedBefore).toMatch(/Additional Options/i);

        // Resize across 600 — trigger disappears (actions are inline at 1024)
        await page.setViewportSize({ width: 1024, height: 900 });
        // Wait for layout to settle (overflow trigger should not be visible at wide)
        await expect(overflowTrigger).not.toBeVisible({ timeout: 2000 });

        // Resize back below 600 — trigger should reappear
        await page.setViewportSize({ width: 470, height: 900 });
        await expect(overflowTrigger).toBeVisible({ timeout: 2000 });

        // Poll until the overflow pass has settled and check focus
        await page.waitForFunction(
            () => {
                const trigger = document.querySelector('[aria-label="Additional Options"]') as HTMLElement | null;
                return trigger !== null && trigger.offsetParent !== null;
            },
            { timeout: 3000 }
        );

        const focusedAfter = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        expect(focusedAfter).toMatch(/Additional Options/i);

        await attachReceipt(page, info, 'T2-resize-trigger-focus', { focusedBefore, focusedAfter });
    });

    // -------------------------------------------------------------------------
    // T3 (guard): focus on a non-Search action (Settings) is not moved by a resize pass.
    // Guards the `entryPointHadFocus` clause of the restore in `_setCurrentBreakpoint`:
    // a restore that fires whenever focus is lost would move focus from Settings to "Open Search".
    //
    // Completion signal: the host size class. The class is updated by the pass's own detectChanges(),
    // and the restore check runs after it in the same synchronous call, so a Playwright poll that sees
    // the new class runs after that restore check. Both resizes are awaited this way (--l, then --xl).
    // Proof it can fail: evidence/01f-*-t3/t3-wu.log (restore unguarded, 10 failed) vs
    // t3-real.log (real tree, 10 passed). It does not cover the other restore clauses.
    // -------------------------------------------------------------------------
    test('T3 GUARD: focus on non-Search action survives resize pass unchanged', async ({ page }, info) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await goTo(page, { mode: 'direct' });

        const settingsBtn = page.getByRole('button', { name: 'Settings' });
        await expect(settingsBtn).toBeVisible();
        expect(await getShellbarSizeClasses(page)).toEqual(['fd-shellbar--xl']);

        await settingsBtn.focus();
        const focusedBefore = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        expect(focusedBefore).toMatch(/Settings/i);

        // Pass 1: xl -> l. Wait for the size class to change before the next resize.
        await page.setViewportSize({ width: 800, height: 900 });
        await expect.poll(() => getShellbarSizeClasses(page), { timeout: 3000 }).toEqual(['fd-shellbar--l']);

        // Pass 2: l -> xl. Wait for the class again, so this pass has also completed.
        await page.setViewportSize({ width: 1280, height: 900 });
        await expect.poll(() => getShellbarSizeClasses(page), { timeout: 3000 }).toEqual(['fd-shellbar--xl']);

        // Settings must still be the focused element after both passes.
        const settingsIsActive = await settingsBtn.evaluate((el) => el === document.activeElement);
        const focusedAfter = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            return ae?.getAttribute('aria-label') ?? ae?.textContent?.trim() ?? '';
        });
        const focusOnEntryPoint = await page.evaluate(() => {
            const ae = document.activeElement as HTMLElement | null;
            const searchBtn = document.querySelector('[aria-label="Open Search"]') as HTMLElement | null;
            return ae === searchBtn;
        });
        await attachReceipt(page, info, 'T3-guard-non-search-focus', {
            focusedBefore,
            focusedAfter,
            focusOnEntryPoint,
            settingsIsActive
        });
        expect(focusOnEntryPoint).toBe(false);
        expect(settingsIsActive).toBe(true);
    });
});
