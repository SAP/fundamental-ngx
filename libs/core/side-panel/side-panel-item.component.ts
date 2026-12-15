import {
    booleanAttribute,
    Component,
    computed,
    contentChild,
    input,
    linkedSignal,
    ViewEncapsulation
} from '@angular/core';
import { FD_SIDE_PANEL_CONTENT } from './side-panel-content.directive';

let sidePanelItemId = 0;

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
export class SidePanelItemComponent {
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
     * Whether the attention dot is shown. Automatically clears after the item is activated
     * (after the panel's `attentionDotClearDelay`, 3 s by default).
     * Items with a `badge` show the dot too, without setting this input; the count clears with it.
     */
    readonly attentionDot = input(false, { transform: booleanAttribute });

    /**
     * Numeric badge value. 1–99 are shown as-is; 100 and above are shown as "9+".
     * Set to `null` (default) to hide the badge.
     */
    readonly badge = input<number | null>(null);

    /**
     * Indicator display state — writable `linkedSignal`. The dot (and the badge count, if any) is
     * shown when `attentionDot` is set or a `badge` is present, and re-appears whenever either
     * input changes (e.g. a new badge count). The parent clears it `attentionDotClearDelay` ms
     * after the item is activated, hiding both the dot and the count.
     */
    readonly showAttentionDot = linkedSignal(() => this.attentionDot() || this.badge() !== null);

    /** @hidden Formatted badge text: the value for 1–99, "9+" for ≥100; null when no badge. */
    readonly badgeDisplay = computed(() => {
        const val = this.badge();
        if (val === null) {
            return null;
        }
        return val >= 100 ? '9+' : String(val);
    });

    /** @hidden Captured content template, rendered by the parent while the item is active. */
    readonly content = contentChild(FD_SIDE_PANEL_CONTENT);
}
