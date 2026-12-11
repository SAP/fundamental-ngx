import { booleanAttribute, Component, contentChild, input, ViewEncapsulation } from '@angular/core';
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

    /** @hidden Captured content template, rendered by the parent while the item is active. */
    readonly content = contentChild(FD_SIDE_PANEL_CONTENT);
}
