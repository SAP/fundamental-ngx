import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../fixtures/base.fixture';
import { test as cspTest, expectNoStyleViolations, recordGeometry } from '../../fixtures/style-csp.fixture';

const MOBILE_ROUTE = 'core/side-panel/mobile';
const PHONE_VIEWPORT = { width: 375, height: 812 };

function tab(page: Page, label: string): Locator {
    // Tabs with a badge append its state to the accessible name ("Label Two, 5 items, New items added").
    return page.getByRole('menuitem', { name: new RegExp(`^${label}(,|$)`) });
}

async function scrollMain(page: Page, top: number): Promise<void> {
    await page.locator('.fd-side-panel__main-container').evaluate((element, value) => {
        element.scrollTop = value;
    }, top);
}

async function tabBarHeight(page: Page): Promise<number> {
    const box = await page.locator('.fd-side-panel__action-bar').boundingBox();
    return box?.height ?? 0;
}

test.describe('core/side-panel — mobile', () => {
    test.beforeEach(async ({ page, goto }) => {
        await page.setViewportSize(PHONE_VIEWPORT);
        await goto(MOBILE_ROUTE);
    });

    test('opens a tab full screen, Escape closes it and returns focus, ArrowRight moves along the bar', async ({
        page
    }) => {
        const labelTwo = tab(page, 'Label Two');
        await labelTwo.click();

        const header = page.locator('.fd-side-panel__content-panel-header');
        await expect(header.locator('.fd-side-panel__content-panel-title')).toHaveText('Label Two');
        await expect(header.locator('.fd-side-panel__content-panel-close')).toHaveAttribute('aria-label', 'Close');

        // The page content behind the full-screen panel is not focusable or readable; the tab bar stays live.
        const mainContainer = page.locator('.fd-side-panel__main-container');
        await expect(mainContainer).toHaveAttribute('inert', '');

        await page.keyboard.press('Escape');
        await expect(header).toHaveCount(0);
        await expect(mainContainer).not.toHaveAttribute('inert');
        await expect(labelTwo).toBeFocused();

        await page.keyboard.press('ArrowRight');
        await expect(tab(page, 'Label')).toBeFocused();
    });

    test('pressing Tab on a selected tab moves focus to the close button of the open content', async ({ page }) => {
        const labelTwo = tab(page, 'Label Two');
        await labelTwo.click();
        const close = page.locator('.fd-side-panel__content-panel-close');
        await expect(close).toBeVisible();
        await labelTwo.focus();
        await expect(labelTwo).toBeFocused();

        await page.keyboard.press('Tab');

        await expect(close).toBeFocused();

        await page.keyboard.press('Shift+Tab');

        await expect(labelTwo).toBeFocused();
    });

    test('scrolling the main content down hides the tab labels and scrolling back to the top shows them', async ({
        page
    }) => {
        await expect(tab(page, 'Group Name')).toBeVisible();
        const shownHeight = await tabBarHeight(page);

        await scrollMain(page, 300);
        await expect.poll(() => tabBarHeight(page)).toBeLessThan(shownHeight);
        // The shorter bar must not leave the top of the label text peeking out.
        await expect(tab(page, 'Group Name').locator('.fd-side-panel__action-label')).toHaveCSS('visibility', 'hidden');

        await scrollMain(page, 0);
        await expect.poll(() => tabBarHeight(page)).toBe(shownHeight);
        await expect(tab(page, 'Group Name').locator('.fd-side-panel__action-label')).toHaveCSS(
            'visibility',
            'visible'
        );
    });

    test('keeping the content scrolled to the very end keeps the labels hidden and the bar stable', async ({
        page
    }) => {
        const shownHeight = await tabBarHeight(page);

        // Hiding the labels shortens the bar and clamps the scroll position at the end; that clamp must not
        // read as scrolling up, or the labels flicker and the bar keeps resizing for as long as the user pushes.
        const heights: number[] = [];
        for (let i = 0; i < 20; i++) {
            await scrollMain(page, 1_000_000);
            await page.waitForTimeout(60);
            heights.push(await tabBarHeight(page));
        }

        const settled = heights.slice(8);
        expect(settled.every((height) => height === settled[0])).toBe(true);
        expect(settled[0]).toBeLessThan(shownHeight);
        await expect(tab(page, 'Group Name').locator('.fd-side-panel__action-label')).toHaveCSS('visibility', 'hidden');

        // A real scroll up from the end still brings the labels back.
        await scrollMain(page, 400);
        await expect.poll(() => tabBarHeight(page)).toBe(shownHeight);
    });

    test('opening and closing an item while scrolled to the end keeps the labels visible', async ({ page }) => {
        const shownHeight = await tabBarHeight(page);
        await scrollMain(page, 1_000_000);
        await expect.poll(() => tabBarHeight(page)).toBeLessThan(shownHeight);

        // Opening shows the labels; the panel taking the main content out of the flow and back moves its
        // scroll position, which must not read as the user scrolling down and hide them again.
        await tab(page, 'Label Two').click();
        await expect(page.locator('.fd-side-panel__content-panel-close')).toBeVisible();
        await page.locator('.fd-side-panel__content-panel-close').click();
        await expect(tab(page, 'Label Two')).toBeFocused();

        for (let i = 0; i < 10; i++) {
            await page.waitForTimeout(100);
            expect(await tabBarHeight(page)).toBe(shownHeight);
        }
        await expect(tab(page, 'Group Name').locator('.fd-side-panel__action-label')).toHaveCSS(
            'visibility',
            'visible'
        );
    });

    test('badges on the tabs stay inside the tab bar, with labels shown and hidden', async ({ page }) => {
        const insideBar = async (): Promise<void> => {
            const bar = await page.locator('.fd-side-panel__action-bar').boundingBox();
            // The first four tabs fit; the rest scroll sideways, out of the bar.
            for (const label of ['Group Name', 'Label Two', 'Long Group Name Here']) {
                const badge = tab(page, label).locator('.fd-side-panel__action-badge-dot');
                const box = await badge.boundingBox();
                if (!box || box.width === 0) {
                    continue;
                }
                expect(box.y).toBeGreaterThanOrEqual(bar?.y ?? 0);
                expect(box.x + box.width).toBeLessThanOrEqual((bar?.x ?? 0) + (bar?.width ?? 0));
            }
        };
        await expect(tab(page, 'Label Two').locator('.fd-side-panel__action-badge-count')).toHaveText('5');
        await expect(tab(page, 'Long Group Name Here').locator('.fd-side-panel__action-badge-count')).toHaveText('9+');
        await insideBar();

        await scrollMain(page, 300);
        await expect(page.locator('.fd-side-panel--labels-hidden')).toHaveCount(1);
        await insideBar();
    });

    test('a two-line label fits the tab bar, so the selection bar on the top edge is not clipped', async ({ page }) => {
        const longTab = tab(page, 'Long Group Name Here');
        await longTab.click();
        await page.locator('.fd-side-panel__content-panel-body').click();
        const bar = await page.locator('.fd-side-panel__action-bar').boundingBox();
        const active = await longTab.boundingBox();
        expect(bar).not.toBeNull();
        expect(active).not.toBeNull();
        expect(active?.y).toBeCloseTo(bar?.y ?? Number.NaN, 0);
        expect(active?.height).toBeLessThanOrEqual((bar?.height ?? 0) + 0.5);
    });

    test('a tapped tab shows no focus ring, keyboard focus does', async ({ page }) => {
        const ringWidth = (label: string): Promise<string> =>
            tab(page, label).evaluate((element) => getComputedStyle(element, '::after').borderTopWidth);
        const ringShown = (label: string): Promise<boolean> =>
            tab(page, label).evaluate((element) => getComputedStyle(element, '::after').content !== 'none');

        await tab(page, 'Label Two').hover();
        expect(await tab(page, 'Label Two').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
            'rgba(0, 0, 0, 0)'
        );

        // Opening moves focus into the content (its close button); closing hands it back to the tab.
        await tab(page, 'Label Two').click();
        const close = page.locator('.fd-side-panel__content-panel-close');
        await expect(close).toBeFocused();
        expect(await close.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('none');

        await close.click();
        await expect(tab(page, 'Label Two')).toBeFocused();
        expect(await ringShown('Label Two')).toBe(false);

        await page.keyboard.press('ArrowRight');
        await expect(tab(page, 'Label')).toBeFocused();
        expect(await ringShown('Label')).toBe(true);
        expect(await ringWidth('Label')).toBe('2px');
    });

    test('the single-item bar button and the open header show a ring for keyboard focus only', async ({ page }) => {
        const outline = (selector: string): Promise<string> =>
            page.locator(selector).evaluate((element) => getComputedStyle(element).outlineStyle);
        const navArrow = page.locator('.fd-side-panel__nav-arrow');
        const header = page.locator('.fd-side-panel__content-panel-header');

        await page.getByText('Single action').click();

        // Tap: opening moves focus to the header (one button, no inner focus stop) without a ring.
        await navArrow.click();
        await expect(header).toBeFocused();
        await expect(header).toHaveAttribute('role', 'button');
        await expect(header.locator('button')).toHaveCount(0);
        expect(await outline('.fd-side-panel__content-panel-header')).toBe('none');

        // Tap anywhere on the header: closing returns focus to the bar button without a ring.
        await header.click();
        await expect(navArrow).toBeFocused();
        expect(await outline('.fd-side-panel__nav-arrow')).toBe('none');

        // Keyboard: both show the ring; Tab from the header does not land on a hidden chevron stop.
        await page.keyboard.press('Enter');
        await expect(header).toBeFocused();
        expect(await outline('.fd-side-panel__content-panel-header')).toBe('solid');
        await page.keyboard.press('Space');
        await expect(navArrow).toBeFocused();
        expect(await outline('.fd-side-panel__nav-arrow')).toBe('solid');
    });

    test('the chevron in the single-item header has no hover colour', async ({ page }) => {
        await page.getByText('Single action').click();
        await page.locator('.fd-side-panel__nav-arrow').click();
        const chevron = page.locator('.fd-side-panel__content-panel-close--decorative');
        const background = (): Promise<string> => chevron.evaluate((el) => getComputedStyle(el).backgroundColor);

        await page.mouse.move(0, 400);
        const resting = await background();
        await chevron.hover();
        expect(await background()).toBe(resting);
        await page.locator('.fd-side-panel__content-panel-title').hover();
        expect(await background()).toBe(resting);
    });

    test('the close button keeps clear of the header edges so its focus ring is not cramped', async ({ page }) => {
        await tab(page, 'Label Two').click();
        const header = await page.locator('.fd-side-panel__content-panel-header').boundingBox();
        const close = await page.locator('.fd-side-panel__content-panel-close').boundingBox();
        expect(header).not.toBeNull();
        expect(close).not.toBeNull();
        // The ring is 2px wide with a 1px offset, so it needs more than 3px on each side.
        expect((close?.y ?? 0) - (header?.y ?? 0)).toBeGreaterThan(3);
        expect((header?.y ?? 0) + (header?.height ?? 0) - ((close?.y ?? 0) + (close?.height ?? 0))).toBeGreaterThan(3);
    });

    test('more than four tabs scroll horizontally and End brings the last tab into view', async ({ page }) => {
        const list = page.locator('.fd-side-panel__list');
        const overflow = await list.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        expect(overflow.scroll).toBeGreaterThan(overflow.client);
        await expect(page.locator('.fd-side-panel__overflow-toggle')).toHaveCount(0);

        const lastTab = tab(page, 'Messages');
        await expect(lastTab).not.toBeInViewport({ ratio: 1 });

        await tab(page, 'Group Name').focus();
        await page.keyboard.press('End');
        await expect(lastTab).toBeFocused();
        await expect(lastTab).toBeInViewport();
        await expect.poll(() => list.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    });
});

cspTest.describe('core/side-panel — mobile under strict CSP', () => {
    cspTest(
        'tab bar, full-screen panel and label hiding cause no style violations',
        async ({ page, goto }, testInfo) => {
            await page.setViewportSize(PHONE_VIEWPORT);
            await goto(MOBILE_ROUTE);

            const bar = page.locator('.fd-side-panel__action-bar');
            await expect(tab(page, 'Group Name')).toBeVisible();
            const shownHeight = await tabBarHeight(page);
            expect(shownHeight).toBeGreaterThan(0);
            // Class-based layout must survive the policy: the bar spans the frame at the bottom.
            const layout = await bar.evaluate((element) => ({
                display: getComputedStyle(element).display,
                width: element.getBoundingClientRect().width,
                parentWidth: element.closest('fd-side-panel')?.getBoundingClientRect().width ?? 0
            }));
            expect.soft(layout.display).not.toBe('none');
            expect.soft(Math.round(layout.width)).toBe(Math.round(layout.parentWidth));

            await scrollMain(page, 300);
            await expect.poll(() => tabBarHeight(page)).toBeLessThan(shownHeight);
            await scrollMain(page, 0);
            await expect.poll(() => tabBarHeight(page)).toBe(shownHeight);

            await tab(page, 'Label Two').click();
            const panel = page.locator('.fd-side-panel__content-panel');
            await expect(panel.locator('.fd-side-panel__content-panel-title')).toHaveText('Label Two');
            await recordGeometry(panel, testInfo, 'side-panel-mobile-open');
            await page.keyboard.press('Escape');
            await expect(panel).toHaveCount(0);

            await expectNoStyleViolations(page);
        }
    );

    cspTest('control: a forbidden style attribute on the route is blocked', async ({ page, goto }) => {
        await page.setViewportSize(PHONE_VIEWPORT);
        await goto(MOBILE_ROUTE);
        await expect(tab(page, 'Group Name')).toBeVisible();
        const probe = page.locator('.side-panel-mobile-example');
        const outlineWidth = await probe.evaluate((element) => {
            element.setAttribute('style', 'outline: 7px solid red');
            return getComputedStyle(element).outlineWidth;
        });
        expect(outlineWidth).not.toBe('7px');
        await expect
            .poll(() =>
                page.evaluate(
                    () =>
                        (window as any).__styleCsp.violations.filter(
                            (event: { directive: string }) => event.directive === 'style-src-attr'
                        ).length
                )
            )
            .toBeGreaterThan(0);
    });
});

test.describe('core/side-panel — automatic mobile layout', () => {
    test('follows the container width, not the window', async ({ page, goto }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await goto('core/side-panel/basic');

        const panel = page.locator('fd-side-panel').first();
        const setContainerWidth = (width: string): Promise<void> =>
            panel.evaluate((element, value) => {
                (element.parentElement as HTMLElement).style.width = value;
            }, width);

        // Wide window, wide container: desktop.
        await expect(panel).not.toHaveClass(/fd-side-panel--mobile/);

        // Wide window, narrow container: mobile.
        await setContainerWidth('400px');
        await expect(panel).toHaveClass(/fd-side-panel--mobile/);

        // The container widens again: back to desktop.
        await setContainerWidth('900px');
        await expect(panel).not.toHaveClass(/fd-side-panel--mobile/);
    });
});
