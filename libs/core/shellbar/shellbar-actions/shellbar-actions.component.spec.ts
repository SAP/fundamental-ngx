import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RtlService } from '@fundamental-ngx/cdk/utils';
import { ButtonComponent } from '@fundamental-ngx/core/button';
import { DialogService } from '@fundamental-ngx/core/dialog';
import {
    UserMenuComponent,
    UserMenuControlComponent,
    UserMenuControlElementDirective
} from '@fundamental-ngx/core/user-menu';
import { ShellbarGroupFlexOptions } from '../model/shellbar-sizes';
import { ShellbarActionComponent } from '../shellbar-action/shellbar-action.component';
import { ShellbarModule } from '../shellbar.module';
import { FD_SHELLBAR_COMPONENT } from '../tokens';
import { ShellbarUserMenuButtonDirective } from '../user-menu/shellbar-user-menu-button.directive';
import { ShellbarUserMenuComponent } from '../user-menu/shellbar-user-menu.component';
import { ShellbarActionsComponent } from './shellbar-actions.component';

export class ShellbarMock {
    groupFlex: ShellbarGroupFlexOptions = {
        actions: {
            shrink: true,
            flexBasisAuto: true
        }
    };
}

@Component({
    template: `
        <fd-shellbar-actions [assistiveTools]="assistiveTools()">
            @if (actionCount() > 0) {
                <fd-shellbar-action ariaLabel="Action one"></fd-shellbar-action>
            }
            @if (actionCount() > 1) {
                <fd-shellbar-action ariaLabel="Action two"></fd-shellbar-action>
            }
        </fd-shellbar-actions>
        <fd-shellbar-actions>
            @if (buttonCount() > 0) {
                <button fd-button id="plain-one">Plain one</button>
            }
            @if (buttonCount() > 1) {
                <button fd-button id="plain-two">Plain two</button>
            }
        </fd-shellbar-actions>
        <fd-shellbar-actions>
            <fd-shellbar-action ariaLabel="Stable mixed action"></fd-shellbar-action>
            @if (mixedPlainButton()) {
                <button fd-button id="mixed-plain">Mixed plain button</button>
            }
        </fd-shellbar-actions>
        <fd-shellbar-actions>
            @if (wrappedEntries()) {
                <div><fd-shellbar-action ariaLabel="Wrapped action"></fd-shellbar-action></div>
                <div><button fd-button id="wrapped-button">Wrapped button</button></div>
            }
        </fd-shellbar-actions>
        <fd-shellbar-actions>
            @if (legacyStableAction()) {
                <fd-shellbar-action ariaLabel="Legacy companion action"></fd-shellbar-action>
            }
            <fd-shellbar-user-menu>
                <button fd-button fdShellbarUserMenuButton id="legacy-custom-trigger">Legacy user trigger</button>
            </fd-shellbar-user-menu>
        </fd-shellbar-actions>
        <fd-shellbar-actions>
            @if (emptyMenuStableAction()) {
                <fd-shellbar-action ariaLabel="Empty menu companion action"></fd-shellbar-action>
            }
            <fd-shellbar-user-menu></fd-shellbar-user-menu>
        </fd-shellbar-actions>
        <fd-shellbar-actions>
            @if (compositeStableAction()) {
                <fd-shellbar-action ariaLabel="Composite companion action"></fd-shellbar-action>
            }
            <fd-user-menu>
                <fd-user-menu-control>
                    <button fd-button fd-user-menu-control-element>Composite user menu</button>
                </fd-user-menu-control>
            </fd-user-menu>
        </fd-shellbar-actions>
    `,
    imports: [
        ShellbarActionsComponent,
        ShellbarActionComponent,
        ShellbarUserMenuComponent,
        ShellbarUserMenuButtonDirective,
        UserMenuComponent,
        UserMenuControlComponent,
        UserMenuControlElementDirective,
        ButtonComponent
    ]
})
class DynamicActionsTestComponent {
    readonly actionCount = signal(0);
    readonly buttonCount = signal(0);
    readonly assistiveTools = signal(false);
    readonly mixedPlainButton = signal(false);
    readonly wrappedEntries = signal(false);
    readonly legacyStableAction = signal(false);
    readonly emptyMenuStableAction = signal(false);
    readonly compositeStableAction = signal(false);
}

describe('ShellbarActionsComponent', () => {
    let component: ShellbarActionsComponent;
    let fixture: ComponentFixture<ShellbarActionsComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [ShellbarModule],
            providers: [
                {
                    provide: FD_SHELLBAR_COMPONENT,
                    useClass: ShellbarMock
                }
            ]
        }).compileComponents();
    }));

    beforeEach(() => {
        fixture = TestBed.createComponent(ShellbarActionsComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should apply modifier classes', async () => {
        await fixture.whenRenderingDone();

        expect(fixture.debugElement.nativeElement.classList).toContain('fd-shellbar__group');
        expect(fixture.debugElement.nativeElement.classList).toContain('fd-shellbar__group--actions');
    });
});

describe('ShellbarActionsComponent logical action semantics', () => {
    let dynamicFixture: ComponentFixture<DynamicActionsTestComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [DynamicActionsTestComponent],
            providers: [{ provide: FD_SHELLBAR_COMPONENT, useClass: ShellbarMock }, RtlService, DialogService]
        }).compileComponents();
        dynamicFixture = TestBed.createComponent(DynamicActionsTestComponent);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();
    });

    it('updates action-component group semantics through one mounted 0 to 1 to 2 to 1 to 0 lifecycle', async () => {
        for (const [count, role] of [
            [0, null],
            [1, null],
            [2, 'toolbar'],
            [1, null],
            [0, null]
        ] as const) {
            dynamicFixture.componentInstance.actionCount.set(count);
            dynamicFixture.detectChanges();
            await dynamicFixture.whenStable();

            const actions = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[0] as HTMLElement;
            expect(actions.querySelectorAll('fd-shellbar-action')).toHaveLength(count);
            expect(actions.getAttribute('role')).toBe(role);
            expect(actions.getAttribute('aria-label')).toBe(role ? 'Shellbar actions' : null);
        }
    });

    it('updates plain fd-button group semantics through one mounted 0 to 1 to 2 to 1 to 0 lifecycle', async () => {
        for (const [count, role] of [
            [0, null],
            [1, null],
            [2, 'toolbar'],
            [1, null],
            [0, null]
        ] as const) {
            dynamicFixture.componentInstance.buttonCount.set(count);
            dynamicFixture.detectChanges();
            await dynamicFixture.whenStable();

            const actions = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[1] as HTMLElement;
            expect(actions.querySelectorAll('button')).toHaveLength(count);
            expect(actions.getAttribute('role')).toBe(role);
            expect(actions.getAttribute('aria-label')).toBe(role ? 'Shellbar actions' : null);
            if (count === 1) {
                expect(actions.querySelector('button')?.getAttribute('role')).not.toBe('toolbar');
            }
        }
    });

    it('reacts to a generated assistive entry while projected membership remains stable', async () => {
        dynamicFixture.componentInstance.actionCount.set(1);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();

        const actions = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[0] as HTMLElement;
        expect(actions.getAttribute('role')).toBeNull();

        dynamicFixture.componentInstance.assistiveTools.set(true);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();
        expect(actions.getAttribute('role')).toBe('toolbar');
        expect(actions.getAttribute('aria-label')).toBe('Shellbar actions');

        dynamicFixture.componentInstance.assistiveTools.set(false);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();
        expect(actions.getAttribute('role')).toBeNull();
        expect(actions.getAttribute('aria-label')).toBeNull();
    });

    it('counts mixed action and plain button projections once each', async () => {
        const actions = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[2] as HTMLElement;

        expect(actions.getAttribute('role')).toBeNull();
        dynamicFixture.componentInstance.mixedPlainButton.set(true);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();

        expect(actions.getAttribute('role')).toBe('toolbar');
        expect(actions.getAttribute('aria-label')).toBe('Shellbar actions');
        expect(actions.querySelector('fd-shellbar-action')).not.toBeNull();
        expect(actions.querySelector('#mixed-plain')).not.toBeNull();
    });

    it('counts wrapped actions and fd-buttons as ordinary projected entries', async () => {
        const actions = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[3] as HTMLElement;

        expect(actions.getAttribute('role')).toBeNull();
        dynamicFixture.componentInstance.wrappedEntries.set(true);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();

        expect(actions.querySelector('fd-shellbar-action')).not.toBeNull();
        expect(actions.querySelector('#wrapped-button')).not.toBeNull();
        expect(actions.getAttribute('role')).toBe('toolbar');
        expect(actions.getAttribute('aria-label')).toBe('Shellbar actions');
    });

    it('counts a legacy custom user-menu trigger without user data once and ignores an empty menu', async () => {
        const legacy = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[4] as HTMLElement;
        const empty = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[5] as HTMLElement;

        expect(legacy.querySelector('#legacy-custom-trigger')).not.toBeNull();
        expect(legacy.getAttribute('role')).toBeNull();
        expect(empty.getAttribute('role')).toBeNull();

        dynamicFixture.componentInstance.legacyStableAction.set(true);
        dynamicFixture.componentInstance.emptyMenuStableAction.set(true);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();

        expect(legacy.getAttribute('role')).toBe('toolbar');
        expect(empty.getAttribute('role')).toBeNull();
    });

    it('counts a composite user-menu control once, excluding its descendant fd-button', async () => {
        const actions = dynamicFixture.nativeElement.querySelectorAll('fd-shellbar-actions')[6] as HTMLElement;

        expect(actions.querySelector('fd-user-menu button')).not.toBeNull();
        expect(actions.getAttribute('role')).toBeNull();

        dynamicFixture.componentInstance.compositeStableAction.set(true);
        dynamicFixture.detectChanges();
        await dynamicFixture.whenStable();

        expect(actions.getAttribute('role')).toBe('toolbar');
        expect(actions.getAttribute('aria-label')).toBe('Shellbar actions');
    });
});

@Component({
    template: `
        <fd-shellbar-actions id="consumer-label-actions" aria-label="Product tools">
            <fd-shellbar-action ariaLabel="Consumer one"></fd-shellbar-action>
            @if (second()) {
                <fd-shellbar-action ariaLabel="Consumer two"></fd-shellbar-action>
            }
        </fd-shellbar-actions>
        <fd-shellbar-actions id="consumer-role-actions" role="group">
            <fd-shellbar-action ariaLabel="Role one"></fd-shellbar-action>
            <fd-shellbar-action ariaLabel="Role two"></fd-shellbar-action>
        </fd-shellbar-actions>
        <fd-shellbar-actions id="overflow-actions">
            <fd-shellbar-action ariaLabel="Overflow one"></fd-shellbar-action>
            <fd-shellbar-action ariaLabel="Overflow two"></fd-shellbar-action>
        </fd-shellbar-actions>
    `,
    imports: [ShellbarActionsComponent, ShellbarActionComponent]
})
class ConsumerSemanticsActionsTestComponent {
    readonly second = signal(false);
}

describe('ShellbarActionsComponent consumer semantics and overflow', () => {
    let consumerFixture: ComponentFixture<ConsumerSemanticsActionsTestComponent>;
    const host = (id: string): HTMLElement => consumerFixture.nativeElement.querySelector(`#${id}`);

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ConsumerSemanticsActionsTestComponent],
            providers: [{ provide: FD_SHELLBAR_COMPONENT, useClass: ShellbarMock }, RtlService, DialogService]
        }).compileComponents();
        consumerFixture = TestBed.createComponent(ConsumerSemanticsActionsTestComponent);
        consumerFixture.detectChanges();
        await consumerFixture.whenStable();
    });

    it('keeps a consumer aria-label with one and with several actions', async () => {
        const actions = host('consumer-label-actions');
        expect(actions.getAttribute('role')).toBeNull();
        expect(actions.getAttribute('aria-label')).toBe('Product tools');

        consumerFixture.componentInstance.second.set(true);
        consumerFixture.detectChanges();
        await consumerFixture.whenStable();
        expect(actions.getAttribute('role')).toBe('toolbar');
        expect(actions.getAttribute('aria-label')).toBe('Product tools');
    });

    it('keeps a consumer role instead of the generated toolbar role', () => {
        const actions = host('consumer-role-actions');
        expect(actions.getAttribute('role')).toBe('group');
        expect(actions.getAttribute('aria-label')).toBe('Shellbar actions');
    });

    it('keeps the toolbar for logical actions collapsed into the mobile overflow', async () => {
        const actions = host('overflow-actions');
        const component = consumerFixture.debugElement
            .queryAll(By.directive(ShellbarActionsComponent))
            .find((debugElement) => debugElement.nativeElement === actions)!
            .componentInstance as ShellbarActionsComponent;

        component._handleOverflow(true);
        consumerFixture.detectChanges();
        await consumerFixture.whenStable();
        expect(actions.querySelector('fd-shellbar-actions-mobile')).not.toBeNull();
        expect(actions.getAttribute('role')).toBe('toolbar');
        expect(actions.getAttribute('aria-label')).toBe('Shellbar actions');

        component._handleOverflow(false);
        consumerFixture.detectChanges();
        await consumerFixture.whenStable();
        expect(actions.querySelector('fd-shellbar-actions-mobile')).toBeNull();
        expect(actions.getAttribute('role')).toBe('toolbar');
    });
});
