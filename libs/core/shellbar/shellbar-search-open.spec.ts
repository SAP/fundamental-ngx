/**
 * RED tests for SB-GAP-010 (global shortcut does not open Search)
 * and SB-GAP-002 (small-screen search replacement missing at auto m < 600).
 *
 * Stage: 01b CRUCIBLE (repair) — per amendment handoffs/00b-daedalus-amendment.md §5(a).
 * These tests MUST FAIL on HEAD for the stated reasons.
 * They become GREEN after FORGE's stage-02 implementation.
 *
 * fakeAsync bodies MUST NOT use async/await — use tick()/flush() only.
 */

import { Component, ElementRef, booleanAttribute, forwardRef, inject, input, model, output } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { Appearance, SearchComponent } from '@fundamental-ngx/core/shared';
import {
    ShellbarActionComponent,
    ShellbarActionsComponent,
    ShellbarBrandingComponent,
    ShellbarComponent,
    ShellbarContextAreaComponent
} from './index';
import { ShellbarTitleComponent } from './shellbar-title/shellbar-title.component';
import { FD_SHELLBAR_SEARCH_COMPONENT } from './tokens';

// ---------------------------------------------------------------------------
// Core-local SearchComponent double (no platform import — avoids circular dep)
// ---------------------------------------------------------------------------

@Component({
    selector: 'fd-test-shellbar-search',
    template: '<input aria-label="Search" />',
    providers: [{ provide: FD_SHELLBAR_SEARCH_COMPONENT, useExisting: forwardRef(() => TestShellbarSearchComponent) }]
})
class TestShellbarSearchComponent implements SearchComponent {
    readonly placeholder = input('');
    readonly disableRefresh = model(false);
    readonly disableSearch = input(false, { transform: booleanAttribute });
    readonly categoryMode = model<'menu' | 'select'>('menu');
    readonly forceSearchButton = model(false);
    readonly searchSubmit = output<{ text: string; category: string | null }>();
    readonly appearance = model<Appearance | undefined>();
    readonly elementRef = inject(ElementRef);

    focus(): void {
        this.elementRef.nativeElement.querySelector('input')?.focus();
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dispatchShortcut(target: EventTarget, useCmd = false): void {
    target.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'F',
            shiftKey: true,
            ctrlKey: !useCmd,
            metaKey: useCmd,
            bubbles: true,
            cancelable: true
        })
    );
}

function hasHiddenAncestor(el: Element | null): boolean {
    let node: Element | null = el;
    while (node) {
        if (node.hasAttribute('hidden')) {
            return true;
        }
        node = node.parentElement;
    }
    return false;
}

function getShellbarComp(fixture: ComponentFixture<unknown>): ShellbarComponent {
    return fixture.debugElement.query((el) => el.componentInstance instanceof ShellbarComponent)!
        .componentInstance as ShellbarComponent;
}

function getActionsComp(fixture: ComponentFixture<unknown>): ShellbarActionsComponent {
    return fixture.debugElement.query((el) => el.componentInstance instanceof ShellbarActionsComponent)!
        .componentInstance as ShellbarActionsComponent;
}

function mockHostWidth(shellbarEl: HTMLElement, width: number): void {
    jest.spyOn(shellbarEl, 'getBoundingClientRect').mockReturnValue({
        width,
        height: 56,
        x: 0,
        y: 0,
        top: 0,
        bottom: 56,
        left: 0,
        right: width,
        toJSON: () => ({})
    } as DOMRect);
}

function triggerBreakpoint(shellbarComp: ShellbarComponent): void {
    (shellbarComp as unknown as { _setCurrentBreakpoint(): void })._setCurrentBreakpoint();
}

// ---------------------------------------------------------------------------
// Fixture A — size="l" with context area (Search collapsed behind icon)
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-open-direct',
    template: `
        <fd-shellbar size="l">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-shellbar-context-area><span>Ctx</span></fd-shellbar-context-area>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions>
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarContextAreaComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class DirectSearchHostComponent {}

// ---------------------------------------------------------------------------
// Fixture B — size="s" with showSearchFieldOnSizeSmall (overflow)
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-open-overflow',
    template: `
        <fd-shellbar size="s" [showSearchFieldOnSizeSmall]="true">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions>
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class OverflowSearchHostComponent {}

// ---------------------------------------------------------------------------
// Fixture C — Shellbar WITHOUT a search field
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-open-no-search',
    template: `
        <fd-shellbar size="l">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-shellbar-actions>
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent
    ]
})
class NoSearchHostComponent {}

// ---------------------------------------------------------------------------
// Fixture D — auto-size Shellbar for SB-GAP-002 replacement tests
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-replacement',
    template: `
        <fd-shellbar>
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-shellbar-context-area><span>Ctx</span></fd-shellbar-context-area>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions (searchOpen)="searchOpenValues.push($event)">
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarContextAreaComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class AutoSizeReplacementHostComponent {
    readonly searchOpenValues: boolean[] = [];
}

// ---------------------------------------------------------------------------
// Fixture E — pinned size="s" with overflow, used for Cancel focus test
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-cancel-focus',
    template: `
        <fd-shellbar size="s" [showSearchFieldOnSizeSmall]="true">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions>
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class CancelFocusHostComponent {}

// ---------------------------------------------------------------------------
// Fixture F — pinned size="m" (GUARD: pinned m keeps inline Search)
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-pinned-m',
    template: `
        <fd-shellbar size="m">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions>
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class PinnedMHostComponent {}

// ---------------------------------------------------------------------------
// Fixture G — size="l" with assistive-tools action (for M3 focus-restore defect)
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-assistive',
    template: `
        <fd-shellbar size="l">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-shellbar-context-area><span>Ctx</span></fd-shellbar-context-area>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions [assistiveTools]="true" [assistiveToolsCallback]="assistiveToolsCallback">
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarContextAreaComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class AssistiveToolsHostComponent {
    assistiveToolsCallback = (_: MouseEvent): void => {};
}

// ===========================================================================
// M2 + M3 — focus-restore guards in _setCurrentBreakpoint
// ===========================================================================

describe('_setCurrentBreakpoint focus-restore guards (M2 + M3)', () => {
    // -----------------------------------------------------------------------
    // Test (a): Search entry point focused → pass runs → restore code runs
    // Note: this is a behavioral assertion, NOT a guard. In jsdom, _handleOverflow
    // does not actually recreate the trigger DOM, so removing the restore block
    // may not make this test fail. The browser RED for the restore block is T1
    // in apps/e2e-harness/e2e/specs/interaction/shellbar-search-open.spec.ts.
    // -----------------------------------------------------------------------
    describe('(a) Search icon focused at start of pass → focus returns to entry point', () => {
        let fixture: ComponentFixture<DirectSearchHostComponent>;
        let shellbarComp: ShellbarComponent;
        let actionsComp: ShellbarActionsComponent;
        let shellbarEl: HTMLElement;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [DirectSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(DirectSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
            shellbarComp = getShellbarComp(fixture);
            actionsComp = getActionsComp(fixture);
            shellbarEl = fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement;
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
            jest.restoreAllMocks();
        });

        /**
         * Scenario: the Search icon button is focused before `_setCurrentBreakpoint` runs.
         * The restore code re-focuses the entry point after the pass.
         *
         * jsdom note: `_handleOverflow` does not recreate DOM in jsdom, so this test passes
         * whether or not the restore block exists. The authoritative RED is T1 in the e2e spec.
         * This unit test verifies the restore code path runs without error and that focus is
         * on the entry point after a benign breakpoint pass.
         */
        it('(a) Search entry point focused → _setCurrentBreakpoint pass runs without error (not a guard)', fakeAsync(() => {
            // Make the Search icon visible by ensuring actions is set up with search
            actionsComp._addSearchIcon = true;
            actionsComp.currentSize = 'l';
            fixture.detectChanges();

            // Focus the Search icon button (the first ShellbarActionComponent's button)
            const searchIconBtn = fixture.nativeElement.querySelector(
                'fd-shellbar-actions fd-shellbar-action button'
            ) as HTMLElement | null;
            expect(searchIconBtn).not.toBeNull();
            searchIconBtn!.focus();
            expect(document.activeElement).toBe(searchIconBtn);

            mockHostWidth(shellbarEl, 1000); // keep at l
            triggerBreakpoint(shellbarComp);
            tick(50);
            fixture.detectChanges();
            flush();

            // After the pass, focus must remain on a Search entry point button
            const afterEntry = fixture.nativeElement.querySelector(
                'fd-shellbar-actions fd-shellbar-action button'
            ) as HTMLElement | null;
            // The entry point was refocused by the restore code
            expect(document.activeElement).toBe(afterEntry);
        }));
    });

    // -----------------------------------------------------------------------
    // Test (b) + (d): Assistive-tools button focused + Search open inline → focus wrongly moved (M3)
    // Expected: FAILS on current working tree (this is the M3 defect).
    // -----------------------------------------------------------------------
    describe('(b) + (d) Valid Shellbar control focused (assistive-tools, not entry point) → focus must NOT be moved (M3 defect)', () => {
        let fixture: ComponentFixture<AssistiveToolsHostComponent>;
        let shellbarComp: ShellbarComponent;
        let actionsComp: ShellbarActionsComponent;
        let shellbarEl: HTMLElement;

        beforeEach(async () => {
            await TestBed.configureTestingModule({
                imports: [AssistiveToolsHostComponent]
            }).compileComponents();
            fixture = TestBed.createComponent(AssistiveToolsHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
            shellbarComp = getShellbarComp(fixture);
            actionsComp = getActionsComp(fixture);
            shellbarEl = fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement;
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
            jest.restoreAllMocks();
        });

        /**
         * M3 defect (b): `_focusSearchEntryPoint()` is called while Search is open inline.
         * When showSearch=true, the Search icon @if is false, so viewChild(ShellbarActionComponent)
         * resolves to the assistive-tools action. `_focusSearchEntryPoint()` then focuses the
         * assistive-tools button instead of doing nothing (there is no valid entry point to focus
         * when Search is already showing — the button does not exist).
         *
         * The correct contract: when Search is open inline, `_searchEntryPoint()` must return
         * null (the Search icon is not in the DOM) so `_focusSearchEntryPoint()` is a no-op.
         *
         * RED on current working tree: `_searchAction()` returns the assistive-tools action
         * (Search icon hidden), so `_searchEntryPoint()` returns the assistive-tools button,
         * and `_focusSearchEntryPoint()` moves focus to it. The test expects focus to be null
         * / still on the previously focused element → FAILS.
         */
        it('(b) M3: _focusSearchEntryPoint() while Search is open must NOT focus assistive-tools button', fakeAsync(() => {
            fixture.detectChanges();
            flush();
            fixture.detectChanges();

            // Start with focus on some element outside the shellbar
            const externalEl = document.createElement('button');
            externalEl.textContent = 'external';
            document.body.appendChild(externalEl);
            externalEl.focus();
            expect(document.activeElement).toBe(externalEl);

            // Open Search inline (showSearch=true → Search icon @if = false).
            actionsComp.openSearch();
            tick(50);
            fixture.detectChanges();
            flush();
            expect(actionsComp.showSearch).toBe(true);

            // While Search is open, call _focusSearchEntryPoint().
            // With M3 defect: _searchAction() = assistive-tools action → focuses assistive-tools button.
            // Correct behavior: Search icon is gone, _searchEntryPoint() must return null → no-op.
            actionsComp.focusSearchEntryPoint();
            tick(50);
            fixture.detectChanges();
            flush();

            const allViewActionBtns = Array.from(
                fixture.nativeElement.querySelectorAll('fd-shellbar-actions fd-shellbar-action button')
            ) as HTMLElement[];
            // With Search open, the only view-level fd-shellbar-action is assistive-tools.
            expect(allViewActionBtns.length).toBeGreaterThanOrEqual(1);
            const assistiveBtnEl = allViewActionBtns[allViewActionBtns.length - 1];

            // M3 RED: focus was moved to the assistive-tools button (wrong target).
            // After fix: focus must NOT be on the assistive-tools button.
            expect(document.activeElement).not.toBe(assistiveBtnEl);

            document.body.removeChild(externalEl);
        }));

        /**
         * M3 defect (d): When Search is closed, the Search icon IS rendered (viewChild picks it).
         * When Search is open inline, the Search icon is hidden; viewChild picks assistive-tools.
         * This test proves the _searchAction mismatch directly.
         *
         * RED on current working tree: `_searchEntryPointHasFocus()` returns true when
         * focus is on the assistive-tools button (not on the Search icon).
         */
        it('(d) M3: _searchAction targets assistive-tools button when Search is open inline (wrong target)', fakeAsync(() => {
            // Open Search inline
            actionsComp.openSearch();
            tick(50);
            fixture.detectChanges();
            flush();
            expect(actionsComp.showSearch).toBe(true);

            // After opening, _addSearchIcon && !showSearch = false → Search icon not rendered.
            // viewChild(ShellbarActionComponent) now matches the assistive-tools action.
            const viewLevelActions = fixture.nativeElement.querySelectorAll(
                'fd-shellbar-actions fd-shellbar-action'
            ) as NodeListOf<HTMLElement>;
            // Only the assistive-tools fd-shellbar-action should be rendered as a view child
            // (the Search icon @if is false; projected actions are content, not view)
            expect(viewLevelActions.length).toBeGreaterThanOrEqual(1);

            const assistiveBtn = viewLevelActions[viewLevelActions.length - 1].querySelector(
                'button'
            ) as HTMLElement | null;
            expect(assistiveBtn).not.toBeNull();
            assistiveBtn!.focus();

            // M3 defect: _searchEntryPointHasFocus() returns true for the assistive-tools button
            // because _searchAction() resolves to it. The contract says it must return false
            // (assistive-tools is not the Search entry point).
            const entryPointHasFocusResult = actionsComp.searchEntryPointHasFocus();

            // RED: current tree returns true (wrong) because viewChild found assistive-tools.
            // After fix (template ref for Search icon): must return false.
            expect(entryPointHasFocusResult).toBe(false);
        }));
    });

    // -----------------------------------------------------------------------
    // Test (c): Focus outside the Shellbar → never moved
    // Expected: PASSES on current working tree.
    // -----------------------------------------------------------------------
    describe('(c) Focus outside the Shellbar → _setCurrentBreakpoint does not touch it', () => {
        let fixture: ComponentFixture<AutoSizeReplacementHostComponent>;
        let shellbarComp: ShellbarComponent;
        let shellbarEl: HTMLElement;
        let externalInput: HTMLInputElement;

        beforeEach(async () => {
            await TestBed.configureTestingModule({
                imports: [AutoSizeReplacementHostComponent]
            }).compileComponents();
            fixture = TestBed.createComponent(AutoSizeReplacementHostComponent);
            document.body.appendChild(fixture.nativeElement);
            externalInput = document.createElement('input');
            externalInput.type = 'text';
            externalInput.setAttribute('aria-label', 'external-input');
            document.body.appendChild(externalInput);
            fixture.detectChanges();
            shellbarComp = getShellbarComp(fixture);
            shellbarEl = fixture.nativeElement.querySelector('.fd-shellbar') as HTMLElement;
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
            if (externalInput.parentNode) {
                document.body.removeChild(externalInput);
            }
            jest.restoreAllMocks();
        });

        /**
         * Focus is in an external input (outside the Shellbar host).
         * `_focusIsLost()` returns false and `entryPointHadFocus` is false → neither restore block fires.
         * Contract: focus must stay on the external input.
         */
        it('(c) Focus outside the Shellbar is never moved by _setCurrentBreakpoint', fakeAsync(() => {
            externalInput.focus();
            expect(document.activeElement).toBe(externalInput);

            mockHostWidth(shellbarEl, 470);
            triggerBreakpoint(shellbarComp);
            tick(50);
            fixture.detectChanges();
            flush();

            // Focus must remain on the external input
            expect(document.activeElement).toBe(externalInput);
        }));
    });
});

describe('Shellbar search open transaction (SB-GAP-010)', () => {
    describe('shortcut opens collapsed direct Search and attaches its input', () => {
        let fixture: ComponentFixture<DirectSearchHostComponent>;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [DirectSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(DirectSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
        });

        /**
         * RED: shortcut calls searchComponent.focus() only. The input remains inside
         * a [hidden] wrapper (DomPortal in actions outlet, never attached to shellbar centre).
         * Expected failure: actions.showSearch is false and input has a [hidden] ancestor.
         */
        it('shortcut opens collapsed direct Search and attaches its input', fakeAsync(() => {
            const actionsComp = getActionsComp(fixture);

            expect(actionsComp.showSearch).toBe(false);

            dispatchShortcut(document);
            tick(50);
            fixture.detectChanges();
            flush();

            const shellbarEl = fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement;
            const inp = shellbarEl.querySelector('input') as HTMLElement | null;

            // RED: showSearch must be true and input must not have a hidden ancestor
            expect(actionsComp.showSearch).toBe(true);
            expect(hasHiddenAncestor(inp)).toBe(false);
        }));
    });

    describe('shortcut opens Search from overflow mode into the replacement', () => {
        let fixture: ComponentFixture<OverflowSearchHostComponent>;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [OverflowSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(OverflowSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
        });

        /**
         * RED: at size="s" with overflow trigger, the shortcut calls focus() only.
         * _showMobileSearch remains false; Cancel button is absent.
         */
        it('shortcut opens Search from overflow mode into the replacement', fakeAsync(() => {
            const shellbarComp = getShellbarComp(fixture);

            expect(shellbarComp._showMobileSearch).toBe(false);

            dispatchShortcut(document);
            tick(50);
            fixture.detectChanges();
            flush();

            // RED: _showMobileSearch must be true
            expect(shellbarComp._showMobileSearch).toBe(true);

            // Cancel button must exist (only rendered when _hideAllComponents is true, i.e. size===s)
            const cancelBtn = fixture.nativeElement.querySelector(
                '.fd-shellbar__action--mobile button'
            ) as HTMLElement | null;
            expect(cancelBtn).not.toBeNull();
        }));
    });

    describe('repeated shortcut keeps one input and one Cancel', () => {
        let fixture: ComponentFixture<OverflowSearchHostComponent>;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [OverflowSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(OverflowSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
        });

        /**
         * RED: each dispatch triggers focus() only, _showMobileSearch stays false.
         * After fix: exactly 1 searchOpen(true), _showMobileSearch true, single input.
         */
        it('repeated shortcut keeps one input and one Cancel', fakeAsync(() => {
            const shellbarComp = getShellbarComp(fixture);

            for (let i = 0; i < 3; i++) {
                dispatchShortcut(document);
                tick(50);
                fixture.detectChanges();
            }
            flush();

            // RED: _showMobileSearch must be true
            expect(shellbarComp._showMobileSearch).toBe(true);

            // After fix: at most one input in the shellbar
            const inputs = fixture.nativeElement.querySelectorAll('input');
            expect(inputs.length).toBeLessThanOrEqual(1);
        }));
    });

    describe('shortcut focuses the attached input (structural)', () => {
        let fixture: ComponentFixture<DirectSearchHostComponent>;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [DirectSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(DirectSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
        });

        /**
         * RED: today focus() is called on the search component, but the DomPortal
         * is still inside the actions [hidden] wrapper.
         * jsdom: CDK FocusTrap is a no-op — activeElement assertion skipped.
         * Browser RED in shellbar-search-open.spec.ts (Playwright) covers focused+visible.
         */
        it('shortcut attaches input (no hidden ancestor after open)', fakeAsync(() => {
            const actionsComp = getActionsComp(fixture);

            dispatchShortcut(document);
            tick(50);
            fixture.detectChanges();
            flush();

            const shellbarEl = fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement;
            const inp = shellbarEl.querySelector('input') as HTMLElement | null;

            // RED: open must be true and no hidden ancestor
            expect(actionsComp.showSearch).toBe(true);
            if (inp) {
                expect(hasHiddenAncestor(inp)).toBe(false);
            } else {
                fail('input not found in shellbar after shortcut');
            }
        }));
    });

    // -------------------------------------------------------------------------
    // GUARD tests — must PASS on HEAD and stay green after the fix
    // -------------------------------------------------------------------------

    describe('GUARD: shortcut without Search is not prevented', () => {
        let fixture: ComponentFixture<NoSearchHostComponent>;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [NoSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(NoSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
        });

        it('shortcut without Search is not prevented', () => {
            let prevented = false;
            const listener = (e: KeyboardEvent): void => {
                if (e.key.toLowerCase() === 'f' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
                    prevented = e.defaultPrevented;
                }
            };
            document.addEventListener('keydown', listener);
            dispatchShortcut(document);
            document.removeEventListener('keydown', listener);

            expect(prevented).toBe(false);
        });
    });

    describe('GUARD: shortcut already prevented by the page is ignored', () => {
        let fixture: ComponentFixture<DirectSearchHostComponent>;

        beforeEach(async () => {
            await TestBed.configureTestingModule({ imports: [DirectSearchHostComponent] }).compileComponents();
            fixture = TestBed.createComponent(DirectSearchHostComponent);
            document.body.appendChild(fixture.nativeElement);
            fixture.detectChanges();
        });

        afterEach(() => {
            if (fixture.nativeElement.parentNode) {
                document.body.removeChild(fixture.nativeElement);
            }
        });

        /**
         * GUARD: a capture listener that calls preventDefault before the shellbar listener.
         * After the fix, the shellbar must check event.defaultPrevented and skip _openSearch.
         * On HEAD this passes vacuously (the shortcut never opens Search regardless).
         */
        it('shortcut already prevented by the page is ignored', fakeAsync(() => {
            const earlyCaptureListener = (e: KeyboardEvent): void => {
                if (e.key.toLowerCase() === 'f' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                }
            };
            document.addEventListener('keydown', earlyCaptureListener, true);

            const actionsComp = getActionsComp(fixture);

            dispatchShortcut(document);
            tick(50);
            fixture.detectChanges();
            flush();

            document.removeEventListener('keydown', earlyCaptureListener, true);

            // showSearch must remain false — shellbar must not override a prior preventDefault
            expect(actionsComp.showSearch).toBe(false);
        }));
    });
});

// ===========================================================================
// SB-GAP-002 — small-screen search replacement
// ===========================================================================

describe('Shellbar small-screen search replacement (SB-GAP-002)', () => {
    function setupAutoSize(): {
        fixture: ComponentFixture<AutoSizeReplacementHostComponent>;
        shellbarComp: ShellbarComponent;
        actionsComp: ShellbarActionsComponent;
        shellbarEl: HTMLElement;
    } {
        const fixture = TestBed.createComponent(AutoSizeReplacementHostComponent);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
        const shellbarComp = getShellbarComp(fixture);
        const actionsComp = getActionsComp(fixture);
        const shellbarEl = fixture.nativeElement.querySelector('.fd-shellbar') as HTMLElement;
        return { fixture, shellbarComp, actionsComp, shellbarEl };
    }

    function mockAndRecalc(
        shellbarEl: HTMLElement,
        width: number,
        shellbarComp: ShellbarComponent,
        fixture: ComponentFixture<unknown>
    ): void {
        mockHostWidth(shellbarEl, width);
        triggerBreakpoint(shellbarComp);
        fixture.detectChanges();
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AutoSizeReplacementHostComponent, CancelFocusHostComponent, PinnedMHostComponent]
        }).compileComponents();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        document.body
            .querySelectorAll('fd-test-search-replacement, fd-test-cancel-focus, fd-test-pinned-m')
            .forEach((el) => el.parentElement?.removeChild(el));
    });

    /**
     * RED (W=390/470/599): at auto m the lookup resolves to 'm'.
     * _hideAllComponents is `m === 's'` → false, so Cancel is absent.
     */
    it.each([390, 470, 599])(
        'auto size m below 600px opens the replacement with Cancel (W=%i)',
        fakeAsync((width: number) => {
            const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();

            mockAndRecalc(shellbarEl, width, shellbarComp, fixture);
            flush();
            fixture.detectChanges();

            actionsComp._toggleSearch();
            flush();
            fixture.detectChanges();

            // RED: _hideAllComponents must be true (replacement active)
            expect(shellbarComp._hideAllComponents).toBe(true);

            // RED: Cancel button must be present (via fundamental-styles class present on HEAD template)
            const cancelBtn = fixture.nativeElement.querySelector(
                '.fd-shellbar__action--mobile button'
            ) as HTMLElement | null;
            expect(cancelBtn).not.toBeNull();
        })
    );

    /**
     * RED: overflow row at auto m = 470 triggers the replacement.
     */
    it('overflow row opens the replacement at auto m', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        // Force overflow mode, then open
        actionsComp._handleOverflow(true);
        fixture.detectChanges();
        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // RED: replacement must activate
        expect(shellbarComp._hideAllComponents).toBe(true);
    }));

    /**
     * RED: Cancel must restore controls once, keep query.
     * Note: cancelSearch spy moved to e2e per amendment 5(a).
     */
    it('Cancel restores controls once, keeps the query', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();
        const host = fixture.componentInstance;

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // RED precondition: replacement must be active
        expect(shellbarComp._hideAllComponents).toBe(true);

        const inp = fixture.nativeElement.querySelector('input') as HTMLInputElement | null;
        if (inp) {
            inp.value = 'abc';
            inp.dispatchEvent(new Event('input'));
            fixture.detectChanges();
        }

        const cancelBtn = fixture.nativeElement.querySelector(
            '.fd-shellbar__action--mobile button'
        ) as HTMLElement | null;
        // RED: cancelBtn is null — this will throw, confirming the RED
        expect(cancelBtn).not.toBeNull();
        cancelBtn!.click();
        flush();
        fixture.detectChanges();

        expect(shellbarComp._showMobileSearch).toBe(false);
        expect(host.searchOpenValues).toEqual([true, false]);
    }));

    /**
     * RED at size="s": focus must return to overflow trigger after Cancel.
     * Currently focus falls to BODY (evidence probe-cancel.json).
     */
    it('Cancel returns focus to the Search entry point (size s)', fakeAsync(() => {
        const fixture = TestBed.createComponent(CancelFocusHostComponent);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
        flush();

        const shellbarComp = getShellbarComp(fixture);
        const actionsComp = getActionsComp(fixture);

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();
        expect(shellbarComp._showMobileSearch).toBe(true);

        const inp = fixture.nativeElement.querySelector('input') as HTMLElement | null;
        inp?.focus();
        fixture.detectChanges();

        shellbarComp._closeMobileSearch();
        flush();
        fixture.detectChanges();

        // RED: today focus falls to document.body
        expect(document.activeElement).not.toBe(document.body);
    }));

    /**
     * RED: resize from 470 → 700 keeps Search open inline.
     * Currently the replacement is never shown at 470 so the precondition fails.
     */
    it('resize from replacement to l keeps Search open inline', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // RED precondition: replacement must be active
        expect(shellbarComp._hideAllComponents).toBe(true);

        mockAndRecalc(shellbarEl, 700, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        // After fix: Search stays open inline, no replacement
        expect(actionsComp.showSearch).toBe(true);
        expect(shellbarComp._hideAllComponents).toBe(false);
    }));

    /**
     * RED: resize from inline l (700) to auto m below 600 (470) must switch to replacement.
     */
    it('resize from inline l to auto m below 600 switches to the replacement', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();

        mockAndRecalc(shellbarEl, 700, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();
        expect(actionsComp.showSearch).toBe(true);

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        // RED: replacement must activate
        expect(shellbarComp._hideAllComponents).toBe(true);
    }));

    // -----------------------------------------------------------------------
    // New unit tests from amendment §5(a)
    // -----------------------------------------------------------------------

    /**
     * RED: class stays --m and Cancel is absent (no replacement at auto m).
     * After fix: .fd-shellbar has fd-shellbar--s, _currentSize === 'm', size === undefined.
     */
    it('replacement renders fd-shellbar--s while active and keeps _currentSize m', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        const fdShellbar = fixture.nativeElement.querySelector('.fd-shellbar') as HTMLElement | null;

        // RED: class stays --m; Cancel absent
        // After fix: .fd-shellbar has fd-shellbar--s, not fd-shellbar--m
        expect(fdShellbar?.classList.contains('fd-shellbar--s')).toBe(true);
        expect(fdShellbar?.classList.contains('fd-shellbar--m')).toBe(false);
        expect(shellbarComp._currentSize).toBe('m');
        expect(shellbarComp.size).toBeUndefined();

        // During the replacement, fd-shellbar-actions is not rendered.
        expect(fixture.debugElement.query((el) => el.componentInstance instanceof ShellbarActionsComponent)).toBeNull();

        // Cancel must be present
        const cancelBtn = fixture.nativeElement.querySelector(
            '.fd-shellbar__action--mobile button'
        ) as HTMLElement | null;
        expect(cancelBtn).not.toBeNull();

        // Now click Cancel and verify class reverts to --m
        cancelBtn!.click();
        flush();
        fixture.detectChanges();

        expect(fdShellbar?.classList.contains('fd-shellbar--m')).toBe(true);
        expect(fdShellbar?.classList.contains('fd-shellbar--s')).toBe(false);

        // After Cancel, fd-shellbar-actions is restored — query the new instance.
        const actionsCompRestored = fixture.debugElement.query(
            (el) => el.componentInstance instanceof ShellbarActionsComponent
        )?.componentInstance as ShellbarActionsComponent | null;
        expect(actionsCompRestored).not.toBeNull();
        expect(actionsCompRestored!.currentSize).toBe('m');
    }));

    /**
     * GUARD: eligible but closed → class stays --m (no blank bar).
     */
    it('GUARD: eligible but closed replacement keeps fd-shellbar--m', fakeAsync(() => {
        const { fixture, shellbarEl, shellbarComp } = setupAutoSize();

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        const fdShellbar = fixture.nativeElement.querySelector('.fd-shellbar') as HTMLElement;
        expect(fdShellbar.classList.contains('fd-shellbar--m')).toBe(true);
        expect(fdShellbar.classList.contains('fd-shellbar--s')).toBe(false);
    }));

    /**
     * GUARD: opening and closing the replacement must NOT emit _currentSize$.
     */
    it('GUARD: opening and closing the replacement does not emit _currentSize$', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();

        mockAndRecalc(shellbarEl, 470, shellbarComp, fixture);
        flush();
        fixture.detectChanges();

        // Subscribe after setup; skip the replayed value from BehaviorSubject
        const emissions: string[] = [];
        const sub = (
            shellbarComp as unknown as {
                _currentSize$: { subscribe: (fn: (v: string) => void) => { unsubscribe: () => void } };
            }
        )._currentSize$.subscribe((v: string) => emissions.push(v));
        // Clear the replayed value
        emissions.length = 0;

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        const cancelBtn = fixture.nativeElement.querySelector(
            '.fd-shellbar__action--mobile button'
        ) as HTMLElement | null;
        // Cancel may not exist on HEAD (that's the RED); only click if present
        if (cancelBtn) {
            cancelBtn.click();
            flush();
            fixture.detectChanges();
        }

        sub.unsubscribe();

        // GUARD: no _currentSize$ emissions from open/close
        expect(emissions.length).toBe(0);
    }));

    /**
     * GUARD: showSearchFieldOnSizeSmall at auto m must NOT set _showMobileActions.
     */
    it('GUARD: showSearchFieldOnSizeSmall is not applied by the rendered s class', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();
        const shellbar = getShellbarComp(fixture);

        shellbar.showSearchFieldOnSizeSmall = true;
        mockHostWidth(shellbarEl, 470);
        triggerBreakpoint(shellbarComp);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // GUARD: at auto m the flag must NOT force _showMobileActions on the actions
        expect(actionsComp._showMobileActions).toBe(false);
    }));

    // -----------------------------------------------------------------------
    // Earlier GUARD tests
    // -----------------------------------------------------------------------

    it('GUARD: pinned size m keeps inline Search below 600', fakeAsync(() => {
        const fixture = TestBed.createComponent(PinnedMHostComponent);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();

        const shellbarComp = getShellbarComp(fixture);
        const actionsComp = getActionsComp(fixture);
        const shellbarEl = fixture.nativeElement.querySelector('.fd-shellbar') as HTMLElement;

        mockHostWidth(shellbarEl, 470);
        triggerBreakpoint(shellbarComp);
        fixture.detectChanges();
        flush();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // GUARD: pinned m must NOT activate replacement
        expect(shellbarComp._hideAllComponents).toBe(false);
    }));

    it('auto m with custom breakpoints at 700px uses the replacement (no host-width threshold)', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();
        const shellbar = getShellbarComp(fixture);

        // Custom breakpoints: l starts at 900, so host 700 is m but >= 600
        shellbar.breakpoints = { s: 0, m: 320, l: 900, xl: 1240 };
        mockHostWidth(shellbarEl, 700);
        triggerBreakpoint(shellbarComp);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // Auto m always uses the replacement; no px threshold (SB-GAP-002 follow-up, user decision 2026-12-16)
        expect(shellbarComp._hideAllComponents).toBe(true);
    }));

    it('GUARD: custom l below 600 keeps inline Search', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();
        const shellbar = getShellbarComp(fixture);

        // Custom breakpoints: l starts at 400, so host 500 is l
        shellbar.breakpoints = { s: 0, m: 200, l: 400, xl: 1000 };
        mockHostWidth(shellbarEl, 500);
        triggerBreakpoint(shellbarComp);
        flush();
        fixture.detectChanges();

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        // GUARD: at l (500 >= 400) replacement must NOT activate
        expect(shellbarComp._hideAllComponents).toBe(false);
    }));

    it('GUARD: showSearchFieldOnSizeSmall still applies only at s', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = setupAutoSize();
        const shellbar = getShellbarComp(fixture);

        shellbar.showSearchFieldOnSizeSmall = true;
        mockHostWidth(shellbarEl, 470);
        triggerBreakpoint(shellbarComp);
        flush();
        fixture.detectChanges();

        // GUARD: at auto m the flag must NOT force _showMobileActions on the actions
        expect(actionsComp._showMobileActions).toBe(false);
    }));
});

// ===========================================================================
// SB-GAP-002 follow-up — available-space rule at auto l / xl
// (replaces the host-width < 600 rule; s and auto m always use the replacement)
// ===========================================================================

// Auto size, no context area: at xl the Search lives permanently in the centre outlet.
@Component({
    selector: 'fd-test-search-xl-no-context',
    template: `
        <fd-shellbar>
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions>
                <fd-shellbar-action glyph="action-settings" ariaLabel="Settings"></fd-shellbar-action>
            </fd-shellbar-actions>
        </fd-shellbar>
    `,
    imports: [
        ShellbarComponent,
        ShellbarBrandingComponent,
        ShellbarTitleComponent,
        ShellbarActionsComponent,
        ShellbarActionComponent,
        TestShellbarSearchComponent
    ]
})
class XlNoContextHostComponent {}

interface SearchSpaceMock {
    host: number;
    client: number;
    product: number;
    actions: number;
}

// Mutable table read by the Element.prototype spy; lets re-created elements (after the
// replacement removes and restores the product group / actions) keep their mocked width.
const searchSpace = { product: 0, actions: 0 };

/**
 * jsdom has no layout, so the free inline space is driven by mocks:
 * host rect width (selects the breakpoint), host clientWidth (padding box),
 * and the rect widths of the product group and `fd-shellbar-actions`.
 * Context-area groups measure 0. With zero padding and column gap in jsdom:
 * available = client - product - actions.
 */
function mockSearchSpace(shellbarEl: HTMLElement, { host, client, product, actions }: SearchSpaceMock): number {
    mockHostWidth(shellbarEl, host);
    Object.defineProperty(shellbarEl, 'clientWidth', { configurable: true, get: () => client });
    searchSpace.product = product;
    searchSpace.actions = actions;
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        let width = 0;
        if (this.classList.contains('fd-shellbar__group--product')) {
            width = searchSpace.product;
        } else if (this.tagName === 'FD-SHELLBAR-ACTIONS') {
            width = searchSpace.actions;
        }
        return { width, height: 56, x: 0, y: 0, top: 0, bottom: 56, left: 0, right: 0, toJSON: () => ({}) } as DOMRect;
    });

    // Rig precondition: jsdom reports no padding and no gap, so the formula reduces to client - product - actions.
    const cs = getComputedStyle(shellbarEl);
    expect(parseFloat(cs.paddingInlineStart) || 0).toBe(0);
    expect(parseFloat(cs.paddingInlineEnd) || 0).toBe(0);
    expect(parseFloat(cs.columnGap) || 0).toBe(0);
    return client - product - actions;
}

describe('Shellbar search space rule at l/xl (SB-GAP-002 follow-up)', () => {
    function create<T>(type: new () => T): {
        fixture: ComponentFixture<T>;
        shellbarComp: ShellbarComponent;
        actionsComp: ShellbarActionsComponent;
        shellbarEl: HTMLElement;
    } {
        const fixture = TestBed.createComponent(type);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
        return {
            fixture,
            shellbarComp: getShellbarComp(fixture),
            actionsComp: getActionsComp(fixture),
            shellbarEl: fixture.nativeElement.querySelector('.fd-shellbar') as HTMLElement
        };
    }

    function recalc(shellbarComp: ShellbarComponent, fixture: ComponentFixture<unknown>): void {
        triggerBreakpoint(shellbarComp);
        flush();
        fixture.detectChanges();
    }

    function cancelButton(fixture: ComponentFixture<unknown>): HTMLElement | null {
        return fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button') as HTMLElement | null;
    }

    const AT_347 = { host: 700, client: 700, product: 300, actions: 53 };
    const AT_348 = { host: 700, client: 700, product: 300, actions: 52 };

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AutoSizeReplacementHostComponent, DirectSearchHostComponent, XlNoContextHostComponent]
        }).compileComponents();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        document.body
            .querySelectorAll('fd-test-search-replacement, fd-test-search-open-direct, fd-test-search-xl-no-context')
            .forEach((el) => el.parentElement?.removeChild(el));
    });

    // U1 — RED: 700 >= 600, so the host-width rule keeps Search inline although only 347px are free.
    it('auto l with 347px available opens the replacement', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(AutoSizeReplacementHostComponent);

        expect(mockSearchSpace(shellbarEl, AT_347)).toBe(347);
        recalc(shellbarComp, fixture);
        expect(shellbarComp._currentSize).toBe('l');

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        expect(shellbarComp._hideAllComponents).toBe(true);
        expect(fixture.nativeElement.querySelector('.fd-shellbar')?.classList.contains('fd-shellbar--s')).toBe(true);
        expect(cancelButton(fixture)).not.toBeNull();
    }));

    it('GUARD: auto l with 348px available keeps inline Search', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(AutoSizeReplacementHostComponent);

        expect(mockSearchSpace(shellbarEl, AT_348)).toBe(348);
        recalc(shellbarComp, fixture);
        expect(shellbarComp._currentSize).toBe('l');

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        expect(shellbarComp._hideAllComponents).toBe(false);
        expect(cancelButton(fixture)).toBeNull();
        expect(actionsComp.showSearch).toBe(true);
    }));

    it('GUARD: pinned size l with 347px available keeps inline Search', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(DirectSearchHostComponent);

        expect(mockSearchSpace(shellbarEl, AT_347)).toBe(347);
        recalc(shellbarComp, fixture);
        expect(shellbarComp._currentSize).toBe('l');

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        expect(actionsComp.showSearch).toBe(true);
        expect(shellbarComp._hideAllComponents).toBe(false);
    }));

    it('GUARD: xl without context areas ignores the space rule', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(XlNoContextHostComponent);

        expect(mockSearchSpace(shellbarEl, { host: 1300, client: 1300, product: 1000, actions: 100 })).toBe(200);
        recalc(shellbarComp, fixture);

        expect(shellbarComp._currentSize).toBe('xl');
        expect(shellbarComp.contextAreas().length).toBe(0);
        expect(actionsComp._searchReplacesShellbar).toBe(false);
        expect(shellbarComp._hideAllComponents).toBe(false);
    }));

    // U5 — RED: the space is read when Search opens, not only at the last resize pass.
    it('opening measures the current layout without a resize pass', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(AutoSizeReplacementHostComponent);

        expect(mockSearchSpace(shellbarEl, { host: 700, client: 700, product: 250, actions: 50 })).toBe(400);
        recalc(shellbarComp, fixture);
        expect(shellbarComp._currentSize).toBe('l');

        // Layout shrinks to 347px free; no breakpoint pass runs before the user opens Search.
        expect(mockSearchSpace(shellbarEl, { host: 700, client: 700, product: 301, actions: 52 })).toBe(347);

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        expect(shellbarComp._hideAllComponents).toBe(true);
    }));

    // U6 — RED: an open inline Search that no longer fits closes today (shellbar.component.ts _handleOverflow).
    it('open inline Search that overflows at auto l switches to the replacement and stays open', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(AutoSizeReplacementHostComponent);

        expect(mockSearchSpace(shellbarEl, { host: 700, client: 700, product: 250, actions: 50 })).toBe(400);
        recalc(shellbarComp, fixture);
        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();
        expect(shellbarComp._showMobileSearch).toBe(true);
        expect(shellbarComp._hideAllComponents).toBe(false);

        jest.spyOn(shellbarComp, '_actionsExceedShellbarWidth').mockReturnValue(true);
        recalc(shellbarComp, fixture);

        expect(shellbarComp._showMobileSearch).toBe(true);
        expect(shellbarComp._hideAllComponents).toBe(true);
        expect(cancelButton(fixture)).not.toBeNull();
    }));

    describe('replacement opened at l', () => {
        function openReplacementAt347(): ReturnType<typeof create<AutoSizeReplacementHostComponent>> {
            const ctx = create(AutoSizeReplacementHostComponent);
            expect(mockSearchSpace(ctx.shellbarEl, AT_347)).toBe(347);
            recalc(ctx.shellbarComp, ctx.fixture);
            ctx.actionsComp._toggleSearch();
            flush();
            ctx.fixture.detectChanges();
            // Precondition shared with U1: the replacement is open.
            expect(ctx.shellbarComp._hideAllComponents).toBe(true);
            return ctx;
        }

        // U7 — RED-pre: fails at the precondition on the current tree (the l replacement does not exist yet).
        it('replacement at l stays until dismissed when space grows within l', fakeAsync(() => {
            const { fixture, shellbarComp, shellbarEl } = openReplacementAt347();

            mockSearchSpace(shellbarEl, { host: 1000, client: 1000, product: 300, actions: 53 });
            recalc(shellbarComp, fixture);

            expect(shellbarComp._currentSize).toBe('l');
            expect(shellbarComp._hideAllComponents).toBe(true);
        }));

        // U8 — RED-pre: same precondition.
        it('size change while the l replacement is open returns Search inline at xl', fakeAsync(() => {
            const { fixture, shellbarComp, shellbarEl } = openReplacementAt347();

            mockSearchSpace(shellbarEl, { host: 1300, client: 1300, product: 300, actions: 53 });
            recalc(shellbarComp, fixture);

            expect(shellbarComp._currentSize).toBe('xl');
            expect(shellbarComp._hideAllComponents).toBe(false);
            const restoredActions = getActionsComp(fixture);
            expect(restoredActions.showSearch).toBe(true);
        }));
    });
});
