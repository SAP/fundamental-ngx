/** Shellbar search opening, replacement, and focus behavior. */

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

function dispatchShortcut(target: EventTarget): void {
    target.dispatchEvent(
        new KeyboardEvent('keydown', {
            key: 'F',
            shiftKey: true,
            ctrlKey: true,
            bubbles: true,
            cancelable: true
        })
    );
}

function hasHiddenAncestor(el: Element | null): boolean {
    let node = el;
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
// Pinned l Shellbar with a context area.
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-open-direct',
    template: `
        <fd-shellbar size="l">
            <fd-shellbar-branding><fd-shellbar-title>App</fd-shellbar-title></fd-shellbar-branding>
            <fd-shellbar-context-area><span>Ctx</span></fd-shellbar-context-area>
            <fd-test-shellbar-search></fd-test-shellbar-search>
            <fd-shellbar-actions [assistiveTools]="true">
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
// Auto-size Shellbar used by responsive replacement tests.
// ---------------------------------------------------------------------------
@Component({
    selector: 'fd-test-search-replacement',
    template: `
        <fd-shellbar>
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
class AutoSizeReplacementHostComponent {}

describe('Shellbar breakpoint focus', () => {
    let fixture: ComponentFixture<AutoSizeReplacementHostComponent>;
    let shellbarComp: ShellbarComponent;
    let shellbarEl: HTMLElement;
    let externalInput: HTMLInputElement;

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [AutoSizeReplacementHostComponent] }).compileComponents();
        fixture = TestBed.createComponent(AutoSizeReplacementHostComponent);
        document.body.appendChild(fixture.nativeElement);
        externalInput = document.createElement('input');
        externalInput.setAttribute('aria-label', 'External input');
        document.body.appendChild(externalInput);
        fixture.detectChanges();
        shellbarComp = getShellbarComp(fixture);
        shellbarEl = fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement;
    });

    afterEach(() => {
        fixture.destroy();
        fixture.nativeElement.remove();
        externalInput.remove();
        jest.restoreAllMocks();
    });

    it('keeps focus outside the Shellbar during a breakpoint update', fakeAsync(() => {
        externalInput.focus();
        expect(document.activeElement).toBe(externalInput);

        mockHostWidth(shellbarEl, 470);
        triggerBreakpoint(shellbarComp);
        tick(50);
        fixture.detectChanges();
        flush();

        expect(document.activeElement).toBe(externalInput);
    }));
});

describe('Shellbar Search entry point', () => {
    let fixture: ComponentFixture<DirectSearchHostComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [DirectSearchHostComponent] }).compileComponents();
        fixture = TestBed.createComponent(DirectSearchHostComponent);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
    });

    afterEach(() => {
        fixture.destroy();
        fixture.nativeElement.remove();
    });

    it('does not treat Assistive Tools as the entry point while Search is open inline', fakeAsync(() => {
        const actions = getActionsComp(fixture);
        actions._toggleSearch();
        flush();
        fixture.detectChanges();

        expect(actions.showSearch).toBe(true);
        const assistiveToolsButton = fixture.nativeElement.querySelector(
            'fd-shellbar-actions fd-shellbar-action[glyph="sys-help"] button'
        ) as HTMLButtonElement | null;
        expect(assistiveToolsButton).not.toBeNull();
        assistiveToolsButton!.focus();
        expect(document.activeElement).toBe(assistiveToolsButton);

        expect(actions.searchEntryPointHasFocus()).toBe(false);
    }));
});

describe('Shellbar search shortcut', () => {
    let fixture: ComponentFixture<DirectSearchHostComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [DirectSearchHostComponent] }).compileComponents();
        fixture = TestBed.createComponent(DirectSearchHostComponent);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
    });

    afterEach(() => {
        fixture.destroy();
        fixture.nativeElement.remove();
    });

    it('does not open Search when the page has already prevented the shortcut', fakeAsync(() => {
        const preventShortcut = (event: KeyboardEvent): void => {
            if (event.key.toLowerCase() === 'f' && event.shiftKey && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
            }
        };
        document.addEventListener('keydown', preventShortcut, true);

        dispatchShortcut(document);
        tick(50);
        fixture.detectChanges();
        flush();

        document.removeEventListener('keydown', preventShortcut, true);
        expect(getActionsComp(fixture).showSearch).toBe(false);
    }));
});

describe('Shellbar replacement breakpoints', () => {
    let fixture: ComponentFixture<AutoSizeReplacementHostComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [AutoSizeReplacementHostComponent] }).compileComponents();
        fixture = TestBed.createComponent(AutoSizeReplacementHostComponent);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
    });

    afterEach(() => {
        fixture.destroy();
        fixture.nativeElement.remove();
        jest.restoreAllMocks();
    });

    it('uses the replacement at a custom m breakpoint above 600px', fakeAsync(() => {
        const shellbar = getShellbarComp(fixture);
        shellbar.breakpoints = { s: 0, m: 320, l: 900, xl: 1240 };
        mockHostWidth(fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement, 700);
        triggerBreakpoint(shellbar);
        fixture.detectChanges();

        getActionsComp(fixture)._toggleSearch();
        flush();
        fixture.detectChanges();

        const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
        expect(searchInput).not.toBeNull();
        expect(hasHiddenAncestor(searchInput)).toBe(false);
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).not.toBeNull();
    }));

    it('keeps Search inline at a custom l breakpoint below 600px', fakeAsync(() => {
        const shellbar = getShellbarComp(fixture);
        shellbar.breakpoints = { s: 0, m: 200, l: 400, xl: 1000 };
        mockHostWidth(fixture.nativeElement.querySelector('fd-shellbar') as HTMLElement, 500);
        triggerBreakpoint(shellbar);
        fixture.detectChanges();

        const actions = getActionsComp(fixture);
        actions._toggleSearch();
        flush();
        fixture.detectChanges();

        const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
        expect(searchInput).not.toBeNull();
        expect(hasHiddenAncestor(searchInput)).toBe(false);
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).toBeNull();
    }));
});

// Auto size without a context area keeps Search in the centre outlet at xl.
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

// Keep mocked widths stable when Shellbar elements are recreated during replacement.
const searchSpace = { product: 0, actions: 0 };

/** Mock the rendered widths that determine Search's available inline space. */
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

    const cs = getComputedStyle(shellbarEl);
    expect(parseFloat(cs.paddingInlineStart) || 0).toBe(0);
    expect(parseFloat(cs.paddingInlineEnd) || 0).toBe(0);
    expect(parseFloat(cs.columnGap) || 0).toBe(0);
    return client - product - actions;
}

describe('Shellbar search space behavior at l and xl', () => {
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

    const BELOW_SEARCH_SPACE_THRESHOLD = { host: 700, client: 700, product: 300, actions: 53 };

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

    it('keeps Search inline at pinned size l even with 347px of space', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(DirectSearchHostComponent);

        expect(mockSearchSpace(shellbarEl, BELOW_SEARCH_SPACE_THRESHOLD)).toBe(347);
        recalc(shellbarComp, fixture);
        expect(shellbarEl.classList.contains('fd-shellbar--l')).toBe(true);

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
        expect(searchInput).not.toBeNull();
        expect(hasHiddenAncestor(searchInput)).toBe(false);
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).toBeNull();
    }));

    it('keeps Search inline at xl without a context area', fakeAsync(() => {
        const { fixture, shellbarComp, shellbarEl } = create(XlNoContextHostComponent);

        expect(mockSearchSpace(shellbarEl, { host: 1300, client: 1300, product: 1000, actions: 100 })).toBe(200);
        recalc(shellbarComp, fixture);

        expect(shellbarEl.classList.contains('fd-shellbar--xl')).toBe(true);
        const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
        expect(searchInput).not.toBeNull();
        expect(hasHiddenAncestor(searchInput)).toBe(false);
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).toBeNull();
    }));

    it('uses current available space when Search opens without a resize', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(AutoSizeReplacementHostComponent);

        expect(mockSearchSpace(shellbarEl, { host: 700, client: 700, product: 250, actions: 50 })).toBe(400);
        recalc(shellbarComp, fixture);
        expect(fixture.nativeElement.querySelector('.fd-shellbar')?.classList.contains('fd-shellbar--l')).toBe(true);

        expect(mockSearchSpace(shellbarEl, { host: 700, client: 700, product: 301, actions: 52 })).toBe(347);

        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();

        const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
        expect(searchInput).not.toBeNull();
        expect(hasHiddenAncestor(searchInput)).toBe(false);
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).not.toBeNull();
    }));

    it('moves open Search into the replacement when it no longer fits', fakeAsync(() => {
        const { fixture, shellbarComp, actionsComp, shellbarEl } = create(AutoSizeReplacementHostComponent);

        expect(mockSearchSpace(shellbarEl, { host: 700, client: 700, product: 250, actions: 50 })).toBe(400);
        recalc(shellbarComp, fixture);
        actionsComp._toggleSearch();
        flush();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).toBeNull();

        jest.spyOn(shellbarComp, '_actionsExceedShellbarWidth').mockReturnValue(true);
        recalc(shellbarComp, fixture);

        const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
        expect(searchInput).not.toBeNull();
        expect(hasHiddenAncestor(searchInput)).toBe(false);
        expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).not.toBeNull();
    }));

    describe('replacement opened at l', () => {
        function openReplacementAt347(): ReturnType<typeof create<AutoSizeReplacementHostComponent>> {
            const ctx = create(AutoSizeReplacementHostComponent);
            expect(mockSearchSpace(ctx.shellbarEl, BELOW_SEARCH_SPACE_THRESHOLD)).toBe(347);
            recalc(ctx.shellbarComp, ctx.fixture);
            ctx.actionsComp._toggleSearch();
            flush();
            ctx.fixture.detectChanges();
            expect(ctx.fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).not.toBeNull();
            return ctx;
        }

        it('keeps the replacement open when available space grows within l', fakeAsync(() => {
            const { fixture, shellbarComp, shellbarEl } = openReplacementAt347();

            mockSearchSpace(shellbarEl, { host: 1000, client: 1000, product: 300, actions: 53 });
            recalc(shellbarComp, fixture);

            expect(shellbarEl.classList.contains('fd-shellbar--l')).toBe(true);
            expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).not.toBeNull();
        }));

        it('returns Search inline when the size changes to xl', fakeAsync(() => {
            const { fixture, shellbarComp, shellbarEl } = openReplacementAt347();

            mockSearchSpace(shellbarEl, { host: 1300, client: 1300, product: 300, actions: 53 });
            recalc(shellbarComp, fixture);

            expect(shellbarEl.classList.contains('fd-shellbar--xl')).toBe(true);
            expect(fixture.nativeElement.querySelector('.fd-shellbar__action--mobile button')).toBeNull();
            const searchInput = fixture.nativeElement.querySelector('fd-shellbar input') as HTMLInputElement | null;
            expect(searchInput).not.toBeNull();
            expect(hasHiddenAncestor(searchInput)).toBe(false);
        }));
    });
});
