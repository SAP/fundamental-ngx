import {
    booleanAttribute,
    Component,
    computed,
    contentChild,
    DestroyRef,
    inject,
    input,
    linkedSignal,
    OnChanges,
    signal,
    SimpleChanges,
    untracked,
    ViewEncapsulation
} from '@angular/core';
import { resolveTranslationSignal } from '@fundamental-ngx/i18n';
import { FD_SIDE_PANEL_CONTENT } from './side-panel-content.directive';

let sidePanelItemId = 0;

/**
 * Animation of a side panel item's attention dot and count. Mirrors `sap.m.BadgeAnimationType`:
 * - `'full'` (default): animates the dot appearing and disappearing, and the count appearing,
 *   changing and disappearing.
 * - `'update'`: animates count changes only.
 * - `'none'`: no animation.
 *
 * Animations are always off while the user prefers reduced motion.
 */
export type SidePanelBadgeAnimation = 'full' | 'update' | 'none';

/** A badge value as a valid count (a finite number of at least 1), or null. */
function normalizeBadge(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? value : null;
}

/**
 * A single side panel item — one content group reachable from the action bar.
 *
 * Each item contributes one action button to the vertical action bar (rendered by the
 * parent `fd-side-panel`) and carries the group's content template, projected via
 * `*fdSidePanelContent`. The parent activates this item's content panel when the button is clicked.
 *
 * ```html
 * <fd-side-panel-item icon="filter" label="Filter">
 *     <ng-template fdSidePanelContent>...</ng-template>
 * </fd-side-panel-item>
 * ```
 */
@Component({
    selector: 'fd-side-panel-item',
    template: '',
    encapsulation: ViewEncapsulation.None
})
export class SidePanelItemComponent implements OnChanges {
    /**
     * Stable identifier for the group. Used as the value of the parent's `activeItem`.
     * A sequential default is provided when none is set.
     */
    readonly id = input(`fd-side-panel-item-${++sidePanelItemId}`);

    /** Icon name (glyph) shown on the action button. The collapsed action bar is icon-only, so it is required. */
    readonly icon = input.required<string>();

    /** Group name. Shown as the tooltip and used as the action button's accessible name and menu title. */
    readonly label = input.required<string>();

    /** Whether the item is disabled. Disabled items cannot be activated. */
    readonly disabled = input(false, { transform: booleanAttribute });

    /**
     * Whether the item shows the red attention dot.
     * - Not set (`null`, default): the dot is shown while the item has a valid `badge`.
     * - `true`: the dot is shown, with or without a `badge`.
     * - `false`: no dot. A `badge` count is still shown, without the dot.
     *
     * The dot clears automatically after the item is activated (after the panel's
     * `attentionDotClearDelay`, 3 s by default), and is shown again whenever `attentionDot` or `badge` changes.
     * If the item is open when that happens, the countdown starts again and the dot clears once the delay
     * has passed. Closing an open item does not start a countdown.
     */
    readonly attentionDot = input<boolean | null, boolean | string | null | undefined>(null, {
        transform: (value) => (value === null || value === undefined ? null : booleanAttribute(value))
    });

    /**
     * Numeric badge value, shown as a count next to the attention dot. In the action bar, 1–99 are shown
     * as-is and 100 and above as "9+"; the overflow menu shows the value unchanged, e.g. "(150)".
     * Set to `null` (default) to hide the count. The count stays visible after the item is activated;
     * only the attention dot clears. Values below 1 (`0`, negatives) and `NaN` hide the count as well.
     */
    readonly badge = input<number | null>(null);

    /** Animation of the attention dot and the count. Defaults to `'full'`. */
    readonly badgeAnimation = input<SidePanelBadgeAnimation>('full');

    /**
     * Whether the attention dot is currently shown.
     * It is shown when `attentionDot` is `true`, or when it is not set and a valid `badge` is present.
     * It re-appears whenever either input changes (e.g. a new badge count). The parent panel clears it
     * `attentionDotClearDelay` ms after the item is activated. The badge count is not affected.
     */
    readonly showAttentionDot = computed(() => this._showAttention());

    /** @hidden Formatted badge text: the value for 1–99, "9+" for ≥100; null when there is no valid badge. */
    readonly badgeDisplay = computed(() => {
        const count = this._validBadge();
        return count === null ? null : count >= 100 ? '9+' : String(count);
    });

    /** @hidden Unformatted badge text, shown in the overflow menu; null when there is no valid badge. */
    readonly badgeValue = computed(() => {
        const count = this._validBadge();
        return count === null ? null : String(count);
    });

    /** @hidden Whether the item renders a badge at all: a dot that is (or was) shown, a count, or both. */
    readonly hasBadge = computed(() => this._dotEnabled() || this._validBadge() !== null);

    /**
     * @hidden Restarts the count's update animation: alternates between two identical CSS animations each
     * time the shown count changes. `null` until the first change after the count appeared.
     */
    readonly badgeCountUpdate = computed(() => {
        const updates = this._badgeCountUpdates();
        if (updates === 0) {
            return null;
        }
        return updates % 2 ? 'odd' : 'even';
    });

    /**
     * @hidden Accessible name of the action button, e.g. "Sort, 5 items, New items added": the label, the
     * count as shown in the action bar ("9+ items" for 100 and above, so screen reader and sighted users get the
     * same value) while a badge is set, and "New items added" while the dot is shown. Joined like the
     * separately translated parts of UI5's IconTabBar badge name. Needed because the visual dot and count are
     * `aria-hidden`. Also the item's tooltip.
     */
    readonly accessibleLabel = computed(() =>
        this._joinLabel(
            this.badgeDisplay() === '1' ? this._countSingularLabel() : this._barCountPluralLabel(),
            this.badgeDisplay()
        )
    );

    /**
     * @hidden Accessible name of the item in the overflow menu. Like `accessibleLabel`, but with the count as
     * the menu shows it: the full value, e.g. "Tasks, 120 items", since the menu does not abbreviate it.
     */
    readonly overflowAccessibleLabel = computed(() =>
        this._joinLabel(
            this.badgeValue() === '1' ? this._countSingularLabel() : this._fullCountPluralLabel(),
            this.badgeValue()
        )
    );

    /** @hidden Captured content template, rendered by the parent while the item is active. */
    readonly content = contentChild(FD_SIDE_PANEL_CONTENT);

    /**
     * @hidden Changes identity whenever an indicator input changes (`attentionDot`, or the valid `badge`).
     * The parent uses it to restart the clear countdown of an open item, and the timer to detect staleness.
     */
    readonly indicatorState = computed(() => ({ dot: this.attentionDot(), badge: this._validBadge() }));

    /** @hidden The badge as a valid count, or null. Indicator state follows this, not the formatted text, so 100 → 120 is a change. */
    private readonly _validBadge = computed(() => normalizeBadge(this.badge()));

    /** @hidden Whether the inputs ask for the attention dot (before it is cleared by an activation). */
    private readonly _dotEnabled = computed(() => this.attentionDot() ?? this._validBadge() !== null);

    /**
     * @hidden Writable indicator state; resets whenever `attentionDot` or `badge` changes. Both inputs are
     * read directly: a new count (5 → 6) must show the dot again even though `_dotEnabled` stays `true`.
     */
    private readonly _showAttention = linkedSignal(() => {
        this.attentionDot();
        this._validBadge();
        return this._dotEnabled();
    });

    /**
     * @hidden Number of times the shown count changed since it appeared. Updated in `ngOnChanges`, which sees
     * every `badge` change, including ones while the count is not rendered (a lazy signal would miss those).
     */
    private readonly _badgeCountUpdates = signal(0);

    /** @hidden */
    private readonly _attentionAriaLabel = resolveTranslationSignal('coreSidePanel.itemAttentionAriaLabel');

    /** @hidden "1 item". */
    private readonly _countSingularLabel = resolveTranslationSignal('coreSidePanel.itemCountSingularAriaLabel');

    /** @hidden "{count} items" with the count as shown in the action bar ("9+" for 100 and above). */
    private readonly _barCountPluralLabel = resolveTranslationSignal(
        'coreSidePanel.itemCountPluralAriaLabel',
        computed(() => ({ count: this.badgeDisplay() ?? '' }))
    );

    /** @hidden "{count} items" with the full count, as shown in the overflow menu. */
    private readonly _fullCountPluralLabel = resolveTranslationSignal(
        'coreSidePanel.itemCountPluralAriaLabel',
        computed(() => ({ count: this.badgeValue() ?? '' }))
    );

    /** @hidden */
    private _clearTimer: ReturnType<typeof setTimeout> | null = null;

    /** @hidden */
    constructor() {
        inject(DestroyRef).onDestroy(() => this._cancelAttentionClear());
    }

    /** @hidden */
    ngOnChanges(changes: SimpleChanges): void {
        const change = changes['badge'];
        if (!change || change.firstChange) {
            return;
        }
        const previous = normalizeBadge(change.previousValue);
        const current = normalizeBadge(change.currentValue);
        if (previous === null || current === null) {
            // The count appeared or disappeared: its next change is the first update again.
            this._badgeCountUpdates.set(0);
        } else if (previous !== current) {
            this._badgeCountUpdates.update((updates) => updates + 1);
        }
    }

    /**
     * @hidden Hides the attention dot after `delay` ms. Restarts any pending countdown, and does nothing
     * when the indicator inputs changed in the meantime — a new count must stay visible.
     */
    scheduleAttentionClear(delay: number): void {
        this._cancelAttentionClear();
        if (!untracked(this._showAttention)) {
            return;
        }
        const state = untracked(this.indicatorState);
        this._clearTimer = setTimeout(() => {
            this._clearTimer = null;
            if (untracked(this.indicatorState) === state) {
                this._showAttention.set(false);
            }
        }, delay);
    }

    /** @hidden Joins the label, the count text (when `count` is set) and the attention text (while the dot is shown). */
    private _joinLabel(countLabel: string, count: string | null): string {
        const parts = [this.label()];
        if (count !== null) {
            parts.push(countLabel);
        }
        if (this.showAttentionDot()) {
            parts.push(this._attentionAriaLabel());
        }
        return parts.join(', ');
    }

    /** @hidden */
    private _cancelAttentionClear(): void {
        if (this._clearTimer !== null) {
            clearTimeout(this._clearTimer);
            this._clearTimer = null;
        }
    }
}
