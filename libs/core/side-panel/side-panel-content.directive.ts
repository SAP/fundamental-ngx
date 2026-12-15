import { Directive, InjectionToken, TemplateRef, inject } from '@angular/core';

/** Token for querying `SidePanelContentDirective` without a hard class reference. */
export const FD_SIDE_PANEL_CONTENT = new InjectionToken<SidePanelContentDirective>('FdSidePanelContent');

/**
 * Marks the content template of a side panel item (content group).
 *
 * The template is captured by the parent `fd-side-panel-item` and rendered in the
 * content panel only while its item is active. Deferring with a template means the
 * group content is not instantiated until the group is opened.
 *
 * ```html
 * <fd-side-panel-item icon="filter" label="Filter">
 *     <ng-template fdSidePanelContent>
 *         <!-- group content -->
 *     </ng-template>
 * </fd-side-panel-item>
 * ```
 */
@Directive({
    selector: '[fdSidePanelContent]',
    providers: [{ provide: FD_SIDE_PANEL_CONTENT, useExisting: SidePanelContentDirective }]
})
export class SidePanelContentDirective {
    /** Reference to the captured content template. */
    readonly templateRef = inject<TemplateRef<void>>(TemplateRef);
}
