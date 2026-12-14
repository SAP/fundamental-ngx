import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

/**
 * The component that represents a shellbar logo.
 * The logo is a required element and is used for company branding.
 * ```html
 *   <fd-shellbar-logo>
 *      <span class="fd-shellbar__logo fd-shellbar__logo--image-replaced" aria-hidden="true"></span>
 *   </fd-shellbar-logo>
 * ```
 *
 * Use a native link or image when the projected logo has meaningful consumer behavior or text.
 */
@Component({
    selector: 'fd-shellbar-logo',
    template: `<ng-content></ng-content>`,
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: true
})
export class ShellbarLogoComponent {}
