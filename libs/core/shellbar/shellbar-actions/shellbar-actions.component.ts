import { DOCUMENT } from '@angular/common';
import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    ContentChild,
    ContentChildren,
    ElementRef,
    EventEmitter,
    Input,
    OnDestroy,
    Output,
    QueryList,
    ViewChild,
    ViewEncapsulation,
    contentChildren,
    inject,
    input,
    signal,
    viewChild
} from '@angular/core';

import { ButtonComponent, FD_BUTTON_COMPONENT } from '@fundamental-ngx/core/button';
import { ComboboxInterface, FD_COMBOBOX_COMPONENT } from '@fundamental-ngx/core/combobox';
import { FD_PRODUCT_SWITCH_COMPONENT, ProductSwitchComponent } from '@fundamental-ngx/core/product-switch';

import { CdkPortalOutlet, DomPortal, PortalModule } from '@angular/cdk/portal';
import { Nullable } from '@fundamental-ngx/cdk/utils';
import { SearchComponent } from '@fundamental-ngx/core/shared';
import { UserMenuComponent } from '@fundamental-ngx/core/user-menu';
import { FdTranslatePipe, resolveTranslationSignal } from '@fundamental-ngx/i18n';
import { ShellbarSizes } from '../model/shellbar-sizes';
import { ShellbarUser } from '../model/shellbar-user';
import { ShellbarUserMenu } from '../model/shellbar-user-menu';
import { ShellbarActionComponent } from '../shellbar-action/shellbar-action.component';
import { ShellbarActionsMobileComponent } from '../shellbar-actions-mobile/shellbar-actions-mobile.component';
import { FD_SHELLBAR_ACTION_COMPONENT, FD_SHELLBAR_COMPONENT } from '../tokens';
import { ShellbarUserMenuComponent } from '../user-menu/shellbar-user-menu.component';

/**
 * The component that represents shellbar actions.
 * It is a container wrapper for all product actions and links (required element).
 * ```html
 * <fd-shellbar-actions [user]="user"
 *                      [userMenu]="userMenu"
 *                      [productSwitcher]="productSwitcher">
 *        <button fd-button fdType="standard">Custom Button</button>
 *
 *        <fd-shellbar-action *ngFor="let action of actions"
 *                            [glyph]="action.glyph"
 *                            [callback]="action.callback"
 *                            [label]="action.label"
 *                            [notificationCount]="action.notificationCount"
 *                            [notificationLabel]="action.notificationLabel">
 *        </fd-shellbar-action>
 * </fd-shellbar-actions>
 * ```
 */

@Component({
    selector: 'fd-shellbar-actions',
    templateUrl: './shellbar-actions.component.html',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class.fd-shellbar__group]': 'true',
        '[class.fd-shellbar__group--actions]': 'true',
        '[attr.role]': 'role() || (hasMultipleActions() ? "toolbar" : null)',
        '[attr.aria-label]': 'ariaLabel() || (hasMultipleActions() ? actionsLabel() : null)'
    },
    imports: [
        PortalModule,
        ShellbarActionsMobileComponent,
        ShellbarActionComponent,
        ShellbarUserMenuComponent,
        FdTranslatePipe
    ]
})
export class ShellbarActionsComponent implements OnDestroy {
    /** The user data. */
    @Input()
    user: ShellbarUser;

    /** The user menu data. */
    @Input()
    userMenu: ShellbarUserMenu[];

    /** When set to true, popover list will be closed after selecting the option */
    @Input()
    closePopoverOnSelect = false;

    /** Whether to show the assistive tools icon. */
    @Input()
    assistiveTools = false;

    /** @hidden */
    @Input()
    assistiveToolsCallback: ((event: MouseEvent) => void) | undefined;

    /**
     * Event emitted when search opened.
     */
    @Output()
    searchOpen = new EventEmitter<boolean>();

    /** @hidden */
    @ContentChildren(FD_SHELLBAR_ACTION_COMPONENT)
    shellbarActions: QueryList<ShellbarActionComponent>;

    /** @hidden */
    @ContentChild(ShellbarUserMenuComponent)
    userComponent: ShellbarUserMenuComponent;

    /** @hidden */
    @ViewChild(ShellbarUserMenuComponent)
    userComponentView: ShellbarUserMenuComponent;

    /** @hidden */
    @ContentChild(FD_COMBOBOX_COMPONENT)
    comboboxComponent: ComboboxInterface;

    /** @hidden */
    @ContentChild(FD_PRODUCT_SWITCH_COMPONENT, { static: false })
    productSwitchComponent: ProductSwitchComponent;

    /** @hidden */
    @ContentChild(UserMenuComponent, { static: false })
    userMenuComponent: UserMenuComponent;

    /** @hidden */
    @ViewChild(CdkPortalOutlet)
    _portalOutlet: Nullable<CdkPortalOutlet>;

    /**
     * Accessible role. Defaults to `toolbar` when the group contains more than one logical action.
     * A consumer role replaces the default.
     */
    readonly role = input<string | undefined>(undefined);

    /**
     * Accessible name. Always applied when provided; defaults to the localized actions label
     * when the group is a toolbar.
     */
    readonly ariaLabel = input<string | undefined>(undefined, { alias: 'aria-label' });

    /** @hidden */
    _addSearchIcon = false;

    /** @hidden */
    _searchPortal: DomPortal;

    /** @hidden */
    _showMobileActions = false;

    /** @hidden */
    readonly titleHidden = signal(false);

    /** @hidden */
    readonly hiddenTitleText = signal('');

    /** @hidden */
    readonly hiddenLogoElement = signal<HTMLElement | null>(null);

    /** @hidden */
    readonly brandingAriaLabel = signal('');

    /**
     * Whether to show the search field.
     */
    showSearch = false;

    /** @hidden */
    currentSize: ShellbarSizes;

    /** @hidden */
    _elRef = inject(ElementRef);

    /** @hidden */
    protected readonly actionsLabel = resolveTranslationSignal('coreShellbar.actionsLabel');

    /** @hidden */
    private readonly _projectedActions = contentChildren<ShellbarActionComponent>(FD_SHELLBAR_ACTION_COMPONENT, {
        descendants: true
    });

    /** @hidden */
    private readonly _projectedButtons = contentChildren<ButtonComponent>(FD_BUTTON_COMPONENT, { descendants: true });

    /** @hidden */
    private readonly _searchAction = viewChild<ShellbarActionComponent>('searchAction');

    /** @hidden */
    private readonly _mobileActions = viewChild(ShellbarActionsMobileComponent, { read: ElementRef });

    /** @hidden */
    private readonly _cd = inject(ChangeDetectorRef);

    /** @hidden */
    private readonly _document = inject(DOCUMENT);

    /** @hidden */
    private readonly _shellbar = inject(FD_SHELLBAR_COMPONENT);

    /** @hidden */
    private _searchComponent: Nullable<SearchComponent>;

    /** @hidden Set by the Shellbar: expanded Search replaces the whole Shellbar (small-screen presentation). */
    private _searchReplacesShellbar = false;

    /** @hidden */
    _toggleSearch: () => void = () => {
        this._setSearchVisibility(!this.showSearch);
    };

    /** @hidden Focuses the control that opens Search: the Search icon, or the overflow trigger. */
    focusSearchEntryPoint(): void {
        this._searchEntryPoint()?.focus();
    }

    /** @hidden */
    searchEntryPointHasFocus(): boolean {
        const entryPoint = this._searchEntryPoint();
        return !!entryPoint && this._document.activeElement === entryPoint;
    }

    /** @hidden */
    public get userItem(): ShellbarUser {
        if (this.userComponent) {
            return this.userComponent.user;
        } else {
            return this.user;
        }
    }

    /** @hidden */
    ngOnDestroy(): void {
        this._portalOutlet?.dispose();
    }

    /** @hidden */
    _handleOverflow(shouldOverflow: boolean): void {
        this._showMobileActions = shouldOverflow;

        this.shellbarActions?.forEach((action) => {
            action._elRef.nativeElement.style.display = shouldOverflow ? 'none' : 'flex';
        });

        this._cd.detectChanges();
    }

    /** @hidden */
    _attachSearch(portal: DomPortal, searchComponent: Nullable<SearchComponent>, size: ShellbarSizes): void {
        this._searchPortal = portal;
        this._addSearchIcon = true;
        this.currentSize = size;
        this._searchComponent = searchComponent;
        this._toggleSearchPortal(this.showSearch);
        this._cd.detectChanges();
    }

    /** @hidden */
    _detachSearch(): void {
        if (this._portalOutlet?.hasAttached()) {
            this._portalOutlet.detach();
        }

        this._addSearchIcon = false;

        this._cd.detectChanges();
    }

    /** @hidden */
    _triggerItems(): void {
        if (!this.closePopoverOnSelect) {
            return;
        }
        this.userComponentView?.menu.close();
        this.userComponent?.menu.close();
    }

    /** @hidden */
    _setSearchVisibility(visible: boolean): void {
        this.showSearch = visible;
        this.searchOpen.emit(this.showSearch);

        if (this.currentSize === 's' || this._searchReplacesShellbar) {
            return;
        }

        this._toggleSearchPortal(visible, visible);
    }

    /** @hidden */
    setTitleHidden(hidden: boolean, titleText: string, logoElement: HTMLElement | null, ariaLabel: string): void {
        this.titleHidden.set(hidden);
        this.hiddenTitleText.set(titleText);
        this.hiddenLogoElement.set(logoElement);
        this.brandingAriaLabel.set(ariaLabel);
        this._cd.detectChanges();
    }

    /** @hidden Called by the Shellbar: expanded Search replaces the whole Shellbar (small-screen presentation). */
    setSearchReplacement(value: boolean): void {
        this._searchReplacesShellbar = value;
    }

    /** @hidden Opens Search (never closes it); an already open Search only receives focus. */
    protected openSearch(): void {
        if (this.showSearch) {
            this._searchComponent?.focus();
            return;
        }
        this._setSearchVisibility(true);
    }

    /** @hidden */
    protected hasMultipleActions(): boolean {
        // Read plain generated flags on every host evaluation as well as reactive projected membership.
        const count =
            this._projectedActions().filter((action) => this._isLogicalEntry(action._elRef.nativeElement)).length +
            this._projectedButtons().filter((button) => this._isLogicalEntry(button.elementRef.nativeElement)).length +
            Number(!!this.comboboxComponent) +
            Number(!!(this.userItem || this.userComponent?._shellbarUserMenuButton)) +
            Number(!!this.userMenuComponent) +
            Number(!!this.productSwitchComponent) +
            Number(this._addSearchIcon) +
            Number(this.assistiveTools);
        return count > 1;
    }

    /** @hidden */
    private _isLogicalEntry(element: HTMLElement): boolean {
        let parent = element.parentElement;
        while (parent && parent !== this._elRef.nativeElement) {
            if (
                parent.matches(
                    'fd-shellbar-action, fd-shellbar-user-menu, fd-user-menu, fd-combobox, fd-product-switch'
                )
            ) {
                return false;
            }
            parent = parent.parentElement;
        }
        return parent === this._elRef.nativeElement;
    }

    /** @hidden */
    private _toggleSearchPortal(visible: boolean, focusSearch = false): void {
        if (visible) {
            this._portalOutlet?.detach();
            this._portalOutlet?.attach(this._searchPortal);
        } else {
            this._portalOutlet?.detach();
        }
        this._cd.detectChanges();
        if (focusSearch) {
            this._searchComponent?.focus();
        }
        if (this._shellbar) {
            this._shellbar._searchToggledFromActions();
        }
    }

    /** @hidden */
    private _searchEntryPoint(): HTMLElement | null {
        return (
            this._searchAction()?._elRef.nativeElement.querySelector('button') ??
            this._mobileActions()?.nativeElement.querySelector('button') ??
            null
        );
    }
}
