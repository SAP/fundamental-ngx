import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Direction } from '@angular/cdk/bidi';
import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    ContentChild,
    ContentChildren,
    Input,
    QueryList,
    ViewChildren,
    ViewEncapsulation,
    booleanAttribute,
    computed,
    inject,
    input,
    signal,
    viewChild
} from '@angular/core';
import {
    FocusableListDirective,
    FocusableListItemFocusedEvent,
    ResizeObserverDirective,
    RtlService
} from '@fundamental-ngx/cdk/utils';
import { PopoverBodyDirective, PopoverComponent, PopoverControlComponent } from '@fundamental-ngx/core/popover';
import { Placement } from '@fundamental-ngx/core/shared';
import { resolveTranslationSignalFn } from '@fundamental-ngx/i18n';
import { AvatarGroupHostComponent } from './components/avatar-group-host.component';
import { AvatarGroupOverflowButtonComponent } from './components/avatar-group-overflow-button.component';
import { DefaultAvatarGroupOverflowBodyComponent } from './components/default-avatar-group-overflow-body/default-avatar-group-overflow-body.component';
import { AvatarGroupInternalOverflowButtonDirective } from './directives/avatar-group-internal-overflow-button.directive';
import { AvatarGroupItemRendererDirective } from './directives/avatar-group-item-renderer.directive';
import { AvatarGroupItemDirective } from './directives/avatar-group-item.directive';
import { AvatarGroupOverflowBodyDirective } from './directives/avatar-group-overflow-body.directive';
import { AvatarGroupOverflowButtonDirective } from './directives/avatar-group-overflow-button.directive';
import { AVATAR_GROUP_HOST_CONFIG } from './tokens';
import { AvatarGroupHostConfig, AvatarGroupOrientation } from './types';

@Component({
    selector: 'fd-avatar-group',
    templateUrl: './avatar-group.component.html',
    styleUrl: './avatar-group.component.scss',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [
        {
            provide: AVATAR_GROUP_HOST_CONFIG,
            useExisting: AvatarGroupComponent
        }
    ],
    imports: [
        AvatarGroupHostComponent,
        PopoverComponent,
        PopoverControlComponent,
        PopoverBodyDirective,
        NgTemplateOutlet,
        FocusableListDirective,
        AvatarGroupItemRendererDirective,
        AvatarGroupOverflowButtonComponent,
        DefaultAvatarGroupOverflowBodyComponent,
        AvatarGroupInternalOverflowButtonDirective,
        ResizeObserverDirective
    ]
})
export class AvatarGroupComponent implements AvatarGroupHostConfig {
    /**
     * The AvatarGroup control has two group types:
     *
     * `group`: The avatars are displayed as partially overlapped on top of each other and the entire group has one click/tap area.
     * `individual`: The avatars are displayed side-by-side and each avatar has its own click/tap area.
     * */
    @Input()
    type: AvatarGroupHostConfig['type'] = 'individual';

    /**
     * The spacing between the items depends on the size of the avatars in the group.
     * The size is also used for the default overflow button.
     * `xs`, `s`, `m`, `l`, `xl`
     */
    @Input()
    size: AvatarGroupHostConfig['size'] = 'l';

    /**
     * The title which is displayed when user opens the overflow popover.
     * This takes effect only when default overflow popover body is used,
     * otherwise the title should be set on the custom overflow popover body component.
     */
    @Input()
    overflowPopoverTitle: string;

    /**
     * Aria label for the avatar group container.
     * When not provided, a default label is generated from the i18n `coreAvatarGroup.ariaLabelGroup` key
     * for group type, or `coreAvatarGroup.ariaLabelIndividual` for individual type,
     * using the current displayed and hidden avatar counts as context.
     */
    @Input()
    ariaLabel: string;

    /** @hidden */
    @ViewChildren(AvatarGroupItemRendererDirective)
    _avatarRenderers: QueryList<AvatarGroupItemRendererDirective>;

    /** @hidden */
    @ContentChildren(AvatarGroupItemDirective)
    _avatars: QueryList<AvatarGroupItemDirective>;

    /** @hidden */
    @ContentChild(AvatarGroupOverflowButtonDirective)
    _overflowButton: AvatarGroupOverflowButtonDirective;

    /** @hidden */
    @ContentChild(AvatarGroupOverflowBodyDirective)
    _avatarGroupPopoverBody: AvatarGroupOverflowBodyDirective;

    /**
     * Orientation of the AvatarGroup control.
     *
     * `horizontal`: The avatars are displayed horizontally.
     * `vertical`: The avatars are displayed vertically.
     */
    readonly orientation = input<AvatarGroupOrientation>('horizontal');

    /**
     * Heading level for the overflow popover title.
     * @default 5
     */
    readonly overflowHeadingLevel = input<1 | 2 | 3 | 4 | 5 | 6>(5);

    /**
     * Placement of the group overflow popover relative to the avatar group.
     * Defaults to `'right'` when `orientation="vertical"`, otherwise `'bottom'`.
     * Use `'bottom-start'` / `'bottom-end'` to align to an edge.
     * Only applies to `type="group"`.
     */
    readonly popoverPlacement = input<Placement | undefined>();

    /** @hidden */
    readonly _effectivePlacement = computed<Placement>(
        () => this.popoverPlacement() ?? (this.orientation() === 'vertical' ? 'right' : 'bottom')
    );

    /**
     * Shape of the default overflow button.
     * Use `'circle'` when the avatar group displays circle avatars, so the overflow button matches their shape.
     * Has no effect when a custom overflow button is provided via `fdAvatarGroupOverflowButton`.
     * @default 'square'
     */
    readonly overflowButtonShape = input<'circle' | 'square'>('square');

    /**
     * Maximum number of avatars to display before the overflow button appears.
     * When set, the group shows exactly this many avatars regardless of the container width.
     * When `null` (default), visibility is determined by the available container width.
     * @default null
     */
    readonly maxVisibleItems = input<number | null>(null);

    /**
     * Whether the header with the back button and the item title is shown
     * when an item's details are opened in the overflow popover.
     * Set to `false` when the details template provides its own header, for example a `fd-quick-view-title`.
     * The details template then receives a `back` function in its context (`let-back="back"`)
     * to navigate back to the list, and Escape returns to the list instead of closing the popover.
     * Has no effect when a custom overflow body is provided via `fdAvatarGroupOverflowBody`.
     * @default true
     */
    readonly showItemDetailsHeader = input(true, { transform: booleanAttribute });

    /** @hidden */
    readonly _avatarGroupHost = viewChild(AvatarGroupHostComponent);

    /** @hidden */
    protected readonly contentDirection = computed<Direction>(() => (this._rtlService?.rtl() ? 'rtl' : 'ltr'));

    /** @hidden */
    protected readonly _defaultAriaLabelGroup = computed(() =>
        this._translate('coreAvatarGroup.ariaLabelGroup', this._ariaLabelContext)()
    );

    /** @hidden */
    protected readonly _defaultAriaLabelIndividual = computed(() =>
        this._translate('coreAvatarGroup.ariaLabelIndividual', this._ariaLabelContext)()
    );

    /** @hidden */
    private readonly _translate = resolveTranslationSignalFn();

    /** @hidden */
    private readonly _ariaLabelContext = computed(() => {
        const hiddenItems = this._avatarGroupHost()?._hiddenItems() ?? [];
        const hiddenCount = hiddenItems.length;
        const count = (this._avatars?.length ?? 0) - hiddenCount;
        return { count, hiddenCount };
    });

    /** @hidden */
    private readonly _cdr = inject(ChangeDetectorRef);

    /** @hidden */
    private readonly _rtlService = inject(RtlService, { optional: true });

    /** @hidden */
    private readonly _liveAnnouncer = inject(LiveAnnouncer);

    /** @hidden */
    _detectChanges(): void {
        this._cdr.detectChanges();
    }

    /** @hidden */
    protected _onItemFocused(event: FocusableListItemFocusedEvent): void {
        this._liveAnnouncer.announce(`${event.index + 1} of ${event.total}`);
    }

    /** @hidden */
    protected _popupBodyAriaLabel(count: number): string {
        return this._translate('coreAvatarGroup.popupBodyAriaLabel', signal({ count }))();
    }
}
