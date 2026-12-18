import { Directive, inject, Input, TemplateRef } from '@angular/core';

/**
 * Context of the avatar group item details template.
 */
export interface AvatarGroupItemDetailsContext {
    /** The avatar group item whose details are rendered. */
    $implicit: AvatarGroupItemDirective;
    /**
     * Returns to the list of avatars.
     * Set only when the details are rendered in the overflow popover,
     * so a custom header can provide back navigation when `showItemDetailsHeader` is `false`.
     */
    back?: () => void;
}

/**
 * Avatar group item directive, used to provide a template for the avatar group item.
 */
@Directive({
    selector: '[fdAvatarGroupItem]',
    standalone: true
})
export class AvatarGroupItemDirective {
    /**
     * Text, which will be displayed when in overflow popover and activated
     * */
    @Input('fdAvatarGroupItemTitle')
    title: string;

    /**
     * If set to true, item will never be hidden in overflow popover
     * */
    @Input('fdAvatarGroupItemForceVisibility')
    forceVisibility = false;

    /** @hidden */
    _templateRef: TemplateRef<void> = inject(TemplateRef);

    /**
     * Template for the details of the avatar group item.
     * This template is used to render additional information in the item popover and in the overflow popover.
     * The template receives an `AvatarGroupItemDetailsContext`.
     * */
    @Input('fdAvatarGroupItem')
    set details(detailsTemplate: TemplateRef<AvatarGroupItemDetailsContext> | string) {
        if (typeof detailsTemplate === 'string') {
            return;
        }
        this._details = detailsTemplate;
    }

    get details(): TemplateRef<AvatarGroupItemDetailsContext> {
        return this._details;
    }

    /** @hidden */
    private _details: TemplateRef<AvatarGroupItemDetailsContext>;
}
