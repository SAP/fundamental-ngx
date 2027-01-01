import { InteractivityChecker } from '@angular/cdk/a11y';
import { END, HOME, LEFT_ARROW, RIGHT_ARROW } from '@angular/cdk/keycodes';
import { CdkPortalOutlet, DomPortal, PortalModule } from '@angular/cdk/portal';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
    AfterContentInit,
    AfterViewInit,
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    ContentChild,
    ContentChildren,
    DestroyRef,
    ElementRef,
    EventEmitter,
    Input,
    NgZone,
    OnDestroy,
    Output,
    QueryList,
    TemplateRef,
    ViewChild,
    ViewEncapsulation,
    computed,
    contentChildren,
    inject,
    input
} from '@angular/core';
import { outputToObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ClickedDirective, KeyUtil, Nullable, ResizeObserverService, RtlService } from '@fundamental-ngx/cdk/utils';
import { ButtonComponent, FD_BUTTON_COMPONENT } from '@fundamental-ngx/core/button';
import { ComboboxInterface, FD_COMBOBOX_COMPONENT } from '@fundamental-ngx/core/combobox';
import { ContentDensityDirective, ContentDensityMode } from '@fundamental-ngx/core/content-density';
import { ProductSwitchComponent } from '@fundamental-ngx/core/product-switch';
import { SearchComponent } from '@fundamental-ngx/core/shared';
import { SideNavigationInterface } from '@fundamental-ngx/core/side-navigation';
import { FdTranslatePipe, resolveTranslationSignal } from '@fundamental-ngx/i18n';
import { shallowEqual } from 'fast-equals';
import { BehaviorSubject, Subscription, debounceTime, distinctUntilChanged, merge } from 'rxjs';
import { Breakpoints, NormalizedBreakpoint, ShellbarGroupFlexOptions, ShellbarSizes } from './model/shellbar-sizes';
import { ShellbarActionsComponent } from './shellbar-actions/shellbar-actions.component';
import {
    FD_SHELLBAR_BRANDING_ACTIVATION,
    createShellbarBrandingActivationContext
} from './shellbar-branding-activation';
import { ShellbarBrandingComponent } from './shellbar-branding/shellbar-branding.component';
import { ShellbarContextAreaComponent } from './shellbar-context-area/shellbar-context-area.component';
import { FD_SHELLBAR_COMPONENT, FD_SHELLBAR_SEARCH_COMPONENT } from './tokens';

/**
 * Minimum free inline space, in px, for Search to expand inline in an automatically sized `l` / `xl` Shellbar.
 * Strictly less than this value switches to the full-width replacement with Cancel; exactly this value stays inline.
 */
const SEARCH_INLINE_MIN_SPACE = 348;

/**
 * The shellbar offers consistent, responsive navigation across all products and applications.
 * Includes support for branding, product navigation, search, notifications, and user settings.
 * Shellbar is a composite component comprised of mandatory and optional elements.
 */
@Component({
    selector: 'fd-shellbar',
    templateUrl: './shellbar.component.html',
    styleUrls: ['./shellbar.component.scss'],
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[attr.role]': 'role() || null',
        '[attr.aria-label]': '_hostAriaLabel()'
    },
    providers: [
        {
            provide: FD_SHELLBAR_COMPONENT,
            useExisting: ShellbarComponent
        },
        {
            provide: FD_SHELLBAR_BRANDING_ACTIVATION,
            useFactory: createShellbarBrandingActivationContext
        }
    ],
    imports: [
        PortalModule,
        FdTranslatePipe,
        ButtonComponent,
        ClickedDirective,
        NgTemplateOutlet,
        ContentDensityDirective
    ]
})
export class ShellbarComponent implements AfterContentInit, AfterViewInit, OnDestroy {
    /** Size of Shellbar component 's' | 'm' | 'l' | 'xl' */
    @Input()
    set size(value: ShellbarSizes | undefined) {
        this._size = value;
        this._currentSize$.next(this._currentSize);
    }
    get size(): ShellbarSizes | undefined {
        return this._size;
    }

    /**
     * Responsive breakpoints.
     */
    @Input()
    set breakpoints(breakpoints: Breakpoints) {
        this._breakpoints = this._normalizeBreakpoints(breakpoints);
        this._setCurrentBreakpoint();
    }

    /**
     * Whether the Shellbar is used with Side Navigation.
     * When set to true, the responsive paddings are not applied.
     * Can also accept a template variable referring to a SideNavigationInterface (fd-side-nav or fdx-side-nav), and
     * will add the corresponding class.
     */
    @Input()
    sideNav: boolean | SideNavigationInterface = false;

    /**
     * Shellbar group flex configuration.
     */
    @Input()
    set groupFlex(value: Nullable<ShellbarGroupFlexOptions>) {
        if (shallowEqual(value, this._groupFlex)) {
            return;
        }

        this._groupFlex = value;
        this._cd.detectChanges();
    }

    get groupFlex(): Nullable<ShellbarGroupFlexOptions> {
        return this._groupFlex;
    }

    /** Whether to show the navigation button. */
    @Input()
    showNavigationButton = false;

    /**
     * Custom template for navigation button. When provided, this template will be rendered instead of the default button.
     * Use this when you need to render a complex component like a popover with a button inside.
     * The template should handle its own click events and accessibility attributes.
     */
    @Input()
    navigationButtonTemplate: TemplateRef<any> | null = null;

    /** Whether to show the back button. */
    @Input()
    showBackButton = false;

    /** Label for the navigation button. */
    @Input()
    navigationButtonLabel: string;

    /** Label for the back button. */
    @Input()
    backButtonLabel: string;

    /** Whether to show the search when the shellbar size is set to small. */
    @Input()
    showSearchFieldOnSizeSmall = false;

    /** Emitted event when navigation button is clicked. */
    @Output()
    navigationButtonClicked: EventEmitter<Event> = new EventEmitter<Event>();

    /** Emitted event when back button is clicked. */
    @Output()
    backButtonClicked: EventEmitter<Event> = new EventEmitter<Event>();

    /** @hidden */
    @ContentChild(FD_COMBOBOX_COMPONENT, { static: false })
    comboboxComponent: ComboboxInterface;

    /** @hidden */
    @ContentChildren(FD_BUTTON_COMPONENT, { read: ElementRef })
    buttons: QueryList<ElementRef>;

    /** @hidden */
    @ContentChildren(ProductSwitchComponent, { descendants: true })
    productSwitches: QueryList<ProductSwitchComponent>;

    /** @hidden */
    @ContentChild(ShellbarBrandingComponent)
    branding: ShellbarBrandingComponent;

    /** @hidden */
    @ContentChild(ShellbarBrandingComponent, { read: ElementRef })
    private readonly _brandingElement?: ElementRef<HTMLElement>;

    /** @hidden */
    @ContentChild(ShellbarActionsComponent)
    private _actions?: ShellbarActionsComponent;

    /** @hidden */
    @ViewChild('searchPortalOutlet', { static: false, read: CdkPortalOutlet })
    private readonly _searchPortalOutlet: CdkPortalOutlet;

    /** @hidden */
    @ViewChild('shellbar')
    private readonly _shellbar: ElementRef<HTMLElement>;

    /** @hidden */
    @ViewChild('productGroup')
    private readonly _productGroup: ElementRef<HTMLElement>;

    /** @hidden */
    _showMobileSearch = false;

    /** @hidden */
    isTitleHidden = false;

    /** Whether the navigation button is expanded (for aria-expanded). */
    readonly navigationButtonExpanded = input<boolean | undefined>(undefined);

    /** ID of the element controlled by the navigation button (for aria-controls). Typically references the side navigation element. */
    readonly navigationButtonControls = input<string | undefined>(undefined);

    /**
     * Accessible role. No role is applied by default.
     * Use "banner" when this shellbar owns the page's top-level banner landmark.
     * Use "group" when embedded in page content or an outer header that already owns the banner.
     * Bind through the role / aria-label inputs; a host [attr.role] or [attr.aria-label] binding is overwritten.
     */
    readonly role = input<'banner' | 'group' | (string & {}) | undefined>(undefined);

    /**
     * Accessible name. Always applied when provided; defaults to the localized shellbar label when a role is set.
     * Bind through the role / aria-label inputs; a host [attr.role] or [attr.aria-label] binding is overwritten.
     */
    readonly ariaLabel = input<string | undefined>(undefined, { alias: 'aria-label' });

    /** @hidden */
    protected readonly navigationIcon = computed<string>(() => (this.isRtl() ? 'slim-arrow-right' : 'nav-back'));

    /** @hidden */
    protected readonly contextAreas = contentChildren(ShellbarContextAreaComponent);

    /** @hidden */
    protected readonly firstContextArea = computed(() => this.contextAreas()[0]);

    /** @hidden */
    protected readonly shellbarLabel = resolveTranslationSignal('coreShellbar.shellbarLabel');

    /** @hidden */
    protected readonly _hostAriaLabel = computed(() => this.ariaLabel() || (this.role() ? this.shellbarLabel() : null));

    /**
     * @hidden
     * Backward compatibility getter for single context area.
     */
    get contextArea(): ShellbarContextAreaComponent | undefined {
        return this.firstContextArea();
    }

    /** @hidden */
    private readonly isRtl = computed<boolean>(() => this._rtlService?.rtl() ?? false);

    /** @hidden */
    private readonly _brandingActivation = inject(FD_SHELLBAR_BRANDING_ACTIVATION);

    /**
     * Search component placed inside the shellbar
     */
    @ContentChild(FD_SHELLBAR_SEARCH_COMPONENT, { descendants: true, static: false })
    set searchComponent(component: Nullable<SearchComponent>) {
        const shouldAttach = !this._searchComponent && !!component;
        this._searchComponent = component;
        if (!component) {
            if (this._searchPortal?.isAttached) {
                this._searchPortal.detach();
            }
            // Notify actions component to remove search icon and reset state
            this._actions?._detachSearch();
            // A destroyed projected view removes the portal anchor before CDK can restore its element.
            this._searchPortal?.element.remove();
            return;
        }

        if (this._searchPortal?.isAttached) {
            this._searchPortal.detach();
        }

        this._searchPortal = new DomPortal(component.elementRef.nativeElement);
        component.categoryMode.set('select');
        component.disableRefresh.set(true);
        component.forceSearchButton.set(true);
        component.appearance?.set({
            searchClass: 'fd-shellbar__search-field is-cozy',
            searchFieldClass: 'fd-shellbar__search-field-input is-cozy',
            searchCategoryClass: 'fd-shellbar__search-field-category',
            searchSubmitClass: 'fd-shellbar__search-submit',
            buttonClass: 'fd-shellbar__button',
            addonClass: 'fd-shellbar__search-field-addon',
            categoryButtonClass: 'fd-shellbar__search-category',
            categoryDropdownButtonClass: 'fd-shellbar__search-dropdown',
            removeGroupButtonClass: true,
            helperClass: 'fd-shellbar__search-field-helper'
        });

        this._searchSubmitSubscription?.unsubscribe();

        this._searchSubmitSubscription = outputToObservable(component.searchSubmit)
            .pipe(takeUntilDestroyed(this._destroyRef))
            .subscribe((state) => {
                if (!state.text) {
                    this._closeMobileSearch();
                }
            });

        if (shouldAttach) {
            // Defer _placeSearch until after view updates so portal outlet is available
            Promise.resolve().then(() => this._placeSearch());
        }

        this._cd.detectChanges();
    }

    get searchComponent(): Nullable<SearchComponent> {
        return this._searchComponent;
    }

    /** @hidden */
    get _hideTitleComponents(): boolean {
        return this._currentSize !== 'xl' && this._currentSize !== 'l' && this._showMobileSearch;
    }

    /** @hidden */
    get _hideAllComponents(): boolean {
        return this._usesSearchReplacement && this._showMobileSearch;
    }

    /** @hidden */
    get _currentSize(): ShellbarSizes {
        return this._size || this._breakpointSize;
    }

    /** @hidden */
    private _groupFlex: Nullable<ShellbarGroupFlexOptions>;

    /** @hidden */
    private _searchPortal: DomPortal;

    /** @hidden */
    private _searchComponent: Nullable<SearchComponent>;

    /** @hidden */
    private readonly _currentSize$ = new BehaviorSubject<ShellbarSizes>(this._currentSize);

    /** @hidden */
    private _size: ShellbarSizes | undefined;

    /** @hidden */
    private _breakpointSize: ShellbarSizes = 'm';

    /** @hidden Free inline space for Search in the collapsed layout (px); Infinity = unknown. */
    private _searchInlineSpace = Infinity;

    /** @hidden */
    private readonly _cd = inject(ChangeDetectorRef);

    /** @hidden */
    private readonly _ngZone = inject(NgZone);

    /** @hidden */
    private readonly _document = inject(DOCUMENT);

    /** @hidden */
    private readonly _destroyRef = inject(DestroyRef);

    /** @hidden */
    private _breakpoints: NormalizedBreakpoint[] = this._normalizeBreakpoints({
        s: 0,
        m: 320,
        l: 600,
        xl: 1240
    });

    /** @hidden */
    private _searchSubmitSubscription: Nullable<Subscription>;

    /** @hidden */
    private _tabbableElementsCache: HTMLElement[] | null = null;

    /** @hidden */
    private _mutationObserver: MutationObserver | null = null;

    /** @hidden */
    private _resizeObserverService = inject(ResizeObserverService);

    /** @hidden */
    private readonly _rtlService = inject(RtlService, {
        optional: true
    });

    /** @hidden */
    private readonly _interactivityChecker = inject(InteractivityChecker);

    /** @hidden */
    ngAfterContentInit(): void {
        this._brandingActivation.resolveTarget = () => this._resolveBrandingActivationTarget();
        this.applyShellbarModeToCombobox();
        this.applyShellbarModeToButtons();
    }

    /** @hidden */
    ngAfterViewInit(): void {
        // Set up all resize observations with debouncing
        this._setupResizeObservation();

        // Set up context area observation
        this._setupContextAreaObservation();

        // Set up keyboard navigation cache invalidation
        this._setupTabbableElementsCacheInvalidation();

        requestAnimationFrame(() => this._setCurrentBreakpoint());

        this._setSearchComponentListeners();

        this.productSwitches.changes.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(() => {
            this._setProductSwitchDensities();
        });

        this._setProductSwitchDensities();

        // Set up keyboard navigation listener
        this._setupKeyboardNavigation();
    }

    /** @hidden */
    ngOnDestroy(): void {
        this._searchSubmitSubscription?.unsubscribe();
        this._searchPortalOutlet?.dispose();
    }

    /** @hidden */
    applyShellbarModeToCombobox(): void {
        if (this.comboboxComponent) {
            this.comboboxComponent.inShellbar = true;
        }
    }

    /** @hidden */
    applyShellbarModeToButtons(): void {
        this.buttons?.forEach((button) => {
            button.nativeElement.classList.add('fd-shellbar__button');
        });
    }

    /** @hidden */
    _getSideNavClass(): string {
        let retVal = ' ';

        if (this.sideNav && (this.sideNav as SideNavigationInterface).additionalShellbarCssClass) {
            retVal += (this.sideNav as SideNavigationInterface).additionalShellbarCssClass;
        }

        return retVal;
    }

    /** @hidden */
    _getShellbarEnd(): number {
        const shellbarEl = this._shellbar.nativeElement;
        const end = this.isRtl() ? shellbarEl.getBoundingClientRect().left : shellbarEl.getBoundingClientRect().right;
        let shellbarPadding = parseInt(window.getComputedStyle(shellbarEl).paddingInline, 10);
        if (this.isRtl()) {
            shellbarPadding = shellbarPadding * -1;
        }
        return end - shellbarPadding;
    }

    /** @hidden */
    _getActionsEnd(): number {
        const end = this.isRtl()
            ? this._actions?._elRef.nativeElement.getBoundingClientRect().left
            : this._actions?._elRef.nativeElement.getBoundingClientRect().right;
        return end;
    }

    /** @hidden */
    _actionsExceedShellbarWidth(): boolean {
        return this.isRtl()
            ? this._getActionsEnd() < this._getShellbarEnd()
            : this._getActionsEnd() > this._getShellbarEnd();
    }

    /** @hidden */
    _searchToggledFromActions(): void {
        this._setCurrentBreakpoint();
    }

    /** @hidden */
    _navigationClicked(event: Event): void {
        event.preventDefault();
        event.stopPropagation();
        this.navigationButtonClicked.emit(event);
    }

    /** @hidden */
    _backClicked(event: Event): void {
        event.preventDefault();
        event.stopPropagation();
        this.backButtonClicked.emit(event);
    }

    /** @hidden */
    notifyTitleHidden(hidden: boolean): void {
        this.isTitleHidden = hidden;
        this._brandingActivation.target.set(hidden ? this._resolveBrandingActivationTarget() : null);
        this._actions?.setTitleHidden(
            hidden,
            this.branding?.getTitleText() || '',
            this.branding?.getLogoElement() || null,
            this.branding?.ariaLabel() || ''
        );
    }

    /** @hidden */
    handleKeydown(event: KeyboardEvent): void {
        // Preserve native input key ownership.
        const target = event.target as HTMLElement;
        const isNativeInput =
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable;
        if (isNativeInput) {
            return;
        }

        // Check if the key is one we handle
        if (!KeyUtil.isKeyCode(event, [LEFT_ARROW, RIGHT_ARROW, HOME, END])) {
            return;
        }

        const tabbableElements = this._getTabbableElements();
        const currentIndex = tabbableElements.indexOf(target);

        // Only handle Home/End if focus is already in the shellbar
        if (currentIndex === -1) {
            return;
        }

        event.preventDefault();

        let nextIndex: number;

        // Handle Home and End keys
        if (KeyUtil.isKeyCode(event, HOME)) {
            // Move to first element
            nextIndex = 0;
        } else if (KeyUtil.isKeyCode(event, END)) {
            // Move to last element
            nextIndex = tabbableElements.length - 1;
        } else {
            // Handle arrow keys
            // Handle RTL: swap arrow key behavior
            const isLeftKey = KeyUtil.isKeyCode(event, LEFT_ARROW);
            const shouldMovePrevious = this.isRtl() ? !isLeftKey : isLeftKey;

            if (shouldMovePrevious) {
                // Move to previous element (like Shift+Tab)
                nextIndex = currentIndex - 1;
                if (nextIndex < 0) {
                    nextIndex = tabbableElements.length - 1;
                }
            } else {
                // Move to next element (like Tab)
                nextIndex = currentIndex + 1;
                if (nextIndex >= tabbableElements.length) {
                    nextIndex = 0;
                }
            }
        }

        const nextElement = tabbableElements[nextIndex];
        if (nextElement) {
            nextElement.focus();
        }
    }

    /**
     * @hidden
     * Size class rendered on `.fd-shellbar`. Renders `s` while the small-screen Search replacement is active,
     * because fundamental-styles only shows the centre group and Cancel at `--s` (ShellbarSearchVisualSpec.pdf
     * p.18, Responsiveness/Adaptive). Presentation only: never read this in logic; use `_currentSize`.
     */
    protected get renderedSize(): ShellbarSizes {
        return this._hideAllComponents ? 's' : this._currentSize;
    }

    /** @hidden */
    _closeMobileSearch(fromCancel = false): void {
        if (!this._showMobileSearch && !this._actions?.showSearch) {
            return;
        }
        // Focus is read before anything is destroyed. While the replacement is active the only focusable
        // Shellbar elements are the Search field and Cancel, and both go away on close. Focus on `body` counts as
        // "lost" only for the Cancel click: Safari and macOS Firefox do not focus a clicked button, so the
        // click leaves focus on `body`. Overflow-driven and empty-submit closes never move focus from `body`.
        const restoreFocus =
            this._hideAllComponents && (this._focusIsInShellbar() || (fromCancel && this._focusIsLost()));
        if (fromCancel) {
            this._searchComponent?.clearQuery?.();
        }
        this._showMobileSearch = false;
        this._actions?._setSearchVisibility(false);
        this._cd.detectChanges();
        if (restoreFocus) {
            this._actions?.focusSearchEntryPoint();
        }
    }

    /**
     * @hidden
     * Opens Search when it is collapsed, makes it visible and focuses its field.
     * Opening goes through the actions' open path, which places Search inline or in the replacement.
     */
    private _openSearch(): void {
        const search = this._searchComponent;
        if (!search) {
            return;
        }
        const actions = this._actions;
        if (actions?._searchPortal && !actions.showSearch && !this._searchPortalOutlet?.hasAttached()) {
            actions._setSearchVisibility(true);
        }
        search.focus();
    }

    /** @hidden */
    private _resolveBrandingActivationTarget(): HTMLElement | null {
        const brandingElement = this._brandingElement?.nativeElement;
        if (!this.isTitleHidden || !brandingElement?.isConnected || !this.branding) {
            return null;
        }

        if (this.branding.interactiveBranding) {
            return this._isEnabledBrandingTarget(brandingElement) ? brandingElement : null;
        }

        const targets = Array.from(brandingElement.querySelectorAll<HTMLElement>('a[href], button')).filter((target) =>
            this._isEnabledBrandingTarget(target)
        );
        return targets.length === 1 ? targets[0] : null;
    }

    /** @hidden */
    private _isEnabledBrandingTarget(target: HTMLElement): boolean {
        return !target.hasAttribute('disabled') && target.getAttribute('aria-disabled') !== 'true';
    }

    /** @hidden */
    private _setupKeyboardNavigation(): void {
        // Run event listeners outside Angular zone for better performance
        // Re-enter zone only when we need to make changes
        this._ngZone.runOutsideAngular(() => {
            // Listen for keydown events on the shellbar container
            this._shellbar.nativeElement.addEventListener(
                'keydown',
                (event: KeyboardEvent) => {
                    // Re-enter zone for focus changes to ensure change detection runs
                    this._ngZone.run(() => {
                        this.handleKeydown(event);
                    });
                },
                true // Use capture phase to catch events before they reach the target
            );

            // Listen for global keyboard shortcuts
            const handleGlobalShortcut = (event: KeyboardEvent): void => {
                if (event.defaultPrevented) {
                    return;
                }
                // Shift+Ctrl/Cmd+F: Open and focus search
                if (event.shiftKey && (event.ctrlKey || event.metaKey) && (event.key === 'f' || event.key === 'F')) {
                    if (this.searchComponent) {
                        // Re-enter zone for focus changes
                        this._ngZone.run(() => {
                            event.preventDefault();
                            event.stopPropagation();
                            this._openSearch();
                        });
                    }
                }
            };

            document.addEventListener('keydown', handleGlobalShortcut);

            // Clean up the global listener on destroy
            this._destroyRef.onDestroy(() => {
                document.removeEventListener('keydown', handleGlobalShortcut);
            });
        });
    }

    /** @hidden */
    private _getTabbableElements(): HTMLElement[] {
        // Return cached result if available
        if (this._tabbableElementsCache) {
            return this._tabbableElementsCache;
        }

        const shellbarEl = this._shellbar.nativeElement;
        // Query all descendant elements
        const allElements = Array.from(shellbarEl.querySelectorAll<HTMLElement>('*'));

        // Use CDK InteractivityChecker for robust tabbability detection
        const tabbableElements = allElements.filter(
            (el) => this._interactivityChecker.isTabbable(el) && this._interactivityChecker.isVisible(el)
        );

        // Filter out elements that are descendants of other tabbable elements
        // This prevents navigating into nested focusable areas
        const filteredElements = tabbableElements.filter(
            (el) => !tabbableElements.some((otherEl) => otherEl !== el && otherEl.contains(el))
        );

        // Cache the result - invalidated by MutationObserver when DOM changes
        this._tabbableElementsCache = filteredElements;

        return filteredElements;
    }

    /** @hidden */
    private _setSearchComponentListeners(): void {
        this._actions?.searchOpen.pipe(takeUntilDestroyed(this._destroyRef)).subscribe((showSearch) => {
            if (showSearch) {
                // The actions update their DOM after this emission, so the layout is still the collapsed one.
                this._searchInlineSpace = this._measureSearchInlineSpace();
            }
            this._showMobileSearch = showSearch;
            this._syncSearchReplacement();
            this._cd.detectChanges();
            if (!this._usesSearchReplacement) {
                return;
            }

            if (showSearch) {
                this._attachSearch(true);
            } else {
                this._detachSearch();
            }
        });
        this._currentSize$.pipe(distinctUntilChanged(), takeUntilDestroyed(this._destroyRef)).subscribe(() => {
            this._syncSearchReplacement();
            if (!this._searchPortal) {
                return;
            }

            this._placeSearch();
        });
    }

    private _placeSearch(): void {
        if (!this._searchComponent) {
            return;
        }
        const size = this._currentSize$.value;

        // Search stays in shellbar at XL only if NO context areas exist
        if (
            (size === 'xl' && this.contextAreas().length === 0) ||
            (this._usesSearchReplacement && this._showMobileSearch)
        ) {
            this._attachSearch();
        } else {
            this._detachSearch();
        }
    }

    /** @hidden */
    private _setCurrentBreakpoint(): void {
        if (this._shellbar) {
            // Moving Search between the inline and replacement outlets drops DOM focus.
            const searchHadFocus = this._showMobileSearch && this._searchHasFocus();
            // The overflow pass re-creates the overflow trigger, which drops focus from it.
            const entryPointHadFocus = !!this._actions?.searchEntryPointHasFocus();
            const width = this._shellbar.nativeElement.getBoundingClientRect().width;
            const breakpoint = this._breakpoints.find((item) => width >= item.min && width < item.max + 1);
            const sizeChanges = !!breakpoint && breakpoint.size !== this._currentSize;
            if (sizeChanges && this._showMobileSearch) {
                // The value was taken in another size's layout.
                this._searchInlineSpace = Infinity;
            }
            const replacedBefore = this._usesSearchReplacement;
            this._handleOverflow();
            const measurementSize = this._size ?? breakpoint?.size ?? this._currentSize;
            if (!this._showMobileSearch && this._searchComponent && this._searchSpaceRuleAppliesFor(measurementSize)) {
                this._searchInlineSpace = this._measureSearchInlineSpace();
            }

            if (breakpoint && sizeChanges) {
                this._breakpointSize = breakpoint.size;
                this._currentSize$.next(this._currentSize);
            } else if (replacedBefore !== this._usesSearchReplacement && this._searchPortal) {
                this._syncSearchReplacement();
                this._placeSearch();
            }
            this._cd.detectChanges();

            if (searchHadFocus && this._showMobileSearch && this._focusIsLost()) {
                this._searchComponent?.focus();
            }
            if (entryPointHadFocus && this._focusIsLost()) {
                this._actions?.focusSearchEntryPoint();
            }
        }
    }

    /**
     * @hidden
     * Whether expanded Search is presented as the full-width replacement with Cancel.
     * ShellbarSearchVisualSpec.pdf p.18 (Responsiveness/Adaptive) and the Shell Search Responsiveness interaction
     * image: 348px available inline space required; < 348px triggers full-width replacement with Cancel.
     * - `s` always uses the replacement.
     * - A pinned `size` keeps its meaning: only `s` uses the replacement.
     * - Auto `m` is "full screen (M, S)" and always uses the replacement.
     * - Auto `l` / `xl` use it only when the free inline space is below SEARCH_INLINE_MIN_SPACE.
     */
    private get _usesSearchReplacement(): boolean {
        if (this._currentSize === 's') {
            return true;
        }
        if (this._size) {
            return false;
        }
        if (this._currentSize === 'm') {
            return true;
        }
        return this._searchSpaceRuleApplies && this._searchInlineSpace < SEARCH_INLINE_MIN_SPACE;
    }

    /** @hidden At `xl` without context areas Search is permanently in the centre outlet, so the rule does not apply. */
    private get _searchSpaceRuleApplies(): boolean {
        return this._searchSpaceRuleAppliesFor(this._currentSize);
    }

    private _searchSpaceRuleAppliesFor(size: ShellbarSizes): boolean {
        return !this._size && (size === 'l' || (size === 'xl' && this.contextAreas().length > 0));
    }

    /**
     * @hidden
     * Free space of the Shellbar row, in px, that inline Search could use: the row's content width minus the rendered
     * product, context-area and actions groups and their gaps, plus the one gap that precedes the Search icon.
     * Width-only arithmetic, so it does not depend on text direction. Read-only DOM access.
     * Returns Infinity (unknown, keep inline) when the Shellbar is not laid out.
     */
    private _measureSearchInlineSpace(): number {
        const host = this._shellbar?.nativeElement;
        if (!host || !host.clientWidth) {
            return Infinity;
        }
        const style = getComputedStyle(host);
        const pixels = (value: string): number => parseFloat(value) || 0;
        const gap = pixels(style.columnGap);
        const items: Nullable<Element>[] = [
            this._productGroup?.nativeElement,
            ...this.contextAreas().flatMap((area) => area.contextAreaGroups?.map((group) => group.nativeElement) ?? []),
            this._actions?._elRef.nativeElement
        ];
        const widths = items
            .map((item) => item?.getBoundingClientRect().width ?? 0)
            .filter((itemWidth) => itemWidth > 0);
        const used = widths.reduce((sum, itemWidth) => sum + itemWidth, 0) + Math.max(widths.length - 1, 0) * gap;
        return host.clientWidth - pixels(style.paddingInlineStart) - pixels(style.paddingInlineEnd) - used + gap;
    }

    /** @hidden */
    private _syncSearchReplacement(): void {
        if (this._actions) {
            this._actions.setSearchReplacement(this._usesSearchReplacement);
        }
    }

    /** @hidden */
    private _searchHasFocus(): boolean {
        const active = this._document.activeElement;
        return !!active && !!this._searchComponent?.elementRef.nativeElement.contains(active);
    }

    /** @hidden True when nothing holds focus: `body`, no element, or an element that left the document. */
    private _focusIsLost(): boolean {
        const active = this._document.activeElement;
        return !active || active === this._document.body || !active.isConnected;
    }

    /** @hidden */
    private _focusIsInShellbar(): boolean {
        const active = this._document.activeElement;
        return !!active && this._shellbar.nativeElement.contains(active);
    }

    /** @hidden */
    private _handleOverflow(): void {
        if (this._shellbar) {
            this._resetOverflow();

            if (this._actions) {
                // Hide actions first, then context area items, then title
                if (this._actionsExceedShellbarWidth()) {
                    this._actions._handleOverflow(true);
                }
                const contextArea = this.firstContextArea();
                if (contextArea) {
                    contextArea.hideElementsIfNeeded();
                }
                if (this.branding) {
                    this.branding.hideTitleIfNeeded();
                }
                if (this._showMobileSearch && this._actionsExceedShellbarWidth()) {
                    if (this._searchSpaceRuleApplies) {
                        // No room for inline Search: present it as the replacement instead of closing it.
                        this._searchInlineSpace = 0;
                    } else {
                        this._closeMobileSearch();
                    }
                }
            }
        }
    }

    /** @hidden */
    private _resetOverflow(): void {
        if (this.branding) {
            this.branding.showTitle();
        }
        const contextArea = this.firstContextArea();
        if (contextArea) {
            contextArea.showElements();
        }
        if (this._actions) {
            this._actions._handleOverflow(this._currentSize === 's' && this.showSearchFieldOnSizeSmall);
        }
    }

    /** @hidden */
    private _normalizeBreakpoints(breakpoints: Breakpoints): NormalizedBreakpoint[] {
        const keys = Object.keys(breakpoints) as ShellbarSizes[];
        const normalizedBreakpoints: NormalizedBreakpoint[] = [];

        keys.forEach((key, index) => {
            const breakpoint: NormalizedBreakpoint = {
                size: key,
                min: breakpoints[key],
                max: keys[index + 1] ? breakpoints[keys[index + 1]] : Infinity
            };

            normalizedBreakpoints.push(breakpoint);
        });

        return normalizedBreakpoints;
    }

    /** @hidden */
    private _attachSearch(shouldFocus = false): void {
        if (this._searchPortalOutlet?.hasAttached()) {
            return;
        }

        this._actions?._detachSearch();
        this._searchPortalOutlet?.attach(this._searchPortal);

        if (shouldFocus) {
            this._searchComponent?.focus();
        }
    }

    /** @hidden */
    private _detachSearch(): void {
        if (!this._searchPortalOutlet?.hasAttached()) {
            this._actions?._attachSearch(this._searchPortal, this._searchComponent, this._currentSize);
            return;
        }

        this._searchPortalOutlet.detach();

        this._actions?._attachSearch(this._searchPortal, this._searchComponent, this._currentSize);
    }

    /** @hidden */
    private _setProductSwitchDensities(): void {
        this.productSwitches.forEach((productSwitch) => {
            productSwitch.contentDensity.set(ContentDensityMode.COZY);
        });
    }

    /**
     * Sets up resize observation for all elements with debouncing to prevent redundant calculations.
     * Merges all resize observables into a single debounced stream.
     * @hidden
     */
    private _setupResizeObservation(): void {
        const resizeObservables: ReturnType<ResizeObserverService['observe']>[] = [];

        // Observe shellbar size changes (handles window resize, container changes)
        resizeObservables.push(this._resizeObserverService.observe(this._shellbar.nativeElement));

        // Observe product group content changes (handles branding/title content growth)
        if (this._productGroup) {
            resizeObservables.push(this._resizeObserverService.observe(this._productGroup.nativeElement));
        }

        // Merge all resize observables and debounce to batch calculations
        // 16ms debounce (~1 frame at 60fps) batches rapid resize events without noticeable delay
        merge(...resizeObservables)
            .pipe(debounceTime(16), takeUntilDestroyed(this._destroyRef))
            .subscribe(() => {
                this._setCurrentBreakpoint();
            });
    }

    /**
     * Sets up resize observation for context area groups.
     * Observes each group and re-observes when the groups change.
     * @hidden
     */
    private _setupContextAreaObservation(): void {
        const contextArea = this.firstContextArea();
        if (!contextArea?.contextAreaGroups) {
            return;
        }

        // Observe each context area group with debouncing
        const observeGroups = (): void => {
            const groupObservables = contextArea.contextAreaGroups.map((groupRef) =>
                this._resizeObserverService.observe(groupRef.nativeElement)
            );

            // Merge and debounce context area group resize events
            if (groupObservables.length > 0) {
                merge(...groupObservables)
                    .pipe(debounceTime(16), takeUntilDestroyed(this._destroyRef))
                    .subscribe(() => {
                        this._setCurrentBreakpoint();
                    });
            }
        };

        // Initial observation
        observeGroups();

        // Re-observe when groups change (handles dynamic content changes)
        contextArea.contextAreaGroups.changes.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(() => {
            observeGroups();
        });
    }

    /**
     * Sets up MutationObserver to invalidate tabbable elements cache when DOM changes.
     * More efficient than time-based invalidation - only invalidates when structure actually changes.
     * @hidden
     */
    private _setupTabbableElementsCacheInvalidation(): void {
        // Create mutation observer to watch for DOM changes in the shellbar
        this._mutationObserver = new MutationObserver(() => {
            // Invalidate cache when DOM structure changes
            this._tabbableElementsCache = null;
        });

        // Observe childList changes (additions/removals) and attribute changes (disabled, hidden, tabindex, etc.)
        this._mutationObserver.observe(this._shellbar.nativeElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['disabled', 'hidden', 'tabindex', 'aria-hidden', 'aria-disabled']
        });

        // Clean up observer on component destroy
        this._destroyRef.onDestroy(() => {
            this._mutationObserver?.disconnect();
            this._mutationObserver = null;
        });
    }
}
