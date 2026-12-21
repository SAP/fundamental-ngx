import { LiveAnnouncer } from '@angular/cdk/a11y';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
    afterNextRender,
    afterRenderEffect,
    booleanAttribute,
    Component,
    computed,
    contentChildren,
    DestroyRef,
    effect,
    ElementRef,
    inject,
    Injector,
    input,
    linkedSignal,
    model,
    NgZone,
    numberAttribute,
    signal,
    untracked,
    viewChild,
    viewChildren,
    ViewEncapsulation
} from '@angular/core';
import { ResponsiveBreakpoints, RtlService } from '@fundamental-ngx/cdk/utils';
import { ContentDensityObserver, contentDensityObserverProviders } from '@fundamental-ngx/core/content-density';
import { IconComponent } from '@fundamental-ngx/core/icon';
import {
    MenuAddonDirective,
    MenuComponent,
    MenuInteractiveComponent,
    MenuItemComponent,
    MenuTitleDirective,
    MenuTriggerDirective
} from '@fundamental-ngx/core/menu';
import { ResizeSplitterComponent } from '@fundamental-ngx/core/resize-splitter';
import { resolveTranslationSignal } from '@fundamental-ngx/i18n';
import { SidePanelBadgeAnimation, SidePanelItemComponent } from './side-panel-item.component';
import { labelsHiddenAfterScroll } from './side-panel-scroll';

/** Edge the side panel is anchored to. */
export type SidePanelSide = 'left' | 'right';

/**
 * A CSS length the side panel can resolve to pixels itself: `px`, `rem` or a percentage of the
 * panel's container (e.g. `'20rem'`, `'300px'`, `'90%'`). Other units (`em`, `vw`, …) are not supported.
 */
export type SidePanelSize = `${number}px` | `${number}rem` | `${number}%`;

/**
 * Default width of the content panel when it is open alongside the collapsed (4.25rem cozy)
 * action bar: total 20rem footprint − 4.25rem bar = 15.75rem.  Matches
 * `$fd-side-panel-content-panel-default-width` in the SCSS. Internal — not part of the public API.
 */
const CONTENT_PANEL_OPEN_DEFAULT_WIDTH: SidePanelSize = '15.75rem';

/** Whether the keyboard event target is a text-editing surface that owns caret/word shortcuts. */
function isEditableTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el || typeof el.tagName !== 'string') {
        return false;
    }
    return el.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** Fallback root font size (px) when `getComputedStyle` returns 0. */
const DEFAULT_ROOT_FONT_PX = 16;

/** Collapsed action bar inline-size (cozy). Matches $fd-side-panel-bar-width-cozy in SCSS. */
const COLLAPSED_BAR_WIDTH_COZY_REM = 4.25;
/** Collapsed action bar inline-size (compact). Matches $fd-side-panel-bar-width-compact in SCSS. */
const COLLAPSED_BAR_WIDTH_COMPACT_REM = 4.0;
/** Number of steps in the double-click width cycle (default → max → min → default). */
const WIDTH_CYCLE_STEPS = 3;
/** Mobile: at most one hide/show-labels decision per this many ms of main-content scrolling. */
const MOBILE_SCROLL_THROTTLE_MS = 100;
/** Mobile: scroll events this many ms after opening or closing the panel are layout shifts, not the user scrolling. */
const MOBILE_PANEL_TOGGLE_SETTLE_MS = 300;

/** Default delay (ms) before an activated item's attention indicator is cleared. */
const DEFAULT_ATTENTION_DOT_CLEAR_DELAY = 3000;
/** Largest delay `setTimeout` supports (2^31 - 1 ms); larger values overflow and fire immediately. */
const MAX_TIMEOUT_DELAY = 2_147_483_647;

/** Display mode of the side panel action bar. */
export type SidePanelMode = 'collapsed' | 'expanded';

/**
 * The Side Panel is a container anchored to an edge of the page. It is reached through a
 * vertical action bar — a `toolbar` wrapping a vertical `menubar` of `menuitem`s, one per content group.
 *
 * Supports collapsed (icons-only) and expanded (icons + labels) action bar modes, a
 * slide-in content panel, automatic overflow into a popover, and full keyboard navigation.
 *
 * ```html
 * <fd-side-panel side="right" [(activeItem)]="activeGroup">
 *     <fd-side-panel-item icon="filter" label="Filter">
 *         <ng-template fdSidePanelContent>...</ng-template>
 *     </fd-side-panel-item>
 *     <fd-side-panel-item icon="menu2" label="Layout">
 *         <ng-template fdSidePanelContent>...</ng-template>
 *     </fd-side-panel-item>
 * </fd-side-panel>
 * ```
 */
@Component({
    selector: 'fd-side-panel',
    templateUrl: './side-panel.component.html',
    styleUrl: './side-panel.component.scss',
    encapsulation: ViewEncapsulation.None,
    imports: [
        IconComponent,
        NgTemplateOutlet,
        MenuComponent,
        MenuItemComponent,
        MenuInteractiveComponent,
        MenuAddonDirective,
        MenuTitleDirective,
        MenuTriggerDirective,
        ResizeSplitterComponent
    ],
    providers: [contentDensityObserverProviders()],
    host: {
        '[class]': 'hostClasses()',
        '[style.--fd-side-panel-content-panel-width]': 'contentPanelWidthStyle()',
        '(keydown)': 'onHostKeydown($event)',
        '(keydown.escape)': 'onEscape($event)'
    }
})
export class SidePanelComponent {
    /** Edge the panel is anchored to. Defaults to `right`. */
    readonly side = input<SidePanelSide>('right');

    /**
     * Accessible label for the action menubar and the overflow menu.
     * Defaults to the i18n translation of "Side panel actions" when not provided.
     */
    readonly ariaLabel = input<string>();

    /**
     * Identifier of the currently active group, or `null` when none is active.
     * Two-way bindable; emits `activeItemChange` when it changes.
     */
    readonly activeItem = model<string | null>(null);

    /** Whether the content panel is open. Two-way bindable. */
    readonly open = model(false);

    /**
     * Width of the panel when the action bar is in expanded (icons + labels) mode with no open
     * content panel — e.g. `'20rem'` or `'300px'`. Also used as the "Reset to Default Width"
     * target in expanded-bar mode, and as the content panel width in single-action mode.
     *
     * When the content panel is open alongside the collapsed action bar (multi-action), its
     * default width is fixed at `15.75rem` (20rem total footprint − the 4.25rem bar) and is not
     * affected by this input.
     */
    readonly defaultWidth = input<SidePanelSize>('20rem');

    /**
     * Minimum width of the content panel (CSS value, e.g. `'15rem'`).
     * The user cannot resize the panel narrower than this.
     */
    readonly minWidth = input<SidePanelSize>('15rem');

    /**
     * Maximum width of the content panel (CSS value, e.g. `'90%'`).
     * The user cannot resize the panel wider than this.
     */
    readonly maxWidth = input<SidePanelSize>('90%');

    /** Whether the content panel can be resized by the user (drag / keyboard / width menu / double-click). */
    readonly resizable = input(false, { transform: booleanAttribute });

    /**
     * Enables the global `Shift`+`Cmd`/`Ctrl`+`P` shortcut that expands/collapses the action bar,
     * from anywhere on the page. Off by default because it is page-wide: enable it on **one** panel
     * per page. It is ignored while typing in editable fields and when another handler already
     * handled the event. Note that some browsers reserve this combination (e.g. a private window
     * in Firefox).
     */
    readonly toggleShortcut = input(false, { transform: booleanAttribute });

    /** Arrow-key resize step in px. */
    readonly resizeStep = input<number>(10);
    /** Shift/Page resize step in px. */
    readonly resizeLargeStep = input<number>(100);

    /**
     * Delay in milliseconds after an item is activated before its attention dot is cleared.
     * A `badge` count stays visible. Defaults to 3000 (3 seconds).
     * Negative values are treated as 0, values above the browser timer limit (about 24.8 days) are
     * capped to it, and non-numeric values fall back to the default.
     */
    readonly attentionDotClearDelay = input(DEFAULT_ATTENTION_DOT_CLEAR_DELAY, {
        transform: (value: unknown) => numberAttribute(value, DEFAULT_ATTENTION_DOT_CLEAR_DELAY)
    });

    /**
     * Display mode of the action bar.
     * - `'collapsed'` (default): icons-only, compact rail.
     * - `'expanded'`: 320px wide rail with labels beside each icon.
     * Two-way bindable; the nav arrow toggles this in multi-action mode.
     */
    readonly mode = model<SidePanelMode>('collapsed');

    /**
     * Forces the mobile layout: a horizontal tab bar at the bottom and the content full screen above it.
     * Ignores `side`, `mode` and `resizable`. The panel also switches to the mobile layout on its own
     * while its container is narrower than `mobileBreakpoint`; set this to keep it mobile at any width.
     */
    readonly mobile = input(false, { transform: booleanAttribute });

    /**
     * Container width in px below which the panel uses the mobile layout automatically. The container is
     * the side panel's parent element. Defaults to `600` (`ResponsiveBreakpoints.S` from
     * `@fundamental-ngx/cdk/utils`, the phone range). Set to `0` to disable the automatic switch.
     */
    readonly mobileBreakpoint = input<number, number | string>(ResponsiveBreakpoints.S, {
        transform: numberAttribute
    });

    /** @hidden Projected side panel items (content groups). */
    protected readonly items = contentChildren(SidePanelItemComponent);

    /**
     * @hidden Whether the mobile layout is rendered: forced by `mobile`, or the container is below
     * `mobileBreakpoint`. A width of 0 means "not measured yet" (before the first render, on the server
     * or with the container hidden) and keeps the desktop layout.
     */
    protected readonly isMobile = computed(() => {
        const width = this._containerWidth();
        return this.mobile() || (width > 0 && width < this.mobileBreakpoint());
    });

    /** @hidden Display mode actually rendered: `mode` is ignored (never written) in mobile, which is always collapsed. */
    protected readonly effectiveMode = computed<SidePanelMode>(() => (this.isMobile() ? 'collapsed' : this.mode()));

    /** @hidden */
    protected readonly hostClasses = computed(() => {
        const classes = [`fd-side-panel`, `fd-side-panel--${this.side()}`];
        if (this.isMobile()) {
            classes.push('fd-side-panel--mobile');
        }
        if (this.open()) {
            classes.push('fd-side-panel--open');
        }
        if (this.effectiveMode() === 'expanded') {
            classes.push('fd-side-panel--expanded');
        }
        if (this.isSingleAction()) {
            classes.push('fd-side-panel--single-action');
        }
        if (this.isMobile() && !this.isSingleAction() && !this.open() && this._mobileLabelsHidden()) {
            classes.push('fd-side-panel--labels-hidden');
        }
        return classes.join(' ');
    });

    /**
     * @hidden Mobile single item: the whole open header is one button that closes the panel,
     * with the chevron as plain decoration rather than a second focus stop.
     */
    protected readonly headerIsToggle = computed(() => this.isMobile() && this.isSingleAction());

    /** @hidden Icon for the navigation arrow toggle button. */
    protected readonly navArrowIcon = computed(() => {
        // Mobile is a bottom sheet: the bar trigger points up, the header close button points down.
        if (this.isMobile()) {
            return this.isNavArrowExpanded() ? 'navigation-down-arrow' : 'navigation-up-arrow';
        }
        const isRight = this.side() === 'right';
        const isRtl = this._isRtl();
        // isContentOnRight: content area is to the physical right of the panel bar.
        // right+LTR → content left (false) | right+RTL → content right (true)
        // left+LTR  → content right (true)  | left+RTL  → content left  (false)
        const isContentOnRight = isRight === isRtl;
        if (this.isNavArrowExpanded()) {
            return isContentOnRight ? 'navigation-left-arrow' : 'navigation-right-arrow';
        }
        return isContentOnRight ? 'slim-arrow-right' : 'slim-arrow-left';
    });

    /** @hidden Index of the roving-tabindex focus target; resets to the active item. */
    protected readonly focusedIndex = linkedSignal<number>(() => {
        const activeId = this.activeItem();
        const visible = this.visibleItemCount();
        const index = this.items().findIndex((item) => item.id() === activeId);
        return index > -1 && index < visible ? index : 0;
    });

    /** @hidden */
    protected readonly contentDensityObserver = inject(ContentDensityObserver);

    /** @hidden True when only one item is projected; changes the nav arrow behaviour. */
    protected readonly isSingleAction = computed(() => this.items().length === 1);

    /**
     * @hidden ARIA role for the wrapper around the menubar.
     * The APG recommends the toolbar pattern for grouping three or more controls (ARIA itself sets no
     * minimum), so fewer items fall back to `group`. Disabled items still count: they remain part of
     * the group.
     */
    protected readonly toolbarRole = computed(() => (this.items().length >= 3 ? 'toolbar' : 'group'));

    /** @hidden Orientation of the action bar: a horizontal tab bar in mobile, a vertical rail otherwise. */
    protected readonly barOrientation = computed<'horizontal' | 'vertical'>(() =>
        this.isMobile() ? 'horizontal' : 'vertical'
    );

    /** @hidden Mobile tab bar centres its tabs when they do not fill the bar. */
    protected readonly isListCentered = computed(() => this.isMobile() && this.items().length < 4);

    /**
     * @hidden Whether the nav arrow should render in its "expanded" state.
     * - Single-action: expanded = content panel open.
     * - Multi-action: expanded = icons+label mode active.
     */
    protected readonly isNavArrowExpanded = computed(() =>
        this.isSingleAction() ? this.open() : this.effectiveMode() === 'expanded'
    );

    /** @hidden Index of the action-container that currently shows a focus ring, or -1. */
    protected readonly focusedContainerIndex = signal(-1);

    /** @hidden Content template of the currently active group, rendered in the content panel body. */
    protected readonly activeGroupContent = computed(() => this._activeItem()?.content()?.templateRef);

    /** @hidden Label of the currently active group, used as the content panel's accessible name. */
    protected readonly activeGroupLabel = computed(() => this._activeItem()?.label() ?? '');

    /** @hidden Icon glyph of the currently active group, shown in the content panel header. */
    protected readonly activeGroupIcon = computed(() => this._activeItem()?.icon() ?? '');

    /** @hidden Tracks keyboard focus on the overflow toggle button — drives the is-focused container ring. */
    protected readonly overflowToggleFocused = signal(false);

    /** @hidden Preferred placement of the overflow menu relative to the action bar side. */
    protected readonly overflowPlacement = computed(() => {
        // In LTR, a right panel has content to its left; in RTL flex-end shifts the bar to
        // the physical left, so content is to its right.  Mirror the navArrowIcon logic.
        const isContentOnRight = (this.side() === 'right') === this._isRtl();
        return isContentOnRight ? 'right-end' : 'left-end';
    });

    /** @hidden Placement for the width context menu: always on the content-facing side. */
    protected readonly widthMenuPlacement = computed<'left' | 'right'>(() =>
        this.side() === 'right' ? 'left' : 'right'
    );

    /**
     * @hidden Extra CSS classes applied to the overflow menu body so its edge aligns with the
     * separator line between the action bar and the content area.
     * The trigger button sits centred inside the action-container row (0.75rem cozy / 1rem compact
     * padding on each side); `fd-menu` places the menu body relative to the button's edge, so the
     * body is inset from the separator by one padding unit. `transform: translateX` compensates.
     */
    protected readonly overflowMenuBodyClass = computed(() => {
        const side = this.side();
        const density = this.contentDensityObserver.isCompactSignal() ? 'compact' : 'cozy';
        return `fd-side-panel__overflow-menu-body fd-side-panel__overflow-menu-body--${side} fd-side-panel__overflow-menu-body--${density}`;
    });

    /** @hidden */
    protected readonly navArrowExpandLabel = resolveTranslationSignal('coreSidePanel.navArrowExpand');
    /** @hidden */
    protected readonly navArrowCollapseLabel = resolveTranslationSignal('coreSidePanel.navArrowCollapse');
    /** @hidden */
    protected readonly overflowShowMoreLabel = resolveTranslationSignal('coreSidePanel.overflowShowMore');
    /** @hidden */
    protected readonly overflowShowLessLabel = resolveTranslationSignal('coreSidePanel.overflowShowLess');
    /** @hidden */
    protected readonly closePanelLabel = resolveTranslationSignal('coreSidePanel.closePanel');
    /** @hidden */
    protected readonly closeLabel = resolveTranslationSignal('coreSidePanel.close');
    /** @hidden Accessible name of the side panel region landmark (host). */
    protected readonly sidePanelLabel = resolveTranslationSignal('coreSidePanel.sidePanelLabel');
    /** @hidden */
    protected readonly expandedAnnouncement = resolveTranslationSignal('coreSidePanel.expandedAnnouncement');
    /** @hidden */
    protected readonly collapsedAnnouncement = resolveTranslationSignal('coreSidePanel.collapsedAnnouncement');
    /** @hidden */
    protected readonly resizeExpandLabel = resolveTranslationSignal('coreSidePanel.resizeExpandToMax');
    /** @hidden */
    protected readonly resizeCollapseLabel = resolveTranslationSignal('coreSidePanel.resizeCollapseToMin');
    /** @hidden */
    protected readonly resizeResetLabel = resolveTranslationSignal('coreSidePanel.resizeResetToDefault');
    /** @hidden */
    protected readonly resizeSplitterLabel = resolveTranslationSignal('coreSidePanel.resizeSplitterLabel');
    /** @hidden Fallback accessible name for the action bar when ariaLabel is not provided. */
    protected readonly actionsLabel = resolveTranslationSignal('coreSidePanel.actionsLabel');
    /** @hidden Accessible name of the overflow toggle while an overflowed item has an attention dot. */
    protected readonly overflowAttentionLabel = computed(
        () => `${this.overflowShowMoreLabel()}, ${this._overflowAttentionText()}`
    );

    /**
     * @hidden Number of items that fit in the visible action bar without overflowing.
     * Computed from measured heights; returns the total item count when measurements are unavailable.
     */
    protected readonly visibleItemCount = computed(() => {
        const avail = this._availBarHeight();
        const navH = this._navContainerH();
        const itemH = this._itemContainerH();
        const gap = this._itemGapPx();
        const total = this.items().length;

        // The mobile tab bar scrolls horizontally instead of overflowing into a menu.
        if (this.isMobile()) {
            return total;
        }

        if (!itemH || !avail) {
            return total;
        }

        const maxFit = Math.floor((avail - navH) / (itemH + gap));

        if (maxFit >= total) {
            return total;
        }
        return Math.max(0, maxFit - 1);
    });

    /** @hidden Items that overflow the visible action bar area. */
    protected readonly overflowItems = computed(() => this.items().slice(this.visibleItemCount()));

    /** @hidden True when at least one overflow item has an active attention dot. */
    protected readonly hasOverflowAttentionDot = computed(() =>
        this.overflowItems().some((item) => item.showAttentionDot())
    );

    /**
     * @hidden Animation of the overflow toggle's dot. The toggle stands for several items, so it animates
     * when any overflowed item that renders a badge has `badgeAnimation` `'full'`. `'update'` only
     * animates counts, which the toggle does not show, so it counts as `'none'`. Derived from the items'
     * settings rather than from whether their dots are shown, so the class does not change while the
     * toggle's dot is leaving.
     */
    protected readonly overflowBadgeAnimation = computed<SidePanelBadgeAnimation>(() =>
        this.overflowItems().some((item) => item.hasBadge() && item.badgeAnimation() === 'full') ? 'full' : 'none'
    );

    /** @hidden Reference to the content panel element for bounds measurement. */
    protected readonly contentPanelRef = viewChild<ElementRef<HTMLElement>>('contentPanel');
    /** @hidden Reference to the width context menu (right-click / Shift+F10). */
    protected readonly widthMenu = viewChild<MenuComponent>('widthMenuEl');
    /** @hidden Measured px min bound for the current drag/menu action. */
    protected readonly resizeMinPx = signal(0);
    /**
     * @hidden Keyboard Home target (px). Undefined = fall back to resizeMinPx.
     * In expanded-bar mode the drag floor is the collapsed-bar width (68 px) so dragging
     * can truncate labels smoothly; but Home key should stop at the user's minWidth, not
     * the collapsed-bar width.
     */
    protected readonly resizeKeyboardHomePx = signal<number | undefined>(undefined);
    /** @hidden Measured px max bound for the current drag/menu action. */
    protected readonly resizeMaxPx = signal(Infinity);
    /** @hidden Measured px default bound for reset actions (Enter / menu / double-click). */
    protected readonly resizeDefaultPx = signal(0);
    /** @hidden Whether a drag is in progress (disables width transition). */
    protected readonly isResizing = signal(false);
    /** @hidden `grows` direction for the splitter, derived from the docked side. */
    protected readonly resizeGrows = computed<'start' | 'end'>(() => (this.side() === 'right' ? 'start' : 'end'));

    /** @hidden Splitter shown when the panel occupies resizable horizontal space. */
    protected readonly showSplitter = computed(
        () => !this.isMobile() && this.resizable() && (this.open() || this.mode() === 'expanded')
    );

    /** @hidden Live width in px for whichever element the splitter is currently sizing:
     *  the content panel when open, the expanded action bar otherwise.
     *  Reset to null on every open() or mode() transition so each mode starts from its own CSS default. */
    protected readonly contentPanelWidthPx = linkedSignal<{ open: boolean; mode: SidePanelMode }, number | null>({
        source: () => ({ open: this.open(), mode: this.mode() }),
        computation: () => null
    });
    /** @hidden CSS value for --fd-side-panel-content-panel-width. */
    protected readonly contentPanelWidthStyle = computed(() => {
        // Mobile sizes everything through class-based SCSS; the width variable is not emitted.
        if (this.isMobile()) {
            return null;
        }
        const px = this.contentPanelWidthPx();
        if (px !== null) {
            return `${px}px`;
        }
        // The same CSS variable drives two different elements depending on state:
        // - Expanded action bar (mode='expanded', no content panel): full 20rem footprint.
        // - Content panel alongside collapsed bar: CONTENT_PANEL_OPEN_DEFAULT_WIDTH.
        // Single-action hides the bar when open, so the content panel takes the full width.
        // These cases are mutually exclusive, so we select the right default here.
        return this.open() && !this.isSingleAction() ? CONTENT_PANEL_OPEN_DEFAULT_WIDTH : this.defaultWidth();
    });

    /** @hidden Appended to the overflow toggle's name while an overflowed item has an attention dot. */
    private readonly _overflowAttentionText = resolveTranslationSignal('coreSidePanel.overflowAttentionAriaLabel');

    /** @hidden Action menu item (`<li role="menuitem">`) elements, in projection order. */
    private readonly _actionOptions = viewChildren<ElementRef<HTMLLIElement>>('actionOption');

    /** @hidden Time until which scroll position changes are layout shifts from the panel opening or closing. */
    private _panelToggleSettlesAt = 0;

    private readonly _actionBar = viewChild<ElementRef<HTMLDivElement>>('actionBar');
    private readonly _mainContainer = viewChild<ElementRef<HTMLElement>>('mainContainer');
    private readonly _contentPanelClose = viewChild<ElementRef<HTMLButtonElement>>('contentPanelClose');
    private readonly _contentPanelHeader = viewChild<ElementRef<HTMLElement>>('contentPanelHeader');
    private readonly _navArrowRef = viewChild<ElementRef<HTMLButtonElement>>('navArrow');
    private readonly _overflowToggleRef = viewChild<ElementRef<HTMLButtonElement>>('overflowToggle');
    private readonly _overflowMenuRef = viewChild<MenuComponent>('overflowMenu');
    private readonly _destroyRef = inject(DestroyRef);
    private readonly _injector = inject(Injector);
    private readonly _liveAnnouncer = inject(LiveAnnouncer);
    private readonly _document = inject(DOCUMENT);
    private readonly _elementRef = inject(ElementRef);
    private readonly _ngZone = inject(NgZone);
    private readonly _availBarHeight = signal(0);
    private readonly _navContainerH = signal(0);
    private readonly _itemContainerH = signal(0);
    private readonly _itemGapPx = signal(0);
    /** @hidden Width of the panel's container; changes re-measure the percentage-based resize bounds. */
    private readonly _containerWidth = signal(0);

    private readonly _rtlService = inject(RtlService, { optional: true });
    private readonly _isRtl = computed(() => this._rtlService?.rtl() ?? false);

    /** @hidden Position in the default→max→min cycle driven by double-click. Reset per open() transition. */
    private readonly _widthCycle = linkedSignal<boolean, number>({
        source: () => this.open(),
        computation: () => 0
    });

    /**
     * @hidden Mobile: tab labels hidden after scrolling the main content down. Reset (labels shown)
     * whenever `mobile` turns on/off or the content panel opens or closes.
     */
    private readonly _mobileLabelsHidden = linkedSignal<{ mobile: boolean; open: boolean }, boolean>({
        source: () => ({ mobile: this.isMobile(), open: this.open() }),
        computation: () => false
    });

    /** @hidden The currently active item, or `undefined` when none is active. */
    private readonly _activeItem = computed(() => this.items().find((item) => item.id() === this.activeItem()));

    /** @hidden Index of the currently active item within `items()`, or `-1` when none is active. */
    private readonly _activeItemIndex = computed(() =>
        this.items().findIndex((item) => item.id() === this.activeItem())
    );

    /**
     * @hidden Guard against a stale keyup activating the first overflow item immediately
     * after the menu opens via Enter.  Enter on the `<button>` fires the native click
     * synchronously (opening the menu), then CDK moves focus to the first `<a>` via
     * requestAnimationFrame before the keyup fires.  MenuService's WCAG
     * activate-on-keyup handler then treats that keyup as a deliberate selection, closing
     * the menu immediately.  This flag causes `activateOverflowItem` to discard the first
     * call after an Enter-driven open.  It is also cleared by the cleanup effect below
     * when the menu closes without a selection (e.g. Escape).
     */
    private _ignoreNextOverflowActivation = false;

    /**
     * @hidden Records the overflow menu open state at the start of a pointer-down on the label
     * span.  CDK's outside-click handler fires in the capture phase of the subsequent click
     * event, closing the menu before Angular's bubble-phase (click) handler runs.  By
     * capturing the state here (pointerdown fires before the CDK click handler), we can skip
     * re-opening the menu when the user clicked "Show less".
     */
    private _overflowLabelWasOpenAtPointerDown = false;

    /** @hidden The open item and its indicator state as last seen, to tell a change from an activation. */
    private _openItemState: { item: SidePanelItemComponent; state: object | undefined } | null = null;

    constructor() {
        // Shift+Cmd/Ctrl+P is an opt-in, page-wide expand/collapse shortcut — it must work regardless
        // of where focus is, so it listens on the document. It is skipped for editable targets and
        // events another handler already consumed.
        effect((onCleanup) => {
            if (!this.toggleShortcut()) {
                return;
            }
            const onDocumentKeydown = (event: KeyboardEvent): void => {
                if (
                    event.shiftKey &&
                    (event.metaKey || event.ctrlKey) &&
                    event.code === 'KeyP' &&
                    !event.defaultPrevented &&
                    !isEditableTarget(event.target)
                ) {
                    event.preventDefault();
                    this.toggleNavArrow();
                }
            };
            this._document.addEventListener('keydown', onDocumentKeydown);
            onCleanup(() => this._document.removeEventListener('keydown', onDocumentKeydown));
        });

        // Opening or closing the panel resizes the scroll container (the bar leaves and re-enters the flow)
        // and the browser moves the scroll position; remember that so the scroll handler below ignores it.
        let wasOpen = untracked(() => this.open());
        effect(() => {
            const open = this.open();
            if (open !== wasOpen) {
                wasOpen = open;
                this._panelToggleSettlesAt = Date.now() + MOBILE_PANEL_TOGGLE_SETTLE_MS;
            }
        });

        // The active item was removed (e.g. the items changed): close the panel instead of leaving it open
        // with an empty header and body. Only an item that was there and is gone counts, so an `activeItem`
        // set before its item renders (e.g. items loaded later) is kept.
        let previousActive = untracked(() => ({ id: this.activeItem(), found: !!this._activeItem() }));
        effect(() => {
            const id = this.activeItem();
            const found = !!this._activeItem();
            const removed = id !== null && id === previousActive.id && previousActive.found && !found;
            previousActive = { id, found };
            if (removed) {
                untracked(() => {
                    this.open.set(false);
                    this.activeItem.set(null);
                });
            }
        });

        // Mobile (multiple items): scrolling the main content down hides the tab labels, scrolling up
        // or reaching the top shows them again. The first scroll event schedules
        // one decision MOBILE_SCROLL_THROTTLE_MS later from the position it captured; events in that
        // window are ignored. Runs outside Angular so scroll events don't trigger change detection;
        // the signal write schedules it when the decision changes something.
        effect((onCleanup) => {
            const mobile = this.isMobile();
            const singleAction = this.isSingleAction();
            const main = this._mainContainer()?.nativeElement;
            if (!mobile || singleAction || !main) {
                return;
            }
            let lastScrollTop = main.scrollTop;
            let pendingDecision: ReturnType<typeof setTimeout> | undefined;
            const onScroll = (): void => {
                if (pendingDecision !== undefined) {
                    return;
                }
                const scrollTop = main.scrollTop;
                const duringPanelToggle = Date.now() < this._panelToggleSettlesAt;
                const pinnedAtEnd =
                    scrollTop >= main.scrollHeight - main.clientHeight - 1 && main.scrollHeight > main.clientHeight;
                pendingDecision = setTimeout(() => {
                    pendingDecision = undefined;
                    if (duringPanelToggle) {
                        // Opening or closing the panel takes the main content out of the flow and back, so the
                        // browser moves its scroll position, not the user. Resync and keep the labels as they are.
                        lastScrollTop = main.scrollTop;
                        return;
                    }
                    const hidden = labelsHiddenAfterScroll(lastScrollTop, scrollTop, pinnedAtEnd);
                    lastScrollTop = scrollTop;
                    if (hidden !== null) {
                        this._mobileLabelsHidden.set(hidden);
                    }
                }, MOBILE_SCROLL_THROTTLE_MS);
            };
            this._ngZone.runOutsideAngular(() => main.addEventListener('scroll', onScroll, { passive: true }));
            onCleanup(() => {
                main.removeEventListener('scroll', onScroll);
                clearTimeout(pendingDecision);
            });
        });

        // Restart the clear countdown when the indicator inputs of the open item change (e.g. a new count
        // arrives), so the dot that re-appears clears again. Activating or closing an item does not go
        // through here: only a change of an item that stays open does.
        effect(() => {
            const item = this._activeItem();
            const open = this.open();
            const state = item?.indicatorState();
            const previous = this._openItemState;
            this._openItemState = item && open ? { item, state } : null;
            if (item && previous && previous.item === item && previous.state !== state) {
                untracked(() => this._scheduleAttentionDotClear(item));
            }
        });

        // When the overflow menu closes without an item being selected (e.g. Escape or
        // outside click) clear the stale-keyup guard so subsequent Enter presses work.
        effect(() => {
            const menu = this._overflowMenuRef();
            if (menu && !menu.isOpen()) {
                this._ignoreNextOverflowActivation = false;
            }
        });

        // Seed and refresh the resize bounds + current width while the splitter is shown. This is a
        // layout read, so it runs in the `read` phase after the DOM is up to date (and never during
        // SSR). It re-runs only when something that affects the bounds changes — the splitter
        // appearing, the size inputs, the density, the open/mode state or the container width — not
        // on every keyboard resize step.
        afterRenderEffect({
            read: () => {
                if (this.isMobile() || !this.showSplitter()) {
                    return;
                }
                this._containerWidth();
                this.minWidth();
                this.maxWidth();
                this.defaultWidth();
                this.mode();
                this.isSingleAction();
                this.contentDensityObserver.isCompactSignal();
                // When the content panel is expected, wait for its element so measureBounds reads the
                // content panel, not the action bar.
                if (this.open() && !this.contentPanelRef()) {
                    return;
                }
                untracked(() => this.measureBounds());
            }
        });

        // Measure the action bar for overflow whenever the projected items (or density) change, so
        // items arriving later — async data, single → multi — are accounted for.
        afterRenderEffect({
            read: () => {
                const mobile = this.isMobile();
                const bar = this._actionBar()?.nativeElement;
                this.items();
                this.contentDensityObserver.isCompactSignal();
                if (mobile) {
                    return;
                }
                if (bar) {
                    untracked(() => this._measureActionBar(bar));
                }
            }
        });

        // Re-measure the action bar when its own size changes.
        afterRenderEffect({
            read: (onCleanup) => {
                const mobile = this.isMobile();
                const bar = this._actionBar()?.nativeElement;
                if (mobile || !bar || typeof ResizeObserver === 'undefined') {
                    return;
                }
                const observer = new ResizeObserver(() => this._measureActionBar(bar));
                observer.observe(bar);
                onCleanup(() => observer.disconnect());
            }
        });

        // Track the container width: it drives the automatic mobile layout and keeps the percentage-based
        // resize bounds fresh. Read once up front so a narrow container is mobile before the observer's
        // first (asynchronous) callback. Browser only: afterNextRender does not run on the server.
        afterNextRender(() => {
            const container = this._elementRef.nativeElement.parentElement;
            if (!container) {
                return;
            }
            this._containerWidth.set(container.clientWidth);
            if (typeof ResizeObserver === 'undefined') {
                return;
            }
            const observer = new ResizeObserver(() => this._containerWidth.set(container.clientWidth));
            observer.observe(container);
            this._destroyRef.onDestroy(() => observer.disconnect());
        });
    }

    /**
     * @hidden Handle nav arrow click.
     * - Multi-action: toggles `mode` between `'collapsed'` and `'expanded'`.
     *   Expanding closes the content panel and clears the active item (nothing is active while the
     *   labelled bar is shown); collapsing does not restore it.
     * - Single-action: toggles `open` and sets `activeItem` to the single item (or clears it).
     */
    protected toggleNavArrow(): void {
        // Only the single-action mobile bar renders a nav arrow; in multi-action `mode` must stay untouched.
        if (this.isMobile() && !this.isSingleAction()) {
            return;
        }
        if (this.isSingleAction()) {
            const item = this.items()[0];
            if (!item || item.disabled()) {
                return;
            }
            const newOpen = !this.open();
            this.open.set(newOpen);
            this.activeItem.set(newOpen ? item.id() : null);
            if (newOpen) {
                // Opening hides the action bar (display:none), so the nav arrow would lose
                // focus to <body> — moving it off the host and breaking Esc. Move focus into
                // the content panel (its close button, or the whole header in mobile) so keyboard
                // handling stays in the panel.
                afterNextRender(() => this._focusOpenPanelEntry(), { injector: this._injector });
            } else {
                // Focus returns to the action bar nav arrow after the panel closes.
                // Waiting for the next render lets the CSS display:none on the action bar clear.
                afterNextRender(() => this._navArrowRef()?.nativeElement.focus(), { injector: this._injector });
            }
        } else {
            if (this.mode() === 'collapsed') {
                this.open.set(false);
                this.activeItem.set(null);
                this.mode.set('expanded');
            } else {
                this._collapseExpandedBar();
            }
        }
        this._liveAnnouncer.announce(
            this.isNavArrowExpanded() ? this.expandedAnnouncement() : this.collapsedAnnouncement()
        );
    }

    /** @hidden Activate (or toggle off) the group behind an action button. */
    protected activate(item: SidePanelItemComponent, index: number): void {
        if (item.disabled()) {
            return;
        }
        this._focusItem(index);
        this._setActiveItem(item.id());
        this._scheduleAttentionDotClear(item);
        if (this.isMobile() && this.open()) {
            // The content fills the screen: move focus to its close button; closing returns it to this tab.
            afterNextRender(() => this._focusOpenPanelEntry(), { injector: this._injector });
        }
    }

    /** @hidden Mobile single item: Enter/Space on the focused header closes the panel like a button. */
    protected onHeaderKeydown(event: KeyboardEvent): void {
        if (
            !this.headerIsToggle() ||
            event.target !== event.currentTarget ||
            (event.key !== 'Enter' && event.key !== ' ')
        ) {
            return;
        }
        event.preventDefault();
        this.toggleNavArrow();
    }

    /** @hidden Header click in mobile single-item mode closes the panel. */
    protected onHeaderClick(): void {
        if (this.headerIsToggle()) {
            this.toggleNavArrow();
        }
    }

    /** @hidden Close the content panel and return focus to the item's action button (or overflow toggle). */
    protected closeContentPanel(): void {
        const index = this._activeItemIndex();
        this.open.set(false);
        this.activeItem.set(null);
        this._focusItemTrigger(index);
    }

    /** @hidden Shift+Tab on the close button returns focus to the active item's tab (or the overflow toggle). */
    protected onCloseKeydown(event: KeyboardEvent): void {
        if (event.key !== 'Tab' || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }
        const index = this._activeItemIndex();
        if (index > -1) {
            event.preventDefault();
            this._focusItemTrigger(index);
        }
    }

    /** @hidden Track focus for the full-row focus ring. */
    protected onActionFocus(index: number): void {
        this.focusedContainerIndex.set(index);
    }

    /** @hidden Clear the full-row focus ring on blur. */
    protected onActionBlur(): void {
        this.focusedContainerIndex.set(-1);
    }

    /** @hidden Roving-tabindex navigation across the action bar (vertical on desktop, horizontal in mobile). */
    protected onKeydown(event: KeyboardEvent): void {
        if (this.isSingleAction()) {
            return;
        }
        // Tabs pattern: Tab from the action bar moves into the open content panel (its close button),
        // regardless of where the bar sits in the DOM.
        if (
            event.key === 'Tab' &&
            !event.shiftKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            this.open()
        ) {
            const close = this._contentPanelClose()?.nativeElement;
            if (close) {
                event.preventDefault();
                close.focus();
            }
            return;
        }
        const visible = this.visibleItemCount();
        if (visible === 0) {
            return;
        }
        const hasOverflow = this.overflowItems().length > 0;

        // Derive current slot from DOM focus so stale focusedIndex() (reset by ResizeObserver)
        // never causes navigation to jump back to item 0 mid-sequence.
        const options = this._actionOptions();
        const activeElement = this._document.activeElement;
        const domFocusedIndex = options.findIndex((o) => o.nativeElement === activeElement);
        const currentSlot =
            hasOverflow && activeElement === this._overflowToggleRef()?.nativeElement
                ? visible
                : domFocusedIndex >= 0
                  ? domFocusedIndex
                  : this.focusedIndex();

        // Desktop navigates the vertical bar with Up/Down; the mobile bottom tab bar is horizontal,
        // so Left/Right take over (mirrored in RTL) and Up/Down fall through untouched.
        const isMobile = this.isMobile();
        // Any Arrow key with Ctrl/Cmd/Alt is left to the host focus-jump shortcut and browser back/forward.
        if (isMobile && (event.ctrlKey || event.metaKey || event.altKey) && event.key.startsWith('Arrow')) {
            return;
        }
        const isRtl = this._isRtl();
        const nextKey = isMobile ? (isRtl ? 'ArrowLeft' : 'ArrowRight') : 'ArrowDown';
        const prevKey = isMobile ? (isRtl ? 'ArrowRight' : 'ArrowLeft') : 'ArrowUp';

        let nextIndex: number;
        switch (event.key) {
            case nextKey:
                nextIndex = this._nextNavSlot(currentSlot, 1);
                break;
            case prevKey:
                nextIndex = this._nextNavSlot(currentSlot, -1);
                break;
            case 'Home':
                nextIndex = 0;
                break;
            case 'End':
                // Land on the overflow toggle (last slot) when it exists.
                nextIndex = visible + (hasOverflow ? 1 : 0) - 1;
                break;
            case 'Enter':
            case ' ':
                // Options are <li>, not native buttons, so activate them explicitly.
                if (currentSlot < visible) {
                    event.preventDefault();
                    this.activate(this.items()[currentSlot], currentSlot);
                } else if (event.key === 'Enter' && !event.repeat) {
                    // Enter on the overflow <button> fires the native click synchronously on
                    // keydown.  The menu opens; CDK then moves focus to the first item via
                    // requestAnimationFrame — before the keyup fires.  MenuService's
                    // WCAG activate-on-keyup handler then treats that keyup as a deliberate
                    // selection, immediately closing the menu.
                    // Guard the next activateOverflowItem call to discard the stale keyup.
                    this._ignoreNextOverflowActivation = true;
                }
                return;
            default:
                return;
        }
        event.preventDefault();
        this._focusSlot(nextIndex);
    }

    /**
     * @hidden Host-level focus navigation (requires focus inside the panel):
     * `F6` / `Shift`+`F6` / `Cmd`/`Ctrl`+`Arrow` move focus between the action bar and the
     * open content panel (multi-action only — in single-action the bar is hidden while open).
     * `Cmd`/`Ctrl`+`Arrow` is left alone for editable fields and the main slot, where it is
     * caret/word navigation. The opt-in global `Shift`+`Cmd`/`Ctrl`+`P` expand/collapse shortcut
     * (`toggleShortcut`) is handled by a document listener set up in the constructor.
     */
    protected onHostKeydown(event: KeyboardEvent): void {
        const isF6 = event.key === 'F6';
        const isModArrow =
            (event.metaKey || event.ctrlKey) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight');
        if (this.isSingleAction() || !this.open() || (!isF6 && !isModArrow) || event.defaultPrevented) {
            return;
        }
        const target = event.target as Node | null;
        if (isModArrow && (isEditableTarget(target) || this._mainContainer()?.nativeElement.contains(target))) {
            return;
        }
        const panel = this.contentPanelRef()?.nativeElement;
        if (!panel) {
            return;
        }
        event.preventDefault();
        if (panel.contains(this._document.activeElement)) {
            // Move focus back to the active option (or the overflow toggle when it's hidden).
            const index = this._activeItemIndex();
            if (index > -1 && index >= this.visibleItemCount()) {
                this._overflowToggleRef()?.nativeElement.focus();
            } else if (index > -1) {
                this._focusItem(index);
            } else {
                this._navArrowRef()?.nativeElement.focus();
            }
        } else {
            panel.focus();
        }
    }

    /**
     * @hidden Activate the group behind an overflow menu item.
     * Closes the overflow menu and — when focusing the item's `<li>` would be wrong (it is
     * hidden while overflowed) — leaves focus to be restored by the menu's restoreFocusOnClose.
     */
    protected activateOverflowItem(item: SidePanelItemComponent): void {
        if (item.disabled()) {
            return;
        }
        if (this._ignoreNextOverflowActivation) {
            this._ignoreNextOverflowActivation = false;
            return;
        }
        this._setActiveItem(item.id());
        this._overflowMenuRef()?.close();
        this._scheduleAttentionDotClear(item);
    }

    /** @hidden Records the overflow menu open state before CDK's capture-phase click handler fires. */
    protected onOverflowLabelPointerDown(): void {
        this._overflowLabelWasOpenAtPointerDown = this._overflowMenuRef()?.isOpen() ?? false;
    }

    /**
     * @hidden Toggles the overflow menu via the trigger button.
     * Skips re-opening when the menu was open at pointer-down: CDK's capture-phase click
     * handler already closed it, so calling click() here would reopen it accidentally.
     */
    protected onOverflowLabelClick(): void {
        if (!this._overflowLabelWasOpenAtPointerDown) {
            this._overflowToggleRef()?.nativeElement.click();
        }
    }

    /** @hidden Escape key handler (host-level): close content panel when open, or collapse expanded mode. */
    protected onEscape(event: Event): void {
        // Escape that already dismissed something inside (combobox list, popover, …) is not ours.
        if (event.defaultPrevented) {
            return;
        }
        if (this.open()) {
            event.preventDefault();
            if (this.isSingleAction()) {
                this.toggleNavArrow();
            } else {
                this.closeContentPanel();
            }
        } else if (this.effectiveMode() === 'expanded') {
            event.preventDefault();
            this._collapseExpandedBar();
        }
    }

    /**
     * @hidden Measure the resize bounds against the panel's container and seed the live width.
     * The resized element is the content panel when open, or the expanded action bar otherwise.
     * `minWidth`/`maxWidth`/`defaultWidth` are resolved here (percentages against the container)
     * so the panel can grow to nearly the full container width (e.g. `maxWidth="90%"`).
     */
    protected measureBounds(): void {
        const target = this.contentPanelRef()?.nativeElement ?? this._actionBar()?.nativeElement;
        if (!target) {
            return;
        }
        const host = this._elementRef.nativeElement as HTMLElement;
        const container = host.parentElement ?? host;
        const containerWidth = container.clientWidth || host.clientWidth;
        const rootFontPx =
            parseFloat(this._document.defaultView?.getComputedStyle(this._document.documentElement).fontSize ?? '') ||
            DEFAULT_ROOT_FONT_PX;
        const resolve = (value: string | undefined): number | undefined => {
            const v = (value ?? '').trim();
            const n = parseFloat(v);
            if (!Number.isFinite(n)) {
                return undefined;
            }
            if (v.endsWith('%')) {
                return (n / 100) * containerWidth;
            }
            if (v.endsWith('rem')) {
                return n * rootFontPx;
            }
            // `px` — the only other unit `SidePanelSize` allows.
            return v.endsWith('px') ? n : undefined;
        };
        // Content panel open → honour the user-configured minWidth.
        // Expanded bar mode → use the natural collapsed-bar width as minimum so the
        // label can truncate smoothly all the way to icon-only width before collapsing.
        const isCompact = this.contentDensityObserver.isCompactSignal();
        const collapsedBarWidthPx =
            (isCompact ? COLLAPSED_BAR_WIDTH_COMPACT_REM : COLLAPSED_BAR_WIDTH_COZY_REM) * rootFontPx;
        const userMinPx = resolve(this.minWidth()) ?? 0;
        this.resizeMinPx.set(this.open() ? userMinPx : collapsedBarWidthPx);
        // Keyboard Home targets the user's minWidth, not the drag floor (collapsed-bar width).
        // Passing `undefined` lets the directive fall back to `min` — same thing for the content panel
        // case where both values are already the user's minWidth.
        this.resizeKeyboardHomePx.set(this.open() ? undefined : userMinPx || undefined);
        this.resizeMaxPx.set(resolve(this.maxWidth()) ?? Infinity);
        // When the content panel is open alongside the collapsed bar, its own default is
        // CONTENT_PANEL_OPEN_DEFAULT_WIDTH (= 20rem total − 4.25rem bar). In single-action the
        // bar hides when open, so the full defaultWidth() applies. In expanded-bar mode
        // (open=false) the full defaultWidth() also applies. Use the same value for both
        // "Reset to default" and the initial width seed so they stay consistent.
        const initialStyle =
            this.open() && !this.isSingleAction() ? CONTENT_PANEL_OPEN_DEFAULT_WIDTH : this.defaultWidth();
        const defaultPx = resolve(initialStyle) ?? target.offsetWidth;
        this.resizeDefaultPx.set(defaultPx);
        if (this.contentPanelWidthPx() === null) {
            // Use the CSS-string default rather than offsetWidth: Angular effects run before
            // the browser reflows, so offsetWidth can still reflect the old layout.
            this.contentPanelWidthPx.set(defaultPx);
        }
    }

    /**
     * @hidden Splitter drag started: flag resizing. Bounds are not re-measured here — the splitter
     * also emits `resizeStart` for every keyboard step, and the bounds are kept fresh by the
     * `afterRenderEffect` in the constructor (splitter shown, inputs, density, container resize).
     */
    protected onResizeStart(): void {
        this.isResizing.set(true);
    }

    /** @hidden Splitter drag ended: clear the resizing flag. */
    protected onResizeEnd(): void {
        this.isResizing.set(false);
    }

    /** @hidden Open the width menu (right-click / keyboard). Measures bounds first. */
    protected openWidthMenu(event: Event): void {
        event.preventDefault();
        this.measureBounds();
        this.widthMenu()?.open();
    }

    /** @hidden Shift+F10 / ContextMenu key on the focused bar. */
    protected onSplitterKeydown(event: KeyboardEvent): void {
        const isMenuKey = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
        if (isMenuKey) {
            this.openWidthMenu(event);
        }
    }

    /** @hidden Set width to the measured max bound. Bounds are fresh (openWidthMenu measured on open). */
    protected setWidthToMax(): void {
        this.contentPanelWidthPx.set(this._resolveMaxPx());
        this.widthMenu()?.close();
    }

    /** @hidden Set width to the measured min bound. */
    protected setWidthToMin(): void {
        this.contentPanelWidthPx.set(this.resizeMinPx());
        this.widthMenu()?.close();
    }

    /** @hidden Revert to the configured default width string. */
    protected resetWidthToDefault(): void {
        this.measureBounds();
        this.contentPanelWidthPx.set(this.resizeDefaultPx());
        this.widthMenu()?.close();
    }

    /** @hidden Double-click the splitter: cycle content width default → max → min → default. */
    protected cycleWidth(): void {
        this.measureBounds();
        const next = (this._widthCycle() + 1) % WIDTH_CYCLE_STEPS;
        this._widthCycle.set(next);
        if (next === 1) {
            this.contentPanelWidthPx.set(this._resolveMaxPx());
        } else if (next === 2) {
            this.contentPanelWidthPx.set(this.resizeMinPx());
        } else {
            this.contentPanelWidthPx.set(this.resizeDefaultPx());
        }
    }

    /**
     * @hidden Resolve the effective max width in px.
     * When the measured max is finite (a concrete CSS value), use it directly.
     * When infinite (no `maxWidth` set), fall back to the content panel's current pixel width,
     * and ultimately to the last measured default so the button never throws.
     */
    private _resolveMaxPx(): number {
        const max = this.resizeMaxPx();
        return Number.isFinite(max)
            ? max
            : (this.contentPanelRef()?.nativeElement.offsetWidth ?? this.resizeDefaultPx());
    }

    /**
     * @hidden Toggle the active item: deactivates when its panel is already open, otherwise activates.
     * A stale `activeItem` with the panel closed counts as inactive, so clicking it re-opens the panel.
     */
    private _setActiveItem(id: string): void {
        const newActiveId = this.open() && this.activeItem() === id ? null : id;
        this.activeItem.set(newActiveId);
        this.open.set(newActiveId !== null);
        // Selecting an item while expanded collapses the action bar so the
        // content panel and the bar together occupy the same footprint as
        // the expanded bar.
        if (this.effectiveMode() === 'expanded' && newActiveId !== null) {
            this.mode.set('collapsed');
        }
    }

    /** @hidden Collapse the expanded bar. */
    private _collapseExpandedBar(): void {
        this.mode.set('collapsed');
    }

    /** @hidden Read the action bar's geometry used to work out how many items fit before overflowing. */
    private _measureActionBar(bar: HTMLElement): void {
        const view = this._document.defaultView;
        const style = view?.getComputedStyle(bar);
        const paddingBlockStart = parseFloat(style?.paddingBlockStart ?? '') || 0;
        const barGap = parseFloat(style?.gap ?? '') || 0;
        this._availBarHeight.set(bar.clientHeight - paddingBlockStart);

        // The nav arrow sits outside the toolbar; the space it consumes before the
        // item list is its own height plus the action-bar gap that follows it.
        const navContainer = bar.querySelector<HTMLElement>('.fd-side-panel__nav-container');
        this._navContainerH.set((navContainer?.offsetHeight ?? 0) + barGap);

        // Item stride is driven by the menubar's own gap and first item height.
        const list = bar.querySelector<HTMLElement>('.fd-side-panel__list');
        this._itemGapPx.set(list ? parseFloat(view?.getComputedStyle(list).gap ?? '') || 0 : 0);

        const firstItemContainer = list?.querySelector<HTMLElement>('.fd-side-panel__action-container');
        this._itemContainerH.set(firstItemContainer?.offsetHeight ?? 0);
    }

    /**
     * @hidden Find the next keyboard-navigable slot, including the overflow toggle.
     * Slot indices 0..(visibleItemCount-1) are action buttons; slot `visibleItemCount` is the toggle.
     * Disabled items are included — per ARIA menuitem spec they must be focusable via keyboard.
     */
    private _nextNavSlot(current: number, step: number): number {
        const visible = this.visibleItemCount();
        const hasOverflow = this.overflowItems().length > 0;
        const navCount = visible + (hasOverflow ? 1 : 0);
        return (current + step + navCount) % navCount;
    }

    /** @hidden Focus the first stop of the open content panel: its header in mobile single-item mode, else the close button. */
    private _focusOpenPanelEntry(): void {
        const target = this.headerIsToggle()
            ? this._contentPanelHeader()?.nativeElement
            : this._contentPanelClose()?.nativeElement;
        target?.focus();
    }

    /** @hidden Focus the bar control for the item at `index` — its tab, or the overflow toggle when it is hidden. */
    private _focusItemTrigger(index: number): void {
        if (index < 0) {
            return;
        }
        if (index >= this.visibleItemCount()) {
            this._overflowToggleRef()?.nativeElement.focus();
        } else {
            this._focusItem(index);
        }
    }

    /** @hidden Move roving focus to the given index. */
    private _focusItem(index: number): void {
        this.focusedIndex.set(index);
        this._actionOptions()[index]?.nativeElement.focus();
    }

    /**
     * @hidden Focus either an action button (index < visibleItemCount) or the overflow toggle
     * (index === visibleItemCount). Does not update focusedIndex when focusing the toggle, so
     * the roving-tabindex target among action buttons is preserved.
     */
    private _focusSlot(index: number): void {
        if (index === this.visibleItemCount()) {
            this._overflowToggleRef()?.nativeElement.focus();
        } else {
            this._focusItem(index);
        }
    }

    /**
     * @hidden Schedule clearing the item's attention dot once `attentionDotClearDelay` elapses.
     * Only when the item was opened: closing an already active item does not count as "seen".
     */
    private _scheduleAttentionDotClear(item: SidePanelItemComponent): void {
        if (this.activeItem() !== item.id()) {
            return;
        }
        item.scheduleAttentionClear(Math.min(Math.max(0, this.attentionDotClearDelay()), MAX_TIMEOUT_DELAY));
    }
}
