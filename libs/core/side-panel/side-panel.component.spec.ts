import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick, waitForAsync } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RtlService } from '@fundamental-ngx/cdk/utils';
import { MenuComponent } from '@fundamental-ngx/core/menu';
import { SidePanelContentDirective } from './side-panel-content.directive';
import { SidePanelBadgeAnimation, SidePanelItemComponent } from './side-panel-item.component';
import { SidePanelMainComponent } from './side-panel-main.component';
import { SidePanelComponent, SidePanelMode, SidePanelSide } from './side-panel.component';

@Component({
    selector: 'fd-test-host',
    template: `
        <fd-side-panel
            [side]="side()"
            [(activeItem)]="activeItem"
            [(mode)]="mode"
            ariaLabel="Groups"
            [toggleShortcut]="true"
        >
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="tasks" icon="task" label="Tasks" [disabled]="true">
                <ng-template fdSidePanelContent>Tasks content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class TestHostComponent {
    readonly side = signal<SidePanelSide>('right');
    activeItem: string | null = null;
    mode: SidePanelMode = 'collapsed';
}

@Component({
    selector: 'fd-two-action-test-host',
    template: `
        <fd-side-panel>
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class TwoActionTestHostComponent {}

@Component({
    selector: 'fd-single-action-test-host',
    template: `
        <fd-side-panel [(open)]="open" [(activeItem)]="activeItem" ariaLabel="Single group">
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class SingleActionTestHostComponent {
    open = false;
    activeItem: string | null = null;
}

// The interactive element per item is the <li role="menuitem"> (menubar/menuitem model).
function getOptions(fixture: ComponentFixture<unknown>): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.fd-side-panel__list [role="menuitem"]'));
}

function getToolbar(fixture: ComponentFixture<unknown>): HTMLElement {
    return fixture.nativeElement.querySelector('.fd-side-panel__toolbar');
}

function getNavArrow(fixture: ComponentFixture<unknown>): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.fd-side-panel__nav-arrow');
}

describe('SidePanelComponent', () => {
    let host: TestHostComponent;
    let fixture: ComponentFixture<TestHostComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [TestHostComponent]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(TestHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should render one option per projected item', () => {
        expect(getOptions(fixture).length).toBe(3);
    });

    it('should position the action bar according to `side`', () => {
        const panel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel');
        expect(panel.classList).toContain('fd-side-panel--right');

        host.side.set('left');
        fixture.detectChanges();
        expect(panel.classList).toContain('fd-side-panel--left');
    });

    it('should expose the action bar + content panel as a region labelled "Side Panel"', () => {
        const hostEl: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel');
        expect(hostEl.getAttribute('role')).toBeNull();

        const region: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__region');
        expect(region.getAttribute('role')).toBe('region');
        expect(region.getAttribute('aria-label')).toBe('Side Panel');
        expect(region.querySelector('.fd-side-panel__action-bar')).toBeTruthy();
    });

    it('should emit the DOM in visual order for the docked side (Tab order matches what is seen)', () => {
        const order = (): string[] =>
            Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.fd-side-panel > *')).map((el) =>
                el.classList.contains('fd-side-panel__main-container') ? 'main' : 'region'
            );
        const regionOrder = (): string[] =>
            Array.from<HTMLElement>(fixture.nativeElement.querySelector('.fd-side-panel__region').children).map((el) =>
                el.classList.contains('fd-side-panel__action-bar') ? 'bar' : 'other'
            );

        // right: main | region[... bar]
        expect(order()).toEqual(['main', 'region']);
        expect(regionOrder().at(-1)).toBe('bar');

        host.side.set('left');
        fixture.detectChanges();

        // left: region[bar ...] | main
        expect(order()).toEqual(['region', 'main']);
        expect(regionOrder()[0]).toBe('bar');
    });

    it('should render a vertical toolbar wrapping a vertical menubar, labelled once on the menubar', () => {
        const toolbar = getToolbar(fixture);
        expect(toolbar.getAttribute('role')).toBe('toolbar');
        expect(toolbar.getAttribute('aria-orientation')).toBe('vertical');

        const menubar: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__list');
        expect(menubar.getAttribute('role')).toBe('menubar');
        expect(menubar.getAttribute('aria-orientation')).toBe('vertical');
        // The menubar is where focus lands, so it carries the name. The same name on the wrapper
        // as well would be announced twice.
        expect(menubar.getAttribute('aria-label')).toBe('Groups');
        expect(toolbar.getAttribute('aria-label')).toBeNull();
    });

    it('should keep the toolbar role when some of the three items are disabled', () => {
        // "Tasks" is disabled in the test host: it is still part of the group.
        expect(getOptions(fixture).filter((option) => option.getAttribute('aria-disabled') === 'true')).toHaveLength(1);
        expect(getOptions(fixture)).toHaveLength(3);
        expect(getToolbar(fixture).getAttribute('role')).toBe('toolbar');
    });

    it('should expose menu items with the group name and disabled state', () => {
        const [filter, , tasks] = getOptions(fixture);
        expect(filter.getAttribute('role')).toBe('menuitem');
        expect(filter.getAttribute('aria-label')).toBe('Filter');
        expect(filter.getAttribute('title')).toBe('Filter');
        expect(tasks.getAttribute('aria-disabled')).toBe('true');
    });

    it('should activate an item on click and emit activeItemChange via two-way binding', () => {
        const [filter] = getOptions(fixture);
        filter.click();
        fixture.detectChanges();

        expect(host.activeItem).toBe('filter');
        expect(filter.classList).toContain('is-active');
        expect(filter.getAttribute('aria-expanded')).toBe('true');
    });

    it('should toggle the active item off when its option is clicked again', () => {
        const [filter] = getOptions(fixture);
        filter.click();
        fixture.detectChanges();
        expect(host.activeItem).toBe('filter');

        filter.click();
        fixture.detectChanges();
        expect(host.activeItem).toBeNull();
        expect(filter.classList).not.toContain('is-active');
        expect(filter.getAttribute('aria-expanded')).toBe('false');
    });

    it('should not activate a disabled item', () => {
        const disabled = getOptions(fixture)[2];
        expect(disabled.getAttribute('aria-disabled')).toBe('true');

        disabled.click();
        fixture.detectChanges();

        expect(host.activeItem).toBeNull();
    });

    it('should activate the focused option on Enter', () => {
        const [, layout] = getOptions(fixture);
        getToolbar(fixture).dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
        );
        fixture.detectChanges();
        getToolbar(fixture).dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
        );
        fixture.detectChanges();

        expect(host.activeItem).toBe('layout');
        expect(layout.getAttribute('aria-expanded')).toBe('true');
    });

    it('should use a roving tabindex, defaulting the first item to tabindex 0', () => {
        const [first, second] = getOptions(fixture);
        expect(first.getAttribute('tabindex')).toBe('0');
        expect(second.getAttribute('tabindex')).toBe('-1');
    });

    it('should move roving focus with ArrowDown, visiting disabled items', () => {
        const [first, second, disabled] = getOptions(fixture);
        const toolbar = getToolbar(fixture);

        toolbar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        fixture.detectChanges();
        expect(second.getAttribute('tabindex')).toBe('0');
        expect(first.getAttribute('tabindex')).toBe('-1');

        // ARIA menuitem spec: disabled items must remain keyboard-focusable.
        toolbar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        fixture.detectChanges();
        expect(disabled.getAttribute('tabindex')).toBe('0');
        expect(second.getAttribute('tabindex')).toBe('-1');
    });

    describe('mode toggle (multi-action)', () => {
        it('should default to collapsed mode', () => {
            const panel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel');
            expect(panel.classList).not.toContain('fd-side-panel--expanded');
        });

        it('should add expanded class when nav arrow is clicked', () => {
            const navArrow = getNavArrow(fixture);
            navArrow.click();
            fixture.detectChanges();

            const panel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel');
            expect(panel.classList).toContain('fd-side-panel--expanded');
            expect(host.mode).toBe('expanded');
        });

        it('should return to collapsed mode on second nav arrow click', () => {
            const navArrow = getNavArrow(fixture);
            navArrow.click();
            fixture.detectChanges();
            navArrow.click();
            fixture.detectChanges();

            const panel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel');
            expect(panel.classList).not.toContain('fd-side-panel--expanded');
            expect(host.mode).toBe('collapsed');
        });

        it('should show action labels in icons-label mode', () => {
            const navArrow = getNavArrow(fixture);
            navArrow.click();
            fixture.detectChanges();

            const labels = fixture.nativeElement.querySelectorAll('.fd-side-panel__action-label');
            expect(labels.length).toBeGreaterThan(0);
        });

        it('nav arrow aria-expanded reflects mode state', () => {
            const navArrow = getNavArrow(fixture);
            expect(navArrow.getAttribute('aria-expanded')).toBe('false');

            navArrow.click();
            fixture.detectChanges();
            expect(navArrow.getAttribute('aria-expanded')).toBe('true');
        });

        it('should clear the active item when the bar expands, so clicking it again re-opens the panel', () => {
            const [filterOption] = getOptions(fixture);
            filterOption.click();
            fixture.detectChanges();
            expect(host.activeItem).toBe('filter');

            getNavArrow(fixture).click();
            fixture.detectChanges();
            expect(host.mode).toBe('expanded');
            expect(host.activeItem).toBeNull();
            expect(filterOption.getAttribute('aria-expanded')).toBe('false');
            expect(filterOption.classList).not.toContain('is-active');

            // The bar is expanded, so the click collapses it and activates (not toggles off) the item.
            filterOption.click();
            fixture.detectChanges();
            expect(host.activeItem).toBe('filter');
            expect(filterOption.getAttribute('aria-expanded')).toBe('true');
            expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel')).toBeTruthy();
        });

        it('should re-open the panel when clicking a stale active item while the panel is closed', () => {
            const [filterOption] = getOptions(fixture);
            const panel = fixture.debugElement.query(By.directive(SidePanelComponent))
                .componentInstance as SidePanelComponent;
            // consumer sets an active item without opening the panel
            panel.activeItem.set('filter');
            fixture.detectChanges();
            expect(panel.open()).toBe(false);

            filterOption.click();
            fixture.detectChanges();
            expect(panel.open()).toBe(true);
            expect(panel.activeItem()).toBe('filter');
        });

        it('should collapse the bar and open content when an item is clicked in expanded mode', () => {
            const navArrow = getNavArrow(fixture);
            navArrow.click();
            fixture.detectChanges();
            expect(host.mode).toBe('expanded');

            const [filterOption] = getOptions(fixture);
            filterOption.click();
            fixture.detectChanges();

            expect(host.mode).toBe('collapsed');
            expect(host.activeItem).toBe('filter');

            const panel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel');
            expect(panel.classList).not.toContain('fd-side-panel--expanded');
        });
    });
});

describe('SidePanelComponent — single-action', () => {
    let host: SingleActionTestHostComponent;
    let fixture: ComponentFixture<SingleActionTestHostComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [SingleActionTestHostComponent]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(SingleActionTestHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should not render action buttons in single-action mode', () => {
        const actionButtons = fixture.nativeElement.querySelectorAll('.fd-side-panel__action');
        expect(actionButtons.length).toBe(0);
    });

    it('should render the nav arrow', () => {
        expect(getNavArrow(fixture)).not.toBeNull();
    });

    it('nav arrow click should open the panel and set activeItem', () => {
        const navArrow = getNavArrow(fixture);
        navArrow.click();
        fixture.detectChanges();

        expect(host.open).toBe(true);
        expect(host.activeItem).toBe('filter');
    });

    it('second nav arrow click should close the panel and clear activeItem', () => {
        const navArrow = getNavArrow(fixture);
        navArrow.click();
        fixture.detectChanges();
        navArrow.click();
        fixture.detectChanges();

        expect(host.open).toBe(false);
        expect(host.activeItem).toBeNull();
    });

    it('nav arrow aria-expanded reflects open state', () => {
        const navArrow = getNavArrow(fixture);
        expect(navArrow.getAttribute('aria-expanded')).toBe('false');

        navArrow.click();
        fixture.detectChanges();
        expect(navArrow.getAttribute('aria-expanded')).toBe('true');
    });

    it('should close the panel on Escape', () => {
        const navArrow = getNavArrow(fixture);
        navArrow.click();
        fixture.detectChanges();
        expect(host.open).toBe(true);

        const sidePanelEl: HTMLElement = fixture.nativeElement.querySelector('fd-side-panel');
        sidePanelEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        fixture.detectChanges();

        expect(host.open).toBe(false);
        expect(host.activeItem).toBeNull();
    });

    it('should move focus to the close button when the panel opens', async () => {
        const navArrow = getNavArrow(fixture);
        navArrow.click();
        fixture.detectChanges();
        // Focus is moved into the content panel on the next animation frame so Esc keeps working
        // (the action bar — and its nav arrow — is display:none while a single-action panel is open).
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        fixture.detectChanges();

        const closeButton = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
        expect(document.activeElement).toBe(closeButton);
    });

    it('content panel uses full defaultWidth (20rem) when open — no collapsed bar to share space with', () => {
        const component = fixture.debugElement.query(By.directive(SidePanelComponent))
            .componentInstance as SidePanelComponent;
        const navArrow = getNavArrow(fixture);
        navArrow.click();
        fixture.detectChanges();
        expect(component['contentPanelWidthStyle']()).toBe(component.defaultWidth());
    });
});

@Component({
    selector: 'fd-content-panel-test-host',
    template: `
        <fd-side-panel [(open)]="open" [(activeItem)]="activeItem" ariaLabel="Groups" [resizable]="true">
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class ContentPanelTestHostComponent {
    open = false;
    activeItem: string | null = null;
}

describe('SidePanelComponent — content panel', () => {
    let host: ContentPanelTestHostComponent;
    let fixture: ComponentFixture<ContentPanelTestHostComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [ContentPanelTestHostComponent]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(ContentPanelTestHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should not render content panel when open is false', () => {
        const panel = fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        expect(panel).toBeNull();
    });

    it('should render content panel when an action is clicked', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();

        expect(host.open).toBe(true);
        expect(host.activeItem).toBe('filter');

        const panel = fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        expect(panel).not.toBeNull();
    });

    it('should render the active group content inside the panel body', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();

        const body = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-body');
        expect(body.textContent).toContain('Filter content');
    });

    it('should show the active group name in the panel header', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();

        const title = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-title');
        expect(title.textContent.trim()).toBe('Filter');
    });

    it('should close the content panel when clicking the active action button again', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();
        expect(host.open).toBe(true);

        filterButton.click();
        fixture.detectChanges();
        expect(host.open).toBe(false);
        expect(host.activeItem).toBeNull();

        const panel = fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        expect(panel).toBeNull();
    });

    describe('Tab from the action bar', () => {
        const pressTab = (el: HTMLElement, init: KeyboardEventInit = {}): KeyboardEvent => {
            const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, ...init });
            el.dispatchEvent(event);
            return event;
        };

        it('moves focus to the close button of the open content panel', () => {
            const [filterButton] = Array.from<HTMLElement>(
                fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
            );
            filterButton.click();
            fixture.detectChanges();
            filterButton.focus();

            const event = pressTab(filterButton);

            const close = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
            expect(document.activeElement).toBe(close);
            expect(event.defaultPrevented).toBe(true);
        });

        it('does not intercept Shift+Tab', () => {
            const [filterButton] = Array.from<HTMLElement>(
                fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
            );
            filterButton.click();
            fixture.detectChanges();
            filterButton.focus();

            const event = pressTab(filterButton, { shiftKey: true });

            expect(event.defaultPrevented).toBe(false);
            expect(document.activeElement).not.toBe(
                fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close')
            );
        });

        it('returns focus to the active tab on Shift+Tab from the close button', () => {
            const [filterButton] = Array.from<HTMLElement>(
                fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
            );
            filterButton.click();
            fixture.detectChanges();
            const close: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
            close.focus();

            const event = pressTab(close, { shiftKey: true });

            expect(event.defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(getOptions(fixture)[0]);
        });

        it('does not intercept plain Tab on the close button', () => {
            const [filterButton] = Array.from<HTMLElement>(
                fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
            );
            filterButton.click();
            fixture.detectChanges();
            const close: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');

            const event = pressTab(close);

            expect(event.defaultPrevented).toBe(false);
        });

        it('does not intercept Tab while the panel is closed', () => {
            const [filterButton] = Array.from<HTMLElement>(
                fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
            );
            filterButton.focus();

            const event = pressTab(filterButton);

            expect(event.defaultPrevented).toBe(false);
            expect(document.activeElement).not.toBe(
                fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close')
            );
        });
    });

    it('should close the content panel via the close button', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();

        const closeButton: HTMLButtonElement = fixture.nativeElement.querySelector(
            '.fd-side-panel__content-panel-close'
        );
        closeButton.click();
        fixture.detectChanges();

        expect(host.open).toBe(false);
        expect(host.activeItem).toBeNull();
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel')).toBeNull();
    });

    it('should return focus to the option when the close button is clicked', () => {
        const [filterOption] = Array.from<HTMLElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__list [role="menuitem"]')
        );
        filterOption.click();
        fixture.detectChanges();

        const closeButton: HTMLButtonElement = fixture.nativeElement.querySelector(
            '.fd-side-panel__content-panel-close'
        );
        closeButton.click();
        fixture.detectChanges();

        expect(document.activeElement).toBe(filterOption);
    });

    it('should switch active group without closing when another action is clicked', () => {
        const [filterButton, layoutButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();
        expect(host.activeItem).toBe('filter');

        layoutButton.click();
        fixture.detectChanges();
        expect(host.open).toBe(true);
        expect(host.activeItem).toBe('layout');

        const body = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-body');
        expect(body.textContent).toContain('Layout content');
    });

    it('should set role="region" and aria-label on the content panel', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();

        const panel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        expect(panel.getAttribute('role')).toBe('region');
        expect(panel.getAttribute('aria-label')).toBe('Filter');
    });

    it('should close the content panel when Escape is pressed on the host', () => {
        const [filterButton] = Array.from<HTMLButtonElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__action')
        );
        filterButton.click();
        fixture.detectChanges();
        expect(host.open).toBe(true);

        const sidePanelEl: HTMLElement = fixture.nativeElement.querySelector('fd-side-panel');
        sidePanelEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        fixture.detectChanges();

        expect(host.open).toBe(false);
        expect(host.activeItem).toBeNull();
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel')).toBeNull();
    });
});

@Component({
    selector: 'fd-overflow-test-host',
    template: `
        <fd-side-panel ariaLabel="Groups">
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="tasks" icon="task" label="Tasks">
                <ng-template fdSidePanelContent>Tasks content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="settings" icon="action-settings" label="Settings">
                <ng-template fdSidePanelContent>Settings content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class OverflowTestHostComponent {}

describe('SidePanelComponent — content panel Escape handling', () => {
    it('does not close the panel when Escape was already handled inside it', async () => {
        TestBed.configureTestingModule({ imports: [ContentPanelTestHostComponent] });
        const fixture = TestBed.createComponent(ContentPanelTestHostComponent);
        fixture.componentInstance.open = true;
        fixture.componentInstance.activeItem = 'filter';
        fixture.detectChanges();
        await fixture.whenStable();

        const panelEl: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        // e.g. a combobox inside the content panel closing its list on Escape
        panelEl.addEventListener('keydown', (e) => e.preventDefault());
        panelEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        fixture.detectChanges();

        expect(fixture.componentInstance.open).toBe(true);
    });
});

describe('SidePanelComponent — overflow', () => {
    let fixture: ComponentFixture<OverflowTestHostComponent>;

    function getSidePanel(): SidePanelComponent {
        return fixture.debugElement.query(By.directive(SidePanelComponent)).componentInstance as SidePanelComponent;
    }

    function setMeasurements(avail: number, navH: number, itemH: number, gap: number): void {
        const comp = getSidePanel();
        (comp as any)['_availBarHeight'].set(avail);
        (comp as any)['_navContainerH'].set(navH);
        (comp as any)['_itemContainerH'].set(itemH);
        (comp as any)['_itemGapPx'].set(gap);
        fixture.detectChanges();
    }

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [OverflowTestHostComponent]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(OverflowTestHostComponent);
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should not render overflow toggle when all items fit', () => {
        // 4 items each 48px + 4px gap, 60px nav, 300px bar — all fit
        setMeasurements(300, 60, 48, 4);
        const toggle = fixture.nativeElement.querySelector('.fd-side-panel__overflow-toggle');
        expect(toggle).toBeNull();
    });

    it('should render overflow toggle when items exceed available height', () => {
        // avail=200, nav=60, itemH=48, gap=4 → maxFit=Math.floor(140/52)=2, visible=1, overflow toggle shown
        setMeasurements(200, 60, 48, 4);
        const toggle = fixture.nativeElement.querySelector('.fd-side-panel__overflow-toggle');
        expect(toggle).not.toBeNull();
    });

    it('should hide option elements beyond visibleItemCount', () => {
        // visible=1 → options at index 1, 2, 3 get overflow-hidden class
        setMeasurements(200, 60, 48, 4);
        const options = Array.from<HTMLElement>(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__list [role="menuitem"]')
        );
        const hidden = options.filter((el) =>
            el.classList.contains('fd-side-panel__action-container--overflow-hidden')
        );
        expect(hidden.length).toBeGreaterThan(0);
    });

    it('should wire the overflow toggle as an fd-menu trigger', () => {
        setMeasurements(200, 60, 48, 4);
        const toggle: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__overflow-toggle');
        // [fdMenuTrigger] sets aria-haspopup; jsdom renders "true", real browsers "menu" — both are valid.
        expect(['menu', 'true']).toContain(toggle.getAttribute('aria-haspopup') ?? '');
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
    });

    it('should activate an overflow item without focusing its hidden option', () => {
        setMeasurements(200, 60, 48, 4);
        const comp = getSidePanel();
        const overflowItems = (comp as any)['overflowItems']();
        expect(overflowItems.length).toBeGreaterThan(0);

        (comp as any)['activateOverflowItem'](overflowItems[0]);
        fixture.detectChanges();

        expect(comp.activeItem()).toBe(overflowItems[0].id());
        expect(comp.open()).toBe(true);
    });

    it('should toggle an overflow item off when activated twice', () => {
        setMeasurements(200, 60, 48, 4);
        const comp = getSidePanel();
        const item = (comp as any)['overflowItems']()[0];

        (comp as any)['activateOverflowItem'](item);
        fixture.detectChanges();
        expect(comp.activeItem()).toBe(item.id());

        (comp as any)['activateOverflowItem'](item);
        fixture.detectChanges();
        expect(comp.activeItem()).toBeNull();
        expect(comp.open()).toBe(false);
    });
});

describe('SidePanelComponent — keyboard shortcuts & announcements', () => {
    let fixture: ComponentFixture<TestHostComponent>;

    function getHostEl(): HTMLElement {
        return fixture.nativeElement.querySelector('fd-side-panel');
    }

    function getOptionEls(): HTMLElement[] {
        return Array.from(fixture.nativeElement.querySelectorAll('.fd-side-panel__list [role="menuitem"]'));
    }

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [TestHostComponent]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(TestHostComponent);
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should toggle expanded mode on a global Shift+Ctrl/Cmd+P (focus outside the panel)', () => {
        const host = fixture.componentInstance;
        expect(host.mode).toBe('collapsed');

        // Dispatched from document.body — focus is NOT inside the panel — to prove the
        // shortcut is global (handled by the document listener, not the host listener).
        document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'P', code: 'KeyP', shiftKey: true, ctrlKey: true, bubbles: true })
        );
        fixture.detectChanges();
        expect(host.mode).toBe('expanded');

        document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'P', code: 'KeyP', shiftKey: true, metaKey: true, bubbles: true })
        );
        fixture.detectChanges();
        expect(host.mode).toBe('collapsed');
    });

    it('should ignore the global shortcut while typing in an editable field', () => {
        const host = fixture.componentInstance;
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'P',
                code: 'KeyP',
                shiftKey: true,
                ctrlKey: true,
                bubbles: true,
                cancelable: true
            })
        );
        input.remove();
        fixture.detectChanges();
        expect(host.mode).toBe('collapsed');
    });

    it('should ignore the global shortcut when another handler already consumed the event', () => {
        const host = fixture.componentInstance;
        const handled = (e: Event): void => e.preventDefault();
        document.body.addEventListener('keydown', handled);
        document.body.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'P',
                code: 'KeyP',
                shiftKey: true,
                ctrlKey: true,
                bubbles: true,
                cancelable: true
            })
        );
        document.body.removeEventListener('keydown', handled);
        fixture.detectChanges();
        expect(host.mode).toBe('collapsed');
    });

    it('should announce the new state when toggling via the nav arrow', () => {
        const announcer = TestBed.inject(LiveAnnouncer);
        const spy = jest.spyOn(announcer, 'announce');

        const navArrow: HTMLButtonElement = fixture.nativeElement.querySelector('.fd-side-panel__nav-arrow');
        navArrow.click();
        fixture.detectChanges();
        expect(spy).toHaveBeenCalledWith('Side panel expanded');

        navArrow.click();
        fixture.detectChanges();
        expect(spy).toHaveBeenCalledWith('Side panel collapsed');
    });

    it('should move focus between the active option and the open content panel with F6', () => {
        const [, layout] = getOptionEls();
        layout.click(); // activates "layout" and opens the content panel
        fixture.detectChanges();

        const contentPanel: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        expect(contentPanel).not.toBeNull();

        // F6 → into the content panel
        getHostEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', bubbles: true, cancelable: true }));
        fixture.detectChanges();
        expect(document.activeElement).toBe(contentPanel);

        // F6 again → back to the active option
        getHostEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', bubbles: true, cancelable: true }));
        fixture.detectChanges();
        expect(document.activeElement).toBe(layout);
    });
});

@Component({
    selector: 'fd-shortcut-off-test-host',
    template: `
        <fd-side-panel [(mode)]="mode" ariaLabel="Groups">
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class ShortcutOffTestHostComponent {
    mode: SidePanelMode = 'collapsed';
}

describe('SidePanelComponent — global toggle shortcut is opt-in', () => {
    it('does not react to Shift+Ctrl/Cmd+P unless `toggleShortcut` is set', () => {
        TestBed.configureTestingModule({ imports: [ShortcutOffTestHostComponent] });
        const fixture = TestBed.createComponent(ShortcutOffTestHostComponent);
        fixture.detectChanges();

        document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'P', code: 'KeyP', shiftKey: true, ctrlKey: true, bubbles: true })
        );
        fixture.detectChanges();
        expect(fixture.componentInstance.mode).toBe('collapsed');
    });
});

@Component({
    selector: 'fd-keys-test-host',
    template: `
        <fd-side-panel [(open)]="open" [(activeItem)]="activeItem" ariaLabel="Groups">
            <fd-side-panel-main><input id="main-input" /></fd-side-panel-main>
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent><input id="panel-input" /></ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelMainComponent, SidePanelContentDirective]
})
class KeysTestHostComponent {
    open = true;
    activeItem: string | null = 'filter';
}

describe('SidePanelComponent — Cmd/Ctrl+Arrow focus shortcut', () => {
    let fixture: ComponentFixture<KeysTestHostComponent>;

    function press(target: HTMLElement): KeyboardEvent {
        const event = new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            ctrlKey: true,
            bubbles: true,
            cancelable: true
        });
        target.dispatchEvent(event);
        return event;
    }

    beforeEach(async () => {
        TestBed.configureTestingModule({ imports: [KeysTestHostComponent] });
        fixture = TestBed.createComponent(KeysTestHostComponent);
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('leaves Ctrl+Arrow alone inside an input in the content panel (caret / word navigation)', () => {
        const input: HTMLInputElement = fixture.nativeElement.querySelector('#panel-input');
        expect(press(input).defaultPrevented).toBe(false);
    });

    it('leaves Ctrl+Arrow alone inside the main slot', () => {
        const input: HTMLInputElement = fixture.nativeElement.querySelector('#main-input');
        expect(press(input).defaultPrevented).toBe(false);
    });

    it('still moves focus into the content panel from the action bar', () => {
        const option: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__list [role="menuitem"]');
        const event = press(option);
        expect(event.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.fd-side-panel__content-panel'));
    });
});

describe('SidePanelComponent — RTL', () => {
    function create(side: SidePanelSide, rtl: boolean): ComponentFixture<TestHostComponent> {
        TestBed.configureTestingModule({
            imports: [TestHostComponent],
            providers: [{ provide: RtlService, useValue: { rtl: signal(rtl) } }]
        });
        const fixture = TestBed.createComponent(TestHostComponent);
        fixture.componentInstance.side.set(side);
        fixture.detectChanges();
        return fixture;
    }

    function navArrowIcon(fixture: ComponentFixture<TestHostComponent>): string {
        const panel = fixture.debugElement.query(By.directive(SidePanelComponent))
            .componentInstance as SidePanelComponent;
        return panel['navArrowIcon']();
    }

    it('mirrors the nav arrow so it points at the content-facing side', () => {
        const ltr = create('right', false);
        // right-docked, LTR: content is on the left of the bar -> arrow points left
        expect(navArrowIcon(ltr)).toBe('slim-arrow-left');
        TestBed.resetTestingModule();
        // RTL flips the bar to the physical left, so the content is on its right -> arrow points right
        expect(navArrowIcon(create('right', true))).toBe('slim-arrow-right');
    });

    it('keeps the DOM order for a right-docked panel in RTL (flex row follows the inline direction)', () => {
        const fixture = create('right', true);
        const children = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.fd-side-panel > *'));
        expect(children[0].classList).toContain('fd-side-panel__main-container');
        expect(children[1].classList).toContain('fd-side-panel__region');
    });
});

describe('SidePanelComponent — resize state & splitter', () => {
    let host: ContentPanelTestHostComponent;
    let fixture: ComponentFixture<ContentPanelTestHostComponent>;
    let component: SidePanelComponent;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [ContentPanelTestHostComponent]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(ContentPanelTestHostComponent);
        host = fixture.componentInstance;
        host.open = true;
        host.activeItem = 'filter';
        fixture.detectChanges();
        await fixture.whenStable();
        component = fixture.debugElement.query(By.directive(SidePanelComponent))
            .componentInstance as SidePanelComponent;
    });

    describe('resize state', () => {
        it('contentPanelWidthStyle reflects DOM-measured width when panel is open (splitter shows and measures on afterNextRender)', () => {
            // measureBounds() now runs eagerly via afterNextRender because showSplitter() is true when open.
            // jsdom derives clientWidth from the initial rem-based inline style (15.75rem × 16 = 252px).
            expect(component['contentPanelWidthPx']()).not.toBeNull();
            expect(component['contentPanelWidthStyle']()).toBe(`${component['contentPanelWidthPx']()}px`);
        });

        it('contentPanelWidthStyle falls back to defaultWidth when panel is closed (expanded action bar mode)', () => {
            component.open.set(false);
            fixture.detectChanges();
            expect(component['contentPanelWidthStyle']()).toBe(component.defaultWidth());
        });

        it('contentPanelWidthStyle returns px once resized', () => {
            component['contentPanelWidthPx'].set(260);
            expect(component['contentPanelWidthStyle']()).toBe('260px');
        });
    });

    describe('splitter bar', () => {
        beforeEach(() => {
            fixture.detectChanges();
        });

        it('renders a separator at the side panel edge (outside the content panel)', () => {
            const bar = fixture.nativeElement.querySelector('.fd-side-panel__region > fd-resize-splitter');
            expect(bar).toBeTruthy();
            expect(bar.getAttribute('role')).toBe('separator');
            // the splitter is a host-level sibling of the content panel, not a child of it
            expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel fd-resize-splitter')).toBeNull();
        });

        it('updates contentPanelWidthPx when the splitter emits a new size', () => {
            const bar = fixture.nativeElement.querySelector('fd-resize-splitter') as HTMLElement;
            component['measureBounds']();
            bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
            fixture.detectChanges();
            expect(component['contentPanelWidthPx']()).not.toBeNull();
        });
    });

    describe('width menu', () => {
        beforeEach(() => {
            fixture.detectChanges();
            component['measureBounds']();
            component['resizeMinPx'].set(150);
            component['resizeMaxPx'].set(500);
        });

        it('right-click opens the menu and suppresses the native menu', () => {
            const bar = fixture.nativeElement.querySelector('fd-resize-splitter') as HTMLElement;
            const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
            bar.dispatchEvent(evt);
            fixture.detectChanges();
            expect(evt.defaultPrevented).toBe(true);
            expect(component['widthMenu']()?.isOpen()).toBe(true);
        });

        it('expandToMax sets width to the max bound', () => {
            component['setWidthToMax']();
            expect(component['contentPanelWidthPx']()).toBe(500);
        });

        it('collapseToMin sets width to the min bound', () => {
            component['setWidthToMin']();
            expect(component['contentPanelWidthPx']()).toBe(150);
        });

        it('resetToDefault reverts to the resolved default px value', () => {
            component['contentPanelWidthPx'].set(300);
            component['resetWidthToDefault']();
            const defaultPx = component['resizeDefaultPx']();
            expect(component['contentPanelWidthPx']()).toBe(defaultPx);
            expect(component['contentPanelWidthStyle']()).toBe(`${defaultPx}px`);
        });

        it('Shift+F10 on the bar opens the menu', () => {
            const bar = fixture.nativeElement.querySelector('fd-resize-splitter') as HTMLElement;
            bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }));
            fixture.detectChanges();
            expect(component['widthMenu']()?.isOpen()).toBe(true);
        });
    });

    describe('expanded action bar drag to minimum', () => {
        beforeEach(() => {
            component.open.set(false);
            component.mode.set('expanded');
            fixture.detectChanges();
            component['resizeMinPx'].set(150);
            component['resizeMaxPx'].set(500);
        });

        it('stays in expanded mode when dragged to minimum — no auto-collapse', () => {
            component['contentPanelWidthPx'].set(150);
            component['onResizeEnd']();
            expect(component.mode()).toBe('expanded');
        });

        it('does not collapse when width is above minimum', () => {
            component['contentPanelWidthPx'].set(200);
            component['onResizeEnd']();
            expect(component.mode()).toBe('expanded');
        });

        it('contentPanelWidthPx is preserved at minimum after drag — user can drag back to expand', () => {
            component['contentPanelWidthPx'].set(150);
            component['onResizeEnd']();
            expect(component['contentPanelWidthPx']()).toBe(150);
        });
    });
});

@Component({
    selector: 'fd-main-slot-test-host',
    template: `
        <fd-side-panel ariaLabel="Groups" [resizable]="true">
            <fd-side-panel-main><p id="page">Page body</p></fd-side-panel-main>
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelMainComponent, SidePanelContentDirective]
})
class MainSlotTestHostComponent {}

describe('SidePanel main-content slot', () => {
    it('projects fd-side-panel-main content', () => {
        TestBed.configureTestingModule({ imports: [MainSlotTestHostComponent] });
        const fixture = TestBed.createComponent(MainSlotTestHostComponent);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('#page')?.textContent).toBe('Page body');
        expect(fixture.nativeElement.querySelector('.fd-side-panel__main-container')).toBeTruthy();
    });
});

@Component({
    selector: 'fd-main-slot-not-resizable-test-host',
    template: `
        <fd-side-panel ariaLabel="Groups" [resizable]="false">
            <fd-side-panel-main><p>Page body</p></fd-side-panel-main>
            <fd-side-panel-item id="filter" icon="filter" label="Filter">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="layout" icon="menu2" label="Layout">
                <ng-template fdSidePanelContent>Layout content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelMainComponent, SidePanelContentDirective]
})
class MainSlotNotResizableTestHostComponent {}

describe('SidePanel resizable splitter', () => {
    function openPanel(fixture: ComponentFixture<unknown>): SidePanelComponent {
        const panel = fixture.debugElement.query(By.directive(SidePanelComponent))
            .componentInstance as SidePanelComponent;
        panel.activeItem.set('filter');
        panel.open.set(true);
        fixture.detectChanges();
        return panel;
    }

    it('renders fd-resize-splitter when resizable and open', () => {
        TestBed.configureTestingModule({ imports: [MainSlotTestHostComponent] });
        const fixture = TestBed.createComponent(MainSlotTestHostComponent);
        fixture.detectChanges();
        openPanel(fixture);
        expect(fixture.nativeElement.querySelector('fd-resize-splitter')).toBeTruthy();
    });

    it('does NOT render the splitter when resizable=false', () => {
        TestBed.configureTestingModule({ imports: [MainSlotNotResizableTestHostComponent] });
        const fixture = TestBed.createComponent(MainSlotNotResizableTestHostComponent);
        fixture.detectChanges();
        openPanel(fixture);
        expect(fixture.nativeElement.querySelector('fd-resize-splitter')).toBeFalsy();
    });

    it('seeds separator ARIA as soon as the splitter appears (before any interaction)', () => {
        TestBed.configureTestingModule({ imports: [MainSlotTestHostComponent] });
        const fixture = TestBed.createComponent(MainSlotTestHostComponent);
        fixture.detectChanges();
        openPanel(fixture);
        const splitter = fixture.nativeElement.querySelector('fd-resize-splitter');
        expect(splitter.getAttribute('aria-valuenow')).not.toBeNull();
    });

    it('double-click cycles default -> max -> min -> default', () => {
        TestBed.configureTestingModule({ imports: [MainSlotTestHostComponent] });
        const fixture = TestBed.createComponent(MainSlotTestHostComponent);
        fixture.detectChanges();
        const panel = openPanel(fixture);
        // cycleWidth() re-measures from the DOM; jsdom has no layout, so stub measureBounds
        // to keep the bounds we set below. The cycle logic is what this test verifies.
        jest.spyOn(panel as any, 'measureBounds').mockImplementation(() => {});
        (panel as any).resizeDefaultPx.set(250);
        (panel as any).resizeMaxPx.set(400);
        (panel as any).resizeMinPx.set(100);

        (panel as any).cycleWidth(); // 1st -> max
        expect((panel as any).contentPanelWidthPx()).toBe(400);
        (panel as any).cycleWidth(); // 2nd -> min
        expect((panel as any).contentPanelWidthPx()).toBe(100);
        (panel as any).cycleWidth(); // 3rd -> default
        expect((panel as any).contentPanelWidthPx()).toBe(250);
    });
});

const MOBILE_ITEM_LABELS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
const MOBILE_ITEM_ICONS = ['filter', 'menu2', 'task', 'action', 'home', 'search', 'settings', 'cart'];

function mobileItems(count: number): { id: string; icon: string; label: string; disabled?: boolean }[] {
    return Array.from({ length: count }, (_, i) => ({
        id: `item-${i + 1}`,
        icon: MOBILE_ITEM_ICONS[i],
        label: MOBILE_ITEM_LABELS[i]
    }));
}

@Component({
    selector: 'fd-mobile-test-host',
    template: `
        <fd-side-panel
            ariaLabel="Groups"
            toggleShortcut
            [mobile]="mobile()"
            [resizable]="resizable()"
            [(mode)]="mode"
            [(open)]="open"
            [(activeItem)]="activeItem"
        >
            <fd-side-panel-main><p>Page body</p></fd-side-panel-main>
            @for (item of items(); track item.id) {
                <fd-side-panel-item
                    [id]="item.id"
                    [icon]="item.icon"
                    [label]="item.label"
                    [disabled]="item.disabled ?? false"
                >
                    <ng-template fdSidePanelContent>{{ item.label }} content</ng-template>
                </fd-side-panel-item>
            }
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelMainComponent, SidePanelContentDirective]
})
class MobileTestHostComponent {
    readonly items = signal(mobileItems(4));
    readonly mobile = signal(false);
    readonly resizable = signal(false);
    readonly mode = signal<SidePanelMode>('collapsed');
    readonly open = signal(false);
    readonly activeItem = signal<string | null>(null);
}

describe('SidePanelComponent — mobile', () => {
    let fixture: ComponentFixture<MobileTestHostComponent>;
    let host: MobileTestHostComponent;

    const hostEl = (): HTMLElement => fixture.nativeElement.querySelector('fd-side-panel');

    beforeEach(() => {
        TestBed.configureTestingModule({ imports: [MobileTestHostComponent] });
        fixture = TestBed.createComponent(MobileTestHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('adds the fd-side-panel--mobile host class only when mobile', () => {
        expect(hostEl().classList).not.toContain('fd-side-panel--mobile');

        host.mobile.set(true);
        fixture.detectChanges();
        expect(hostEl().classList).toContain('fd-side-panel--mobile');

        host.mobile.set(false);
        fixture.detectChanges();
        expect(hostEl().classList).not.toContain('fd-side-panel--mobile');
    });

    it('ignores expanded mode in mobile', () => {
        host.mode.set('expanded');
        fixture.detectChanges();
        expect(hostEl().classList).toContain('fd-side-panel--expanded');

        host.mobile.set(true);
        fixture.detectChanges();
        expect(hostEl().classList).not.toContain('fd-side-panel--expanded');
        expect(hostEl().classList).toContain('fd-side-panel--mobile');
    });

    it('does not render the splitter in mobile', () => {
        host.resizable.set(true);
        host.activeItem.set('item-1');
        host.open.set(true);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('fd-resize-splitter')).not.toBeNull();

        host.mobile.set(true);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('fd-resize-splitter')).toBeNull();
    });

    it('keeps all items visible in mobile even when the measured bar height is too small', () => {
        host.mobile.set(true);
        fixture.detectChanges();
        // jsdom has no layout: feed the measurements a too-short desktop bar would produce.
        const panel = fixture.debugElement.query(By.directive(SidePanelComponent)).componentInstance as any;
        (panel._availBarHeight as any).set(100);
        (panel._itemContainerH as any).set(60);
        fixture.detectChanges();
        expect(getOptions(fixture)).toHaveLength(4);
        expect(fixture.nativeElement.querySelector('.fd-side-panel__overflow-toggle')).toBeNull();
    });

    it('ignores the nav arrow toggle in multi-action mobile', () => {
        host.mobile.set(true);
        host.open.set(true);
        host.activeItem.set('item-1');
        fixture.detectChanges();
        // There is no nav arrow in multi-action mobile; the expand/collapse shortcut is the only way to toggle.
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'P', code: 'KeyP', shiftKey: true, ctrlKey: true, bubbles: true })
        );
        fixture.detectChanges();

        expect(host.mode()).toBe('collapsed');
        expect(host.open()).toBe(true);
        expect(host.activeItem()).toBe('item-1');
    });

    it('does not collapse an expanded mode on Escape in mobile', () => {
        host.mode.set('expanded');
        host.mobile.set(true);
        fixture.detectChanges();

        fixture.nativeElement
            .querySelector('fd-side-panel')
            .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        fixture.detectChanges();

        expect(host.mode()).toBe('expanded');
    });

    it('closes the panel when the open item is removed, e.g. when only one item is left', () => {
        host.mobile.set(true);
        fixture.detectChanges();
        getOptions(fixture)[2].click();
        fixture.detectChanges();
        expect(host.activeItem()).toBe('item-3');

        host.items.set(mobileItems(1));
        fixture.detectChanges();
        fixture.detectChanges();

        expect(host.open()).toBe(false);
        expect(host.activeItem()).toBeNull();
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel')).toBeNull();
    });

    it('closes the panel when the open item is removed on desktop', () => {
        getOptions(fixture)[1].click();
        fixture.detectChanges();
        expect(host.open()).toBe(true);

        host.items.set(mobileItems(4).filter((item) => item.id !== 'item-2'));
        fixture.detectChanges();
        fixture.detectChanges();

        expect(host.open()).toBe(false);
        expect(host.activeItem()).toBeNull();
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel')).toBeNull();
    });

    it('keeps an active item that is set before its item renders', () => {
        host.items.set([]);
        host.activeItem.set('item-2');
        host.open.set(true);
        fixture.detectChanges();

        host.items.set(mobileItems(4));
        fixture.detectChanges();
        fixture.detectChanges();

        expect(host.activeItem()).toBe('item-2');
        expect(host.open()).toBe(true);
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel-title')?.textContent?.trim()).toBe(
            'Two'
        );
    });

    it('keeps the open item and restores mode when mobile toggles', () => {
        host.mode.set('expanded');
        fixture.detectChanges();

        host.mobile.set(true);
        fixture.detectChanges();
        // Activating an item on desktop collapses an expanded bar; in mobile `mode` must not be written.
        getOptions(fixture)[1].click();
        fixture.detectChanges();
        expect(host.activeItem()).toBe('item-2');
        expect(host.open()).toBe(true);
        expect(host.mode()).toBe('expanded');

        host.mobile.set(false);
        fixture.detectChanges();
        expect(host.activeItem()).toBe('item-2');
        expect(host.open()).toBe(true);
        expect(host.mode()).toBe('expanded');
    });
    it('renders a label under every action in mobile', () => {
        host.mobile.set(true);
        fixture.detectChanges();
        const labels: HTMLElement[] = Array.from(
            fixture.nativeElement.querySelectorAll('.fd-side-panel__list .fd-side-panel__action-label')
        );
        expect(labels.length).toBe(4);
        expect(labels.map((l) => l.textContent?.trim())).toEqual(['One', 'Two', 'Three', 'Four']);
        labels.forEach((l) => expect(l.getAttribute('aria-hidden')).toBe('true'));
    });

    it('renders every item and no overflow toggle in mobile', () => {
        host.items.set(mobileItems(8));
        host.mobile.set(true);
        fixture.detectChanges();
        const panel = fixture.debugElement.query(By.directive(SidePanelComponent)).componentInstance as any;
        // A bar far too short for 8 items would overflow on desktop.
        panel._availBarHeight.set(200);
        panel._navContainerH.set(60);
        panel._itemContainerH.set(48);
        panel._itemGapPx.set(4);
        fixture.detectChanges();

        const options = getOptions(fixture);
        expect(options.length).toBe(8);
        expect(
            options.filter((el) => el.classList.contains('fd-side-panel__action-container--overflow-hidden')).length
        ).toBe(0);
        expect(fixture.nativeElement.querySelector('.fd-side-panel__overflow-toggle')).toBeNull();
    });

    it('does not render the nav arrow in mobile', () => {
        expect(getNavArrow(fixture)).not.toBeNull();
        host.mobile.set(true);
        fixture.detectChanges();
        expect(getNavArrow(fixture)).toBeNull();
    });

    it('uses horizontal orientation in mobile', () => {
        const list = (): HTMLElement => fixture.nativeElement.querySelector('ul[role="menubar"]');
        expect(getToolbar(fixture).getAttribute('aria-orientation')).toBe('vertical');
        expect(list().getAttribute('aria-orientation')).toBe('vertical');

        host.mobile.set(true);
        fixture.detectChanges();
        expect(getToolbar(fixture).getAttribute('aria-orientation')).toBe('horizontal');
        expect(list().getAttribute('aria-orientation')).toBe('horizontal');
    });

    it('centres fewer than four items', () => {
        const list = (): HTMLElement => fixture.nativeElement.querySelector('ul[role="menubar"]');
        host.mobile.set(true);
        host.items.set(mobileItems(3));
        fixture.detectChanges();
        expect(list().classList).toContain('fd-side-panel__list--centered');

        host.items.set(mobileItems(4));
        fixture.detectChanges();
        expect(list().classList).not.toContain('fd-side-panel__list--centered');

        host.items.set(mobileItems(3));
        host.mobile.set(false);
        fixture.detectChanges();
        expect(list().classList).not.toContain('fd-side-panel__list--centered');
    });

    it('does not emit the content panel width custom property in mobile', () => {
        host.activeItem.set('item-1');
        host.open.set(true);
        fixture.detectChanges();
        expect(hostEl().style.getPropertyValue('--fd-side-panel-content-panel-width')).not.toBe('');

        host.mobile.set(true);
        fixture.detectChanges();
        expect(hostEl().style.getPropertyValue('--fd-side-panel-content-panel-width')).toBe('');
    });

    describe('full-screen content', () => {
        const panel = (): any => fixture.debugElement.query(By.directive(SidePanelComponent)).componentInstance;
        const contentPanel = (): HTMLElement | null =>
            fixture.nativeElement.querySelector('.fd-side-panel__content-panel');
        const header = (): HTMLElement => fixture.nativeElement.querySelector('.fd-side-panel__content-panel-header');

        beforeEach(() => {
            host.mobile.set(true);
            fixture.detectChanges();
        });

        it('opens content full screen with header in mobile', () => {
            getOptions(fixture)[0].click();
            fixture.detectChanges();

            expect(contentPanel()).not.toBeNull();
            expect(header().querySelector('.fd-side-panel__content-panel-title')?.textContent?.trim()).toBe('One');
            expect(header().querySelector('.fd-side-panel__content-panel-grabber')).toBeNull();
            expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel-icon')).toBeNull();
        });

        describe('inert main content', () => {
            const mainContainer = (): HTMLElement =>
                fixture.nativeElement.querySelector('.fd-side-panel__main-container');

            it('makes the main container inert when mobile and open', () => {
                getOptions(fixture)[0].click();
                fixture.detectChanges();

                expect(mainContainer().hasAttribute('inert')).toBe(true);
            });

            it('does not make the main container inert when mobile and closed', () => {
                expect(mainContainer().hasAttribute('inert')).toBe(false);

                getOptions(fixture)[0].click();
                fixture.detectChanges();
                host.open.set(false);
                fixture.detectChanges();

                expect(mainContainer().hasAttribute('inert')).toBe(false);
            });

            it('does not make the main container inert on desktop when open', () => {
                host.mobile.set(false);
                host.open.set(true);
                host.activeItem.set('item-1');
                fixture.detectChanges();

                expect(mainContainer().hasAttribute('inert')).toBe(false);
            });

            it('removes inert when leaving mobile while open', () => {
                getOptions(fixture)[0].click();
                fixture.detectChanges();
                expect(mainContainer().hasAttribute('inert')).toBe(true);

                host.mobile.set(false);
                fixture.detectChanges();
                expect(mainContainer().hasAttribute('inert')).toBe(false);
            });
        });

        it('moves focus to the close button when an item opens and back to the item when it is closed', () => {
            const tabEl = getOptions(fixture)[0];
            tabEl.click();
            fixture.detectChanges();

            const close: HTMLButtonElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
            expect(document.activeElement).toBe(close);

            close.click();
            fixture.detectChanges();

            expect(host.open()).toBe(false);
            expect(document.activeElement).toBe(tabEl);
        });

        it('moves focus to the close button when Tab is pressed on a tab in mobile', () => {
            const tabEl = getOptions(fixture)[0];
            tabEl.click();
            fixture.detectChanges();
            tabEl.focus();

            const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
            tabEl.dispatchEvent(event);

            const close = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
            expect(document.activeElement).toBe(close);
            expect(event.defaultPrevented).toBe(true);
        });

        it('returns focus to the active tab when Shift+Tab is pressed on the close button in mobile', () => {
            const tabEl = getOptions(fixture)[0];
            tabEl.click();
            fixture.detectChanges();
            const close: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
            close.focus();

            const event = new KeyboardEvent('keydown', {
                key: 'Tab',
                shiftKey: true,
                bubbles: true,
                cancelable: true
            });
            close.dispatchEvent(event);

            expect(event.defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(tabEl);
        });

        it('keeps the decline close icon for multiple items in mobile', () => {
            getOptions(fixture)[0].click();
            fixture.detectChanges();

            const close: HTMLButtonElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
            const icon = close.querySelector('fd-icon');
            expect(icon?.classList).toContain('sap-icon--decline');
            expect(close.getAttribute('aria-label')).toBe(panel().closeLabel());
        });

        it('keeps the tab bar rendered while open in mobile', () => {
            getOptions(fixture)[0].click();
            fixture.detectChanges();

            expect(fixture.nativeElement.querySelector('ul[role="menubar"]')).not.toBeNull();
            const active = getOptions(fixture)[0];
            expect(active.classList).toContain('is-active');
            expect(active.getAttribute('aria-expanded')).toBe('true');
        });

        it('escape closes and refocuses tab in mobile', () => {
            const second = getOptions(fixture)[1];
            second.click();
            fixture.detectChanges();
            expect(host.open()).toBe(true);

            hostEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            fixture.detectChanges();

            expect(host.open()).toBe(false);
            expect(document.activeElement).toBe(getOptions(fixture)[1]);
        });

        it('ignores disabled item in mobile', () => {
            host.items.set(mobileItems(4).map((item, i) => (i === 1 ? { ...item, disabled: true } : item)));
            fixture.detectChanges();

            getOptions(fixture)[1].click();
            fixture.detectChanges();

            expect(host.open()).toBe(false);
            expect(contentPanel()).toBeNull();
        });

        it('keeps the header icon on desktop', () => {
            host.mobile.set(false);
            fixture.detectChanges();
            getOptions(fixture)[0].click();
            fixture.detectChanges();

            expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel-icon')).not.toBeNull();
        });
    });

    describe('single-action', () => {
        const closeButton = (): HTMLButtonElement =>
            fixture.nativeElement.querySelector('.fd-side-panel__content-panel-close');
        const panelInstance = (): any => fixture.debugElement.query(By.directive(SidePanelComponent)).componentInstance;

        beforeEach(() => {
            host.items.set(mobileItems(1));
            host.mobile.set(true);
            fixture.detectChanges();
        });

        it('shows up-arrow and label in single-action mobile bar', () => {
            const navArrow = getNavArrow(fixture);
            expect(navArrow).not.toBeNull();
            expect(navArrow.querySelector('fd-icon')?.classList).toContain('sap-icon--navigation-up-arrow');
            const label = fixture.nativeElement.querySelector(
                '.fd-side-panel__nav-container .fd-side-panel__action-label'
            );
            expect(label?.textContent?.trim()).toBe('One');
            expect(fixture.nativeElement.querySelector('.fd-side-panel__toolbar')).toBeNull();
        });

        it('puts the label inside the nav arrow button so the row is the tap target', () => {
            const label = getNavArrow(fixture).querySelector('.fd-side-panel__action-label');
            expect(label).not.toBeNull();
            expect(label?.textContent?.trim()).toBe('One');
            expect(label?.getAttribute('aria-hidden')).toBeNull();
            expect(getNavArrow(fixture).querySelector('fd-icon')?.getAttribute('aria-hidden')).toBe('true');
        });

        it('names the button by its visible label', () => {
            const navArrow = getNavArrow(fixture);
            expect(navArrow.getAttribute('aria-label')).toBeNull();
            expect(navArrow.textContent).toContain('One');
            expect(navArrow.getAttribute('title')).toBe('One');
        });

        it('toggles aria-expanded and opens when the label is clicked', () => {
            expect(getNavArrow(fixture).getAttribute('aria-expanded')).toBe('false');

            (getNavArrow(fixture).querySelector('.fd-side-panel__action-label') as HTMLElement).click();
            fixture.detectChanges();

            expect(host.open()).toBe(true);
            closeButton().click();
            fixture.detectChanges();
            expect(host.open()).toBe(false);
            expect(getNavArrow(fixture).getAttribute('aria-expanded')).toBe('false');
        });

        it('opens full screen and closes with down-arrow in single-action mobile', () => {
            getNavArrow(fixture).click();
            fixture.detectChanges();

            expect(host.open()).toBe(true);
            expect(closeButton().querySelector('fd-icon')?.classList).toContain('sap-icon--navigation-down-arrow');

            closeButton().click();
            fixture.detectChanges();

            expect(host.open()).toBe(false);
            expect(document.activeElement).toBe(getNavArrow(fixture));
        });

        it('places the down-arrow close button before the title in single-action mobile', () => {
            getNavArrow(fixture).click();
            fixture.detectChanges();

            const header: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-header');
            const children = Array.from(header.children).map((el) => el.className);
            const closeIndex = children.findIndex((c) => c.includes('fd-side-panel__content-panel-close'));
            const titleIndex = children.findIndex((c) => c.includes('fd-side-panel__content-panel-title'));
            expect(header.querySelectorAll('.fd-side-panel__content-panel-close').length).toBe(1);
            expect(closeIndex).toBeGreaterThan(-1);
            expect(closeIndex).toBeLessThan(titleIndex);
        });

        describe('open header as one button', () => {
            const header = (): HTMLElement =>
                fixture.nativeElement.querySelector('.fd-side-panel__content-panel-header');
            const openPanel = (): void => {
                getNavArrow(fixture).click();
                fixture.detectChanges();
            };

            it('makes the whole header one focusable button without an inner button', () => {
                openPanel();

                expect(header().getAttribute('role')).toBe('button');
                expect(header().getAttribute('tabindex')).toBe('0');
                expect(header().getAttribute('aria-expanded')).toBe('true');
                expect(header().querySelector('button')).toBeNull();
                expect(closeButton().getAttribute('aria-hidden') ?? 'true').toBe('true');
                expect(closeButton().hasAttribute('tabindex')).toBe(false);
            });

            it('moves focus to the header when the item opens', () => {
                openPanel();

                expect(document.activeElement).toBe(header());
            });

            it.each(['Enter', ' '])('closes on %j and returns focus to the item', (key) => {
                openPanel();

                const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
                header().dispatchEvent(event);
                fixture.detectChanges();

                expect(event.defaultPrevented).toBe(true);
                expect(host.open()).toBe(false);
                expect(document.activeElement).toBe(getNavArrow(fixture));
            });

            it('closes when the header is clicked anywhere and returns focus to the item', () => {
                openPanel();

                header().querySelector<HTMLElement>('.fd-side-panel__content-panel-title')?.click();
                fixture.detectChanges();

                expect(host.open()).toBe(false);
                expect(document.activeElement).toBe(getNavArrow(fixture));
            });

            it('is a plain header on desktop', () => {
                host.mobile.set(false);
                fixture.detectChanges();
                openPanel();

                expect(header().hasAttribute('role')).toBe(false);
                expect(header().hasAttribute('tabindex')).toBe(false);
            });
        });

        it('keeps the single-action close button after the title on desktop', () => {
            host.mobile.set(false);
            fixture.detectChanges();
            getNavArrow(fixture).click();
            fixture.detectChanges();

            const header: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__content-panel-header');
            const children = Array.from(header.children).map((el) => el.className);
            const closeIndex = children.findIndex((c) => c.includes('fd-side-panel__content-panel-close'));
            const titleIndex = children.findIndex((c) => c.includes('fd-side-panel__content-panel-title'));
            expect(header.querySelectorAll('.fd-side-panel__content-panel-close').length).toBe(1);
            expect(closeIndex).toBeGreaterThan(titleIndex);
        });

        it('closes the single-action mobile panel on Escape and refocuses the nav arrow', () => {
            getNavArrow(fixture).click();
            fixture.detectChanges();
            expect(host.open()).toBe(true);

            hostEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            fixture.detectChanges();

            expect(host.open()).toBe(false);
            expect(document.activeElement).toBe(getNavArrow(fixture));
        });

        it('keeps the desktop side arrows for a single item when not mobile', () => {
            host.mobile.set(false);
            fixture.detectChanges();

            expect(getNavArrow(fixture).querySelector('fd-icon')?.classList).toContain('sap-icon--slim-arrow-left');
            expect(getNavArrow(fixture).getAttribute('aria-label')).toBe(panelInstance().navArrowExpandLabel());
            expect(
                fixture.nativeElement.querySelector('.fd-side-panel__nav-container .fd-side-panel__action-label')
            ).toBeNull();
        });

        it('keeps the label outside the nav arrow button on desktop in expanded mode', () => {
            host.mobile.set(false);
            host.mode.set('expanded');
            fixture.detectChanges();

            const label = fixture.nativeElement.querySelector(
                '.fd-side-panel__nav-container .fd-side-panel__action-label'
            );
            expect(label?.textContent?.trim()).toBe('One');
            expect(getNavArrow(fixture).contains(label)).toBe(false);
            expect(getNavArrow(fixture).getAttribute('aria-label')).not.toBeNull();
        });
    });

    describe('horizontal keyboard navigation', () => {
        const press = (key: string): KeyboardEvent => {
            const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
            getToolbar(fixture).dispatchEvent(event);
            fixture.detectChanges();
            return event;
        };

        beforeEach(() => {
            host.mobile.set(true);
            fixture.detectChanges();
            getOptions(fixture)[0].focus();
        });

        it('moves focus with ArrowRight/ArrowLeft in mobile', () => {
            const [first, second] = getOptions(fixture);

            press('ArrowRight');
            expect(document.activeElement).toBe(second);
            expect(second.getAttribute('tabindex')).toBe('0');
            expect(first.getAttribute('tabindex')).toBe('-1');

            press('ArrowLeft');
            expect(document.activeElement).toBe(first);
            expect(first.getAttribute('tabindex')).toBe('0');
            expect(second.getAttribute('tabindex')).toBe('-1');
        });

        it('does not handle Ctrl/Cmd/Alt+Arrow in mobile, leaving them to the host shortcut', () => {
            const [first] = getOptions(fixture);

            for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
                for (const key of ['ArrowRight', 'ArrowLeft']) {
                    const event = new KeyboardEvent('keydown', {
                        key,
                        [modifier]: true,
                        bubbles: true,
                        cancelable: true
                    });
                    getToolbar(fixture).dispatchEvent(event);
                    fixture.detectChanges();
                    expect(event.defaultPrevented).toBe(false);
                    expect(document.activeElement).toBe(first);
                    expect(first.getAttribute('tabindex')).toBe('0');
                }
            }
        });

        it('ignores ArrowDown and ArrowUp in mobile', () => {
            const [first] = getOptions(fixture);

            expect(press('ArrowDown').defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(first);
            expect(press('ArrowUp').defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(first);
        });
    });

    describe('hide labels on scroll', () => {
        const LABELS_HIDDEN = 'fd-side-panel--labels-hidden';
        const main = (): HTMLElement => fixture.nativeElement.querySelector('.fd-side-panel__main-container');
        // jsdom has no layout, but `scrollTop` is a writable own property, so it stands in for a tall page.
        const scrollTo = (top: number): void => {
            main().scrollTop = top;
            main().dispatchEvent(new Event('scroll'));
        };
        const scrollAndDecide = (top: number): void => {
            scrollTo(top);
            jest.advanceTimersByTime(100);
            fixture.detectChanges();
        };

        beforeEach(() => {
            jest.useFakeTimers();
            host.mobile.set(true);
            fixture.detectChanges();
        });

        afterEach(() => {
            jest.useRealTimers();
        });

        it('hides labels when main content scrolls down in mobile', () => {
            scrollAndDecide(0);
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);

            scrollAndDecide(200);
            expect(hostEl().classList).toContain(LABELS_HIDDEN);
        });

        it('shows labels when main content scrolls up in mobile', () => {
            scrollAndDecide(200);
            expect(hostEl().classList).toContain(LABELS_HIDDEN);

            scrollAndDecide(100);
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });

        it('shows labels at scroll top even after overscroll', () => {
            scrollAndDecide(200);
            expect(hostEl().classList).toContain(LABELS_HIDDEN);

            scrollAndDecide(-20);
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });

        describe('at the end of the content', () => {
            // jsdom has no layout: define the scroll geometry so `scrollTop` 900 is the very end.
            beforeEach(() => {
                Object.defineProperty(main(), 'scrollHeight', { configurable: true, value: 1000 });
                Object.defineProperty(main(), 'clientHeight', { configurable: true, value: 100 });
            });

            it('keeps the labels hidden when the scroll position is clamped at the end', () => {
                scrollAndDecide(900);
                expect(hostEl().classList).toContain(LABELS_HIDDEN);

                // The shorter bar enlarges the scroll container, so the browser clamps back to the new end.
                Object.defineProperty(main(), 'clientHeight', { configurable: true, value: 132 });
                scrollAndDecide(868);
                expect(hostEl().classList).toContain(LABELS_HIDDEN);
            });

            it('ignores the scroll position change caused by the panel opening and closing', () => {
                scrollAndDecide(500);
                expect(hostEl().classList).toContain(LABELS_HIDDEN);

                // Open then close: the labels are shown again, and while the layout settles the browser moves
                // the position down. That is layout, not the user scrolling down.
                host.open.set(true);
                fixture.detectChanges();
                host.open.set(false);
                fixture.detectChanges();
                expect(hostEl().classList).not.toContain(LABELS_HIDDEN);

                scrollAndDecide(900);
                expect(hostEl().classList).not.toContain(LABELS_HIDDEN);

                // Once settled, scrolling down is the user's again.
                jest.advanceTimersByTime(300);
                scrollAndDecide(950);
                expect(hostEl().classList).toContain(LABELS_HIDDEN);
            });

            it('shows the labels when the user scrolls up away from the end', () => {
                scrollAndDecide(900);
                expect(hostEl().classList).toContain(LABELS_HIDDEN);

                scrollAndDecide(700);
                expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
            });
        });

        it('decides at most once per 100 ms', () => {
            scrollAndDecide(200);
            expect(hostEl().classList).toContain(LABELS_HIDDEN);

            // First event (up → show) schedules the decision; the second (down) lands in the pending window.
            scrollTo(100);
            jest.advanceTimersByTime(50);
            scrollTo(300);
            jest.advanceTimersByTime(49);
            fixture.detectChanges();
            expect(hostEl().classList).toContain(LABELS_HIDDEN);

            jest.advanceTimersByTime(1);
            fixture.detectChanges();
            // Decided once, from the first event's position (100 < 200 → show).
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);

            // The ignored second event (300 > 100 → hide) must not have queued its own timer.
            jest.advanceTimersByTime(100);
            fixture.detectChanges();
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });

        it('clears the pending decision when leaving mobile before it fires', () => {
            // Scrolling down schedules a "hide" decision. Leave mobile before it fires, then come back:
            // a decision that was not cleared would fire now and hide the labels.
            scrollTo(200);
            host.mobile.set(false);
            fixture.detectChanges();
            host.mobile.set(true);
            fixture.detectChanges();

            jest.advanceTimersByTime(100);
            fixture.detectChanges();
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });

        it('does not hide labels for a single item or on desktop', () => {
            host.items.set(mobileItems(1));
            fixture.detectChanges();
            scrollAndDecide(200);
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);

            host.items.set(mobileItems(4));
            host.mobile.set(false);
            fixture.detectChanges();
            main().scrollTop = 0;
            scrollAndDecide(300);
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });

        it('shows labels again when content opens', () => {
            scrollAndDecide(200);
            expect(hostEl().classList).toContain(LABELS_HIDDEN);

            getOptions(fixture)[0].click();
            fixture.detectChanges();
            expect(host.open()).toBe(true);
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);

            // Closing it again keeps the labels shown: the hidden state was reset, not just masked.
            host.open.set(false);
            fixture.detectChanges();
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });

        it('removes the scroll listener when leaving mobile', () => {
            scrollAndDecide(200);
            expect(hostEl().classList).toContain(LABELS_HIDDEN);

            host.mobile.set(false);
            fixture.detectChanges();

            // A scroll on desktop must not reach the old listener: come back to mobile before its
            // decision would fire, so a leaked listener would hide the labels.
            scrollTo(400);
            host.mobile.set(true);
            fixture.detectChanges();
            jest.advanceTimersByTime(100);
            fixture.detectChanges();
            expect(hostEl().classList).not.toContain(LABELS_HIDDEN);
        });
    });
});

describe('SidePanelComponent — mobile RTL', () => {
    it('mirrors arrow keys in RTL mobile', () => {
        TestBed.configureTestingModule({
            imports: [MobileTestHostComponent],
            providers: [{ provide: RtlService, useValue: { rtl: signal(true) } }]
        });
        const fixture = TestBed.createComponent(MobileTestHostComponent);
        fixture.componentInstance.mobile.set(true);
        fixture.detectChanges();
        const [first, second] = getOptions(fixture);
        first.focus();

        getToolbar(fixture).dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })
        );
        fixture.detectChanges();
        expect(document.activeElement).toBe(second);
        expect(second.getAttribute('tabindex')).toBe('0');

        getToolbar(fixture).dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
        );
        fixture.detectChanges();
        expect(document.activeElement).toBe(first);
    });
});

@Component({
    template: `
        <div class="test-container">
            <fd-side-panel [mobile]="mobile()" [mobileBreakpoint]="breakpoint()">
                <fd-side-panel-main>Main</fd-side-panel-main>
                <fd-side-panel-item id="item-1" icon="filter" label="One">
                    <ng-template fdSidePanelContent>One content</ng-template>
                </fd-side-panel-item>
                <fd-side-panel-item id="item-2" icon="sort" label="Two">
                    <ng-template fdSidePanelContent>Two content</ng-template>
                </fd-side-panel-item>
            </fd-side-panel>
        </div>
    `,
    imports: [SidePanelComponent, SidePanelMainComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class BreakpointTestHostComponent {
    readonly mobile = signal(false);
    readonly breakpoint = signal<number | string>(600);
}

/**
 * jsdom has no layout and no ResizeObserver: stub the container's `clientWidth` and install a
 * ResizeObserver whose callbacks run when the test "resizes" the container.
 */
function mockContainerWidth(initialWidth: number): { resize: (width: number) => void; restore: () => void } {
    let width = initialWidth;
    const callbacks: ResizeObserverCallback[] = [];
    const original = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
            callbacks.push(callback);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
    };
    const widthSpy = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
        this: HTMLElement
    ) {
        return this.classList.contains('test-container') ? width : 0;
    });
    return {
        resize: (next: number) => {
            width = next;
            callbacks.forEach((callback) => callback([], {} as ResizeObserver));
        },
        restore: () => {
            widthSpy.mockRestore();
            (globalThis as { ResizeObserver?: unknown }).ResizeObserver = original;
        }
    };
}

describe('SidePanelComponent — automatic mobile breakpoint', () => {
    let fixture: ComponentFixture<BreakpointTestHostComponent>;
    let host: BreakpointTestHostComponent;
    let container: ReturnType<typeof mockContainerWidth>;

    const panelEl = (): HTMLElement => fixture.nativeElement.querySelector('fd-side-panel');
    const isMobile = (): boolean => panelEl().classList.contains('fd-side-panel--mobile');
    const resize = (width: number): void => {
        container.resize(width);
        fixture.detectChanges();
    };

    const create = (initialWidth: number): void => {
        container = mockContainerWidth(initialWidth);
        TestBed.configureTestingModule({ imports: [BreakpointTestHostComponent] });
        fixture = TestBed.createComponent(BreakpointTestHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
        // The container is measured after the first render; the app renders that change in the same tick,
        // the test fixture needs a second pass.
        fixture.detectChanges();
    };

    afterEach(() => container.restore());

    it('uses the desktop layout at and above the default 600px breakpoint', () => {
        create(1024);
        expect(isMobile()).toBe(false);
        resize(600);
        expect(isMobile()).toBe(false);
    });

    it('switches to the mobile layout below 600px and back when the container widens', () => {
        create(1024);
        resize(599);
        expect(isMobile()).toBe(true);
        expect(fixture.nativeElement.querySelector('ul[role=menubar]')?.getAttribute('aria-orientation')).toBe(
            'horizontal'
        );

        resize(800);
        expect(isMobile()).toBe(false);
    });

    it('starts in the mobile layout when the container is already narrow', () => {
        create(400);
        expect(isMobile()).toBe(true);
    });

    it('keeps the desktop layout while the container has no width (hidden or not measured)', () => {
        create(0);
        expect(isMobile()).toBe(false);
    });

    it('honours a custom breakpoint, also given as a string', () => {
        create(1024);
        host.breakpoint.set('1000');
        resize(900);
        expect(isMobile()).toBe(true);
    });

    it('never switches automatically when the breakpoint is 0', () => {
        create(1024);
        host.breakpoint.set(0);
        resize(320);
        expect(isMobile()).toBe(false);
    });

    it('stays mobile at any width when mobile is forced', () => {
        create(1024);
        host.mobile.set(true);
        resize(1920);
        expect(isMobile()).toBe(true);
    });

    it('keeps the open item open when the container crosses the breakpoint', () => {
        create(1024);
        fixture.nativeElement.querySelectorAll('li[role=menuitem]')[1].click();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel')).not.toBeNull();

        resize(400);
        expect(isMobile()).toBe(true);
        expect(fixture.nativeElement.querySelector('.fd-side-panel__content-panel-title')?.textContent?.trim()).toBe(
            'Two'
        );
    });
});

describe('SidePanelComponent — server rendering', () => {
    const serverMode = globalThis as { ngServerMode?: boolean };
    let container: ReturnType<typeof mockContainerWidth>;

    afterEach(() => {
        delete serverMode.ngServerMode;
        container.restore();
    });

    it('renders the desktop layout without measuring the container', () => {
        // A container narrow enough to switch a browser to mobile; on the server it is never measured.
        container = mockContainerWidth(300);
        serverMode.ngServerMode = true;
        TestBed.configureTestingModule({ imports: [BreakpointTestHostComponent] });
        const fixture = TestBed.createComponent(BreakpointTestHostComponent);
        fixture.detectChanges();
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('fd-side-panel').classList).not.toContain('fd-side-panel--mobile');
    });
});

@Component({
    selector: 'fd-attention-test-host',
    template: `
        <fd-side-panel ariaLabel="Groups" [(activeItem)]="activeItem" [attentionDotClearDelay]="clearDelay()">
            <fd-side-panel-item id="filter" icon="filter" label="Filter" [attentionDot]="filterDot()">
                <ng-template fdSidePanelContent>Filter content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item
                id="sort"
                icon="sort"
                label="Sort"
                [attentionDot]="sortDot()"
                [badge]="sortBadge()"
                [badgeAnimation]="sortAnimation()"
                [disabled]="sortDisabled()"
            >
                <ng-template fdSidePanelContent>Sort content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item
                id="tasks"
                icon="task"
                label="Tasks"
                [badge]="tasksBadge()"
                [badgeAnimation]="tasksAnimation()"
            >
                <ng-template fdSidePanelContent>Tasks content</ng-template>
            </fd-side-panel-item>
            <fd-side-panel-item id="settings" icon="action-settings" label="Settings">
                <ng-template fdSidePanelContent>Settings content</ng-template>
            </fd-side-panel-item>
        </fd-side-panel>
    `,
    imports: [SidePanelComponent, SidePanelItemComponent, SidePanelContentDirective]
})
class AttentionTestHostComponent {
    readonly filterDot = signal(true);
    readonly sortBadge = signal<number | null>(5);
    /** Not set by default: the dot follows the badge. */
    readonly sortDot = signal<boolean | null>(null);
    readonly sortAnimation = signal<SidePanelBadgeAnimation>('full');
    readonly tasksBadge = signal<number | null>(120);
    readonly tasksAnimation = signal<SidePanelBadgeAnimation>('full');
    readonly sortDisabled = signal(false);
    /** Unbound by default (`undefined`) so the panel falls back to its 3000 ms default. */
    readonly clearDelay = signal<number | string | undefined>(undefined);
    activeItem: string | null = null;
}

describe('SidePanelComponent — action bar roles and labels', () => {
    it('should name the menubar "Side panel actions" by default, and leave the wrapper unnamed', () => {
        TestBed.configureTestingModule({ imports: [TwoActionTestHostComponent] });
        const fixture = TestBed.createComponent(TwoActionTestHostComponent);
        fixture.detectChanges();

        const menubar: HTMLElement = fixture.nativeElement.querySelector('.fd-side-panel__list');
        expect(menubar.getAttribute('role')).toBe('menubar');
        expect(menubar.getAttribute('aria-label')).toBe('Side panel actions');
        expect(getToolbar(fixture).getAttribute('aria-label')).toBeNull();
    });

    it('should group fewer than three items without the toolbar role', () => {
        TestBed.configureTestingModule({ imports: [TwoActionTestHostComponent] });
        const fixture = TestBed.createComponent(TwoActionTestHostComponent);
        fixture.detectChanges();

        const wrapper = getToolbar(fixture);
        expect(wrapper.getAttribute('role')).toBe('group');
        expect(wrapper.getAttribute('aria-orientation')).toBeNull();
    });
});

describe('SidePanelComponent — attention dot & badge', () => {
    let fixture: ComponentFixture<AttentionTestHostComponent>;
    let host: AttentionTestHostComponent;

    function getSidePanel(): SidePanelComponent {
        return fixture.debugElement.query(By.directive(SidePanelComponent)).componentInstance as SidePanelComponent;
    }

    function getAction(index: number): HTMLElement {
        return getOptions(fixture)[index].querySelector('.fd-side-panel__action') as HTMLElement;
    }

    /** True when the item's bar dot is rendered and not cleared (a cleared dot scales to 0 and keeps its place). */
    function hasBarDot(index: number): boolean {
        const dot = getAction(index).querySelector('.fd-side-panel__action-badge-dot');
        return !!dot && !dot.classList.contains('is-hidden');
    }

    function getOverflowToggle(): HTMLButtonElement | null {
        return fixture.nativeElement.querySelector('.fd-side-panel__overflow-toggle');
    }

    /** Forces items after the first one into the overflow menu (see the overflow suite for the maths). */
    function forceOverflow(): void {
        const comp = getSidePanel() as any;
        comp['_availBarHeight'].set(200);
        comp['_navContainerH'].set(60);
        comp['_itemContainerH'].set(48);
        comp['_itemGapPx'].set(4);
        fixture.detectChanges();
    }

    /** Call inside `fakeAsync` — the menu attaches its overlay asynchronously. */
    function openOverflowMenu(): HTMLElement[] {
        // The menu wires its popover body in afterNextRender — let it render once before opening.
        fixture.detectChanges();
        tick();
        fixture.debugElement.query(By.directive(MenuComponent)).componentInstance.open();
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
        return Array.from(document.querySelectorAll<HTMLElement>('[fd-menu-interactive]'));
    }

    beforeEach(() => {
        TestBed.configureTestingModule({ imports: [AttentionTestHostComponent] });
        fixture = TestBed.createComponent(AttentionTestHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    describe('action bar', () => {
        it('should show a plain attention dot when attentionDot is set', () => {
            expect(hasBarDot(0)).toBe(true);
            expect(getAction(0).querySelector('.fd-side-panel__action-badge-count')).toBeNull();
        });

        it('should show a dot with the count when a badge is set', () => {
            const badge = getAction(1).querySelector('.fd-side-panel__action-badge');
            expect(badge).not.toBeNull();
            expect(badge?.querySelector('.fd-side-panel__action-badge-dot')).not.toBeNull();
            expect(badge?.querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('5');
            expect(hasBarDot(1)).toBe(true);
        });

        it('should show the count without a dot when attentionDot is false', () => {
            host.sortDot.set(false);
            fixture.detectChanges();

            expect(hasBarDot(1)).toBe(false);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('5');
            expect(getOptions(fixture)[1].getAttribute('aria-label')).toBe('Sort, 5 items');
        });

        it('should show the dot without a badge when attentionDot is true', () => {
            host.sortDot.set(true);
            host.sortBadge.set(null);
            fixture.detectChanges();

            expect(hasBarDot(1)).toBe(true);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')).toBeNull();
        });

        it('should hide the indicator from assistive technology', () => {
            expect(getAction(0).querySelector('.fd-side-panel__action-badge')?.getAttribute('aria-hidden')).toBe(
                'true'
            );
            expect(getAction(1).querySelector('.fd-side-panel__action-badge')?.getAttribute('aria-hidden')).toBe(
                'true'
            );
        });

        it('should render no indicator for an item without attentionDot or badge', () => {
            expect(getAction(3).querySelector('.fd-side-panel__action-badge')).toBeNull();
        });

        it('should remove the indicator when attentionDot is turned off', () => {
            host.filterDot.set(false);
            fixture.detectChanges();
            expect(getAction(0).querySelector('.fd-side-panel__action-badge')).toBeNull();
        });

        it('should remove the badge when it is set to null', () => {
            host.sortBadge.set(null);
            fixture.detectChanges();
            expect(getAction(1).querySelector('.fd-side-panel__action-badge')).toBeNull();
        });
    });

    describe('accessible names', () => {
        it('should include the attention state or the count in the action button name', () => {
            const options = getOptions(fixture);
            expect(options[0].getAttribute('aria-label')).toBe('Filter, New items added');
            expect(options[1].getAttribute('aria-label')).toBe('Sort, 5 items, New items added');
            expect(options[2].getAttribute('aria-label')).toBe('Tasks, 9+ items, New items added');
            expect(options[3].getAttribute('aria-label')).toBe('Settings');
        });

        it('should announce a count of 1 in the singular', () => {
            host.sortBadge.set(1);
            fixture.detectChanges();
            expect(getOptions(fixture)[1].getAttribute('aria-label')).toBe('Sort, 1 item, New items added');
        });

        it.each([
            [99, 'Tasks, 99 items, New items added'],
            [100, 'Tasks, 9+ items, New items added'],
            [1000, 'Tasks, 9+ items, New items added']
        ])('should announce a bar count of %s as the bar shows it', (value, expected) => {
            host.tasksBadge.set(value);
            fixture.detectChanges();
            expect(getOptions(fixture)[2].getAttribute('aria-label')).toBe(expected);
        });

        it('should show the count as the bar shows it and the attention state in the tooltip', () => {
            const options = getOptions(fixture);
            expect(options[0].getAttribute('title')).toBe('Filter, New items added');
            expect(options[1].getAttribute('title')).toBe('Sort, 5 items, New items added');
            // The bar shows "9+", so the tooltip and the name say the same.
            expect(options[2].getAttribute('title')).toBe('Tasks, 9+ items, New items added');
            expect(options[3].getAttribute('title')).toBe('Settings');
        });

        it('should keep the count in the tooltip after the dot is cleared and flag it again on a new badge', () => {
            jest.useFakeTimers();
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();
            expect(getOptions(fixture)[1].getAttribute('title')).toBe('Sort, 5 items');

            host.sortBadge.set(8);
            fixture.detectChanges();
            expect(getOptions(fixture)[1].getAttribute('title')).toBe('Sort, 8 items, New items added');
        });

        it('should restore the plain name once the indicator is cleared', () => {
            jest.useFakeTimers();
            getOptions(fixture)[0].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(getOptions(fixture)[0].getAttribute('aria-label')).toBe('Filter');
        });

        it('should announce attention on the overflow toggle', () => {
            forceOverflow();
            expect(getOverflowToggle()?.getAttribute('aria-label')).toBe(
                'More Actions, Contains actions with new items'
            );
        });

        it('should show the same text as a tooltip on the overflow toggle', () => {
            forceOverflow();
            expect(getOverflowToggle()?.getAttribute('title')).toBe('More Actions, Contains actions with new items');
            expect(getOverflowToggle()?.getAttribute('title')).toBe(getOverflowToggle()?.getAttribute('aria-label'));
        });

        it('should show the plain tooltip on the overflow toggle when no overflowed item has a dot', () => {
            host.sortBadge.set(null);
            host.tasksBadge.set(null);
            fixture.detectChanges();
            forceOverflow();

            expect(getOverflowToggle()?.getAttribute('title')).toBe('More Actions');
            expect(getOverflowToggle()?.getAttribute('title')).toBe(getOverflowToggle()?.getAttribute('aria-label'));
        });

        it('should animate the overflow toggle dot when an overflowed item uses the "full" animation', () => {
            host.sortAnimation.set('none');
            host.tasksAnimation.set('full');
            fixture.detectChanges();
            forceOverflow();

            const badge = getOverflowToggle()?.querySelector('.fd-side-panel__action-badge');
            expect(badge?.classList).toContain('fd-side-panel__badge--animation-full');
        });

        it.each(['update', 'none'] as const)(
            'should not animate the overflow toggle dot when every overflowed item uses "%s"',
            (mode) => {
                host.sortAnimation.set(mode);
                host.tasksAnimation.set(mode);
                fixture.detectChanges();
                forceOverflow();

                const badge = getOverflowToggle()?.querySelector('.fd-side-panel__action-badge');
                expect(badge).not.toBeNull();
                expect(badge?.classList).toContain('fd-side-panel__badge--animation-none');
                expect(badge?.classList).not.toContain('fd-side-panel__badge--animation-full');
            }
        );
    });

    describe('badge layout and animation', () => {
        it('should keep the cleared dot in place so the count does not move', () => {
            jest.useFakeTimers();
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            const badge = getAction(1).querySelector('.fd-side-panel__action-badge');
            const dot = badge?.querySelector('.fd-side-panel__action-badge-dot');
            expect(dot?.classList).toContain('is-hidden');
            // The dot is still the first child, so the count keeps its position.
            expect(badge?.firstElementChild).toBe(dot);
            expect(badge?.querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('5');
        });

        it.each(['full', 'update', 'none'] as const)('should apply the "%s" animation mode to the badge', (mode) => {
            host.tasksAnimation.set(mode);
            fixture.detectChanges();
            const badge = getAction(2).querySelector('.fd-side-panel__action-badge');
            expect(badge?.classList).toContain(`fd-side-panel__badge--animation-${mode}`);
            expect(badge?.classList).toContain('fd-side-panel__action-badge');
        });

        it('should default to the "full" animation mode', () => {
            expect(getAction(1).querySelector('.fd-side-panel__action-badge')?.classList).toContain(
                'fd-side-panel__badge--animation-full'
            );
        });

        it('should restart the update animation each time the count changes', () => {
            const count = (): Element | null => getAction(1).querySelector('.fd-side-panel__action-badge-count');
            expect(count()?.classList).not.toContain('is-updated-odd');
            expect(count()?.classList).not.toContain('is-updated-even');

            host.sortBadge.set(6);
            fixture.detectChanges();
            expect(count()?.classList).toContain('is-updated-odd');

            host.sortBadge.set(7);
            fixture.detectChanges();
            expect(count()?.classList).toContain('is-updated-even');
            expect(count()?.classList).not.toContain('is-updated-odd');
        });

        it('should play the appear animation, not the update one, when a count re-appears', () => {
            host.sortBadge.set(6);
            fixture.detectChanges();
            host.sortBadge.set(null);
            fixture.detectChanges();
            host.sortBadge.set(8);
            fixture.detectChanges();

            const count = getAction(1).querySelector('.fd-side-panel__action-badge-count');
            expect(count?.classList).not.toContain('is-updated-odd');
            expect(count?.classList).not.toContain('is-updated-even');
        });
    });

    describe('badge formatting', () => {
        function getCount(): string | undefined {
            return getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim();
        }

        it.each([
            [1, '1'],
            [9, '9'],
            [10, '10'],
            [99, '99'],
            [100, '9+'],
            [120, '9+'],
            [1000, '9+']
        ])('should display badge %p as "%s"', (value, expected) => {
            host.sortBadge.set(value);
            fixture.detectChanges();
            expect(getCount()).toBe(expected);
        });

        it.each([[0], [-3], [NaN], [Infinity], [undefined]])('should show no indicator for badge %p', (value) => {
            host.sortBadge.set(value as number | null);
            fixture.detectChanges();
            expect(getAction(1).querySelector('.fd-side-panel__action-badge')).toBeNull();
            expect(hasBarDot(1)).toBe(false);
            expect(getAction(1).textContent).not.toContain('undefined');
        });
    });

    describe('clearing after activation', () => {
        beforeEach(() => {
            jest.useFakeTimers();
        });

        it('should clear the attention dot 3 seconds after the item is activated', () => {
            getOptions(fixture)[0].click();
            fixture.detectChanges();
            expect(host.activeItem).toBe('filter');
            expect(hasBarDot(0)).toBe(true);

            jest.advanceTimersByTime(2999);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(true);

            jest.advanceTimersByTime(1);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(false);
        });

        it('should clear only the dot of a badged item and keep the count', () => {
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(true);

            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(hasBarDot(1)).toBe(false);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('5');
        });

        it('should keep the count and drop "New items added" from the accessible name after the dot is cleared', () => {
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(getOptions(fixture)[1].getAttribute('aria-label')).toBe('Sort, 5 items');
        });

        it('should only clear the indicator of the activated item', () => {
            getOptions(fixture)[0].click();
            fixture.detectChanges();

            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(getAction(1).querySelector('.fd-side-panel__action-badge')).not.toBeNull();
            expect(getAction(2).querySelector('.fd-side-panel__action-badge')).not.toBeNull();
        });

        it('should not clear the indicator of a disabled item that is clicked', () => {
            host.sortDisabled.set(true);
            fixture.detectChanges();

            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(host.activeItem).toBeNull();
            expect(getAction(1).querySelector('.fd-side-panel__action-badge')).not.toBeNull();
        });

        it('should show the dot again when the badge value changes after clearing', () => {
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(false);

            host.sortBadge.set(6);
            fixture.detectChanges();

            expect(hasBarDot(1)).toBe(true);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('6');
        });

        it('should show the dot again and replay the update animation when the count changes within "9+"', () => {
            host.sortBadge.set(100);
            fixture.detectChanges();
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(false);
            const count = (): Element | null => getAction(1).querySelector('.fd-side-panel__action-badge-count');
            const before = count()?.classList.contains('is-updated-odd');

            host.sortBadge.set(120);
            fixture.detectChanges();

            expect(count()?.textContent?.trim()).toBe('9+');
            expect(hasBarDot(1)).toBe(true);
            expect(count()?.classList.contains('is-updated-odd')).not.toBe(before);
            expect(getOptions(fixture)[1].getAttribute('aria-label')).toBe('Sort, 9+ items, New items added');
        });

        it('should keep a new badge value visible when it arrives during the countdown', () => {
            getOptions(fixture)[1].click();
            fixture.detectChanges();
            jest.advanceTimersByTime(2000);

            host.sortBadge.set(6);
            fixture.detectChanges();
            jest.advanceTimersByTime(1000);
            fixture.detectChanges();

            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('6');
            jest.advanceTimersByTime(10000);
            fixture.detectChanges();
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('6');
        });

        it('should clear a re-flagged item after the delay following its next activation', () => {
            getOptions(fixture)[1].click(); // open
            getOptions(fixture)[1].click(); // close
            host.sortBadge.set(7);
            fixture.detectChanges();
            getOptions(fixture)[1].click(); // open again
            fixture.detectChanges();

            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(hasBarDot(1)).toBe(false);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('7');
        });

        it('should not start the countdown when an already open item is closed', () => {
            getOptions(fixture)[0].click(); // open
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(false);

            getOptions(fixture)[0].click(); // close
            fixture.detectChanges();
            host.filterDot.set(false);
            fixture.detectChanges();
            host.filterDot.set(true);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(true);

            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(host.activeItem).toBeNull();
            expect(hasBarDot(0)).toBe(true);
        });

        it('should clear the dot again when it re-appears on an item that is still open', () => {
            getOptions(fixture)[0].click(); // open
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(false);

            host.filterDot.set(false);
            fixture.detectChanges();
            host.filterDot.set(true);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(true);

            jest.advanceTimersByTime(2999);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(true);

            jest.advanceTimersByTime(1);
            fixture.detectChanges();
            expect(hasBarDot(0)).toBe(false);
        });

        it('should clear the dot of a new count that arrives while the item is open, and keep the count', () => {
            getOptions(fixture)[1].click(); // open
            fixture.detectChanges();
            jest.advanceTimersByTime(3000);
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(false);

            host.sortBadge.set(6);
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(true);

            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(host.activeItem).toBe('sort');
            expect(hasBarDot(1)).toBe(false);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')?.textContent?.trim()).toBe('6');
        });

        it('should restart the countdown of an open item when another count arrives mid-countdown', () => {
            getOptions(fixture)[1].click(); // open
            fixture.detectChanges();
            jest.advanceTimersByTime(2000);

            host.sortBadge.set(6);
            fixture.detectChanges();
            jest.advanceTimersByTime(2000); // 4 s after activation, 2 s after the new count
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(true);

            jest.advanceTimersByTime(1000);
            fixture.detectChanges();
            expect(hasBarDot(1)).toBe(false);
        });

        it('should not throw when the panel is destroyed before the delay elapses', () => {
            getOptions(fixture)[0].click();
            fixture.detectChanges();

            fixture.destroy();

            expect(() => jest.advanceTimersByTime(3000)).not.toThrow();
        });
    });

    describe('configurable clear delay', () => {
        function hasFilterDot(): boolean {
            return hasBarDot(0);
        }

        function activateFilter(): void {
            getOptions(fixture)[0].click();
            fixture.detectChanges();
        }

        function advance(ms: number): void {
            jest.advanceTimersByTime(ms);
            fixture.detectChanges();
        }

        beforeEach(() => {
            jest.useFakeTimers();
        });

        it('should clear the indicator after a custom attentionDotClearDelay', () => {
            host.clearDelay.set(5000);
            fixture.detectChanges();
            activateFilter();

            advance(4999);
            expect(hasFilterDot()).toBe(true);

            advance(1);
            expect(hasFilterDot()).toBe(false);
        });

        it('should clear the dot of a badged item after the custom delay and keep the count', () => {
            host.clearDelay.set(1000);
            fixture.detectChanges();
            getOptions(fixture)[1].click();
            fixture.detectChanges();

            advance(1000);
            expect(hasBarDot(1)).toBe(false);
            expect(getAction(1).querySelector('.fd-side-panel__action-badge-count')).not.toBeNull();
        });

        it('should accept the delay as a numeric string attribute', () => {
            host.clearDelay.set('500');
            fixture.detectChanges();
            activateFilter();

            advance(499);
            expect(hasFilterDot()).toBe(true);

            advance(1);
            expect(hasFilterDot()).toBe(false);
        });

        it('should clear on the next timer tick when the delay is 0', () => {
            host.clearDelay.set(0);
            fixture.detectChanges();
            activateFilter();
            expect(hasFilterDot()).toBe(true);

            advance(0);
            expect(hasFilterDot()).toBe(false);
        });

        it('should treat a negative delay as 0', () => {
            host.clearDelay.set(-100);
            fixture.detectChanges();
            activateFilter();

            advance(0);
            expect(hasFilterDot()).toBe(false);
        });

        it('should not clear immediately when the delay exceeds the browser timer limit', () => {
            host.clearDelay.set(Infinity);
            fixture.detectChanges();
            activateFilter();

            advance(60000);
            expect(hasFilterDot()).toBe(true);
        });

        it('should fall back to 3000 ms for a non-numeric value', () => {
            host.clearDelay.set('soon');
            fixture.detectChanges();
            activateFilter();

            advance(2999);
            expect(hasFilterDot()).toBe(true);

            advance(1);
            expect(hasFilterDot()).toBe(false);
        });

        it('should use the delay in effect when the item is activated', () => {
            host.clearDelay.set(1000);
            fixture.detectChanges();
            activateFilter();

            host.clearDelay.set(5000);
            fixture.detectChanges();

            advance(1000);
            expect(hasFilterDot()).toBe(false);
        });
    });

    describe('overflow menu', () => {
        it('should show an attention dot on the overflow toggle when an overflowed item has an indicator', () => {
            forceOverflow();
            expect(getOverflowToggle()?.querySelector('.fd-side-panel__action-badge-dot')).not.toBeNull();
        });

        it('should not show a dot on the overflow toggle when no overflowed item has an indicator', () => {
            host.sortBadge.set(null);
            host.tasksBadge.set(null);
            fixture.detectChanges();
            forceOverflow();

            expect(getOverflowToggle()).not.toBeNull();
            expect(getOverflowToggle()?.querySelector('.fd-side-panel__action-badge-dot')).toBeNull();
        });

        it('should show the count and dot next to overflowed items', fakeAsync(() => {
            forceOverflow();
            const links = openOverflowMenu();
            const byLabel = (label: string): HTMLElement =>
                links.find((link) => link.textContent?.includes(label)) as HTMLElement;

            const sort = byLabel('Sort');
            expect(sort.querySelector('.fd-side-panel__overflow-menu-count')?.textContent?.trim()).toBe('(5)');
            expect(sort.querySelector('.fd-side-panel__overflow-menu-dot')?.classList).not.toContain('is-hidden');

            // The overflow menu shows the value unchanged; only the action bar abbreviates to "9+".
            expect(byLabel('Tasks').querySelector('.fd-side-panel__overflow-menu-count')?.textContent?.trim()).toBe(
                '(120)'
            );

            expect(byLabel('Settings').querySelector('.fd-side-panel__overflow-menu-indicator')).toBeNull();
        }));

        it('should name overflow menu items by their attention state or count', fakeAsync(() => {
            host.sortBadge.set(null);
            host.sortDot.set(true);
            fixture.detectChanges();
            forceOverflow();
            const links = openOverflowMenu();
            const byLabel = (label: string): HTMLElement =>
                links.find((link) => link.textContent?.includes(label)) as HTMLElement;

            expect(byLabel('Sort').getAttribute('aria-label')).toBe('Sort, New items added');
            // The menu shows the full count, so it is announced in full.
            expect(byLabel('Tasks').getAttribute('aria-label')).toBe('Tasks, 120 items, New items added');
            expect(byLabel('Settings').getAttribute('aria-label')).toBeNull();
        }));

        it('should keep the count and drop the dot in the overflow menu once the item is cleared', fakeAsync(() => {
            forceOverflow();
            const comp = getSidePanel() as any;
            const sortItem = comp['overflowItems']().find((item: SidePanelItemComponent) => item.id() === 'sort');
            comp['activateOverflowItem'](sortItem);
            fixture.detectChanges();
            tick(3000);
            fixture.detectChanges();

            const links = openOverflowMenu();
            const sort = links.find((link) => link.textContent?.includes('Sort')) as HTMLElement;
            expect(sort.querySelector('.fd-side-panel__overflow-menu-count')?.textContent?.trim()).toBe('(5)');
            expect(sort.querySelector('.fd-side-panel__overflow-menu-dot')?.classList).toContain('is-hidden');
        }));

        it('should clear the overflow toggle dot 3 seconds after the last flagged overflow item is activated', () => {
            jest.useFakeTimers();
            host.tasksBadge.set(null);
            fixture.detectChanges();
            forceOverflow();

            const comp = getSidePanel() as any;
            const sortItem = comp['overflowItems']().find((item: SidePanelItemComponent) => item.id() === 'sort');
            comp['activateOverflowItem'](sortItem);
            fixture.detectChanges();
            expect(host.activeItem).toBe('sort');
            expect(getOverflowToggle()?.querySelector('.fd-side-panel__action-badge-dot')).not.toBeNull();

            jest.advanceTimersByTime(3000);
            fixture.detectChanges();

            expect(getOverflowToggle()?.querySelector('.fd-side-panel__action-badge-dot')).toBeNull();
        });
    });
});
