import { Component, QueryList, ViewChild, ViewChildren, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvatarGroupItemRendererDirective } from '../../directives/avatar-group-item-renderer.directive';
import { AvatarGroupItemDirective } from '../../directives/avatar-group-item.directive';
import { DefaultAvatarGroupOverflowBodyComponent } from './default-avatar-group-overflow-body.component';

describe('DefaultAvatarGroupOverflowBodyComponent', () => {
    let component: DefaultAvatarGroupOverflowBodyComponent;
    let fixture: ComponentFixture<DefaultAvatarGroupOverflowBodyComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [DefaultAvatarGroupOverflowBodyComponent]
        }).compileComponents();

        fixture = TestBed.createComponent(DefaultAvatarGroupOverflowBodyComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    describe('Escape key handling', () => {
        it('should emit escapePressed when Escape key is dispatched on the host', () => {
            const spy = jest.fn();
            component.escapePressed.subscribe(spy);

            fixture.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

            expect(spy).toHaveBeenCalledTimes(1);
        });

        it('should emit escapePressed even when a child element calls stopPropagation', () => {
            const spy = jest.fn();
            component.escapePressed.subscribe(spy);

            // Simulate fdkFocusableList behaviour: it calls stopPropagation in the bubbling phase.
            // Our listener uses capture phase so it fires before stopPropagation takes effect.
            const child = document.createElement('div');
            fixture.nativeElement.appendChild(child);
            child.addEventListener('keydown', (e) => e.stopPropagation());

            child.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            expect(spy).toHaveBeenCalledTimes(1);
        });

        it('should not emit escapePressed for non-Escape keys', () => {
            const spy = jest.fn();
            component.escapePressed.subscribe(spy);

            fixture.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            fixture.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));

            expect(spy).not.toHaveBeenCalled();
        });
    });
});

@Component({
    template: `
        <span *fdAvatarGroupItem="details; title: 'Jane Doe'" class="test-avatar">JD</span>
        <span *fdAvatarGroupItem="details; title: 'John Smith'" class="test-avatar">JS</span>
        <ng-template #details let-item let-back="back">
            <div class="custom-header">
                <button class="custom-back" (click)="back?.()">Back</button>
                <span class="custom-title">{{ item.title }}</span>
            </div>
        </ng-template>
        <fd-default-avatar-group-overflow-body
            [avatars]="avatars()"
            overflowPopoverTitle="Team members"
            [showItemDetailsHeader]="showItemDetailsHeader()"
        />
    `,
    imports: [AvatarGroupItemDirective, DefaultAvatarGroupOverflowBodyComponent]
})
class OverflowBodyHostComponent {
    @ViewChildren(AvatarGroupItemDirective)
    items: QueryList<AvatarGroupItemDirective>;

    @ViewChild(DefaultAvatarGroupOverflowBodyComponent)
    body: DefaultAvatarGroupOverflowBodyComponent;

    readonly avatars = signal<AvatarGroupItemRendererDirective[]>([]);

    readonly showItemDetailsHeader = signal(true);
}

describe('DefaultAvatarGroupOverflowBodyComponent item details header', () => {
    let fixture: ComponentFixture<OverflowBodyHostComponent>;
    let host: OverflowBodyHostComponent;

    const element = (): HTMLElement => fixture.nativeElement;
    const header = (): HTMLElement | null => element().querySelector('[fd-popover-body-header]');
    const avatarElements = (): HTMLElement[] => Array.from(element().querySelectorAll('.test-avatar'));

    function openDetails(index = 0): void {
        avatarElements()[index].click();
        fixture.detectChanges();
    }

    function pressEscape(target: HTMLElement): KeyboardEvent {
        const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        fixture.detectChanges();
        return event;
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [OverflowBodyHostComponent]
        }).compileComponents();

        fixture = TestBed.createComponent(OverflowBodyHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();

        const items = host.items.toArray();
        host.avatars.set(
            items.map(
                (avatarGroupItem, index) =>
                    ({
                        avatarGroupItem,
                        posInSet: index + 1,
                        setSize: items.length
                    }) as AvatarGroupItemRendererDirective
            )
        );
        fixture.detectChanges();
    });

    describe('when showItemDetailsHeader is true (default)', () => {
        it('should show the overflow title in the list view', () => {
            expect(header()?.textContent).toContain('Team members');
        });

        it('should show the header with back button and item title in the details view', () => {
            openDetails();

            expect(header()?.textContent).toContain('Jane Doe');
            expect(header()?.querySelector('[fd-button-bar], fd-button-bar, button')).toBeTruthy();
        });

        it('should emit escapePressed on Escape in the details view', () => {
            const spy = jest.fn();
            host.body.escapePressed.subscribe(spy);
            openDetails();

            pressEscape(element().querySelector('.custom-title') as HTMLElement);

            expect(spy).toHaveBeenCalledTimes(1);
            expect(host.body._overflowPopoverStage).toBe('details');
        });
    });

    describe('when showItemDetailsHeader is false', () => {
        beforeEach(() => {
            host.showItemDetailsHeader.set(false);
            fixture.detectChanges();
        });

        it('should keep the overflow title in the list view', () => {
            expect(header()?.textContent).toContain('Team members');
        });

        it('should not render the header in the details view', () => {
            openDetails();

            expect(header()).toBeNull();
            expect(element().querySelector('.custom-title')?.textContent).toContain('Jane Doe');
        });

        it('should pass the selected item as the implicit template context', () => {
            openDetails(1);

            expect(element().querySelector('.custom-title')?.textContent).toContain('John Smith');
        });

        it('should return to the list view when back() from the template context is called', () => {
            openDetails();

            (element().querySelector('.custom-back') as HTMLElement).click();
            fixture.detectChanges();

            expect(host.body._overflowPopoverStage).toBe('main');
            expect(element().querySelector('.custom-header')).toBeNull();
            expect(avatarElements().length).toBe(2);
            expect(header()?.textContent).toContain('Team members');
        });

        it('should restore focus to the avatar that was opened when going back', () => {
            openDetails(1);

            (element().querySelector('.custom-back') as HTMLElement).click();
            fixture.detectChanges();

            expect(document.activeElement?.textContent).toContain('JS');
        });

        it('should return to the list view on Escape in the details view without emitting escapePressed', () => {
            const spy = jest.fn();
            host.body.escapePressed.subscribe(spy);
            openDetails();

            pressEscape(element().querySelector('.custom-title') as HTMLElement);

            expect(spy).not.toHaveBeenCalled();
            expect(host.body._overflowPopoverStage).toBe('main');
        });

        it('should stop Escape from propagating to the popover in the details view', () => {
            const outerSpy = jest.fn();
            element().addEventListener('keydown', outerSpy);
            openDetails();

            const event = pressEscape(element().querySelector('.custom-title') as HTMLElement);

            expect(outerSpy).not.toHaveBeenCalled();
            expect(event.defaultPrevented).toBe(true);
            element().removeEventListener('keydown', outerSpy);
        });

        it('should emit escapePressed on Escape in the list view', () => {
            const spy = jest.fn();
            host.body.escapePressed.subscribe(spy);

            pressEscape(avatarElements()[0]);

            expect(spy).toHaveBeenCalledTimes(1);
        });
    });
});
