import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    ElementRef,
    inject,
    input,
    output,
    QueryList,
    signal,
    viewChild,
    ViewEncapsulation
} from '@angular/core';
import { ClickedDirective } from '@fundamental-ngx/cdk/utils';
import { ButtonComponent, ButtonType, defaultButtonType } from '@fundamental-ngx/core/button';
import { ContentDensityDirective } from '@fundamental-ngx/core/content-density';
import {
    MenuAddonDirective,
    MenuComponent,
    MenuInteractiveComponent,
    MenuItemComponent,
    MenuTitleDirective,
    MenuTriggerDirective
} from '@fundamental-ngx/core/menu';
import { TextComponent } from '@fundamental-ngx/core/text';
import { FdTranslatePipe } from '@fundamental-ngx/i18n';
import { ShellbarActionComponent } from '../shellbar-action/shellbar-action.component';
import { FD_SHELLBAR_BRANDING_ACTIVATION, ShellbarBrandingActivationContext } from '../shellbar-branding-activation';

@Component({
    selector: 'fd-shellbar-actions-mobile',
    templateUrl: './shellbar-actions-mobile.component.html',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: true,
    imports: [
        ButtonComponent,
        ClickedDirective,
        ContentDensityDirective,
        MenuAddonDirective,
        MenuComponent,
        MenuItemComponent,
        MenuInteractiveComponent,
        MenuTitleDirective,
        MenuTriggerDirective,
        FdTranslatePipe,
        TextComponent
    ]
})
export class ShellbarActionsMobileComponent {
    /** @hidden */
    readonly shellbarActions = input<QueryList<ShellbarActionComponent>>();

    /** @hidden */
    readonly searchExists = input(false);

    /** @hidden */
    readonly titleHidden = input(false);

    /** @hidden */
    readonly hiddenTitleText = input('');

    /** @hidden */
    readonly hiddenLogoElement = input<HTMLElement | null>(null);

    /** @hidden */
    readonly brandingAriaLabel = input('');

    /** @hidden */
    readonly assistiveToolsCallback = input<((event: MouseEvent) => void) | null | undefined>();

    /** @hidden */
    readonly showSearch = output<void>();

    /** @hidden */
    readonly logoContainer = viewChild<ElementRef<HTMLElement>>('logoContainer');

    /** The button type for styling (e.g., 'transparent', 'emphasized'). */
    readonly fdType = input<ButtonType>(defaultButtonType);

    /** Whether the button is in toggled state. */
    readonly toggled = input<boolean | undefined | null>();

    /** @hidden */
    protected readonly actionItems = computed(() => this._actions());

    /** @hidden */
    protected readonly totalNotifications = computed(() => {
        let total = 0;
        this._actions().forEach((action) => {
            const count = action.notificationCount();
            if (count && typeof count === 'number') {
                total = total + count;
            }
        });
        return total;
    });

    /** @hidden */
    protected readonly brandingActivationTarget = computed(() => this._brandingActivation?.target() ?? null);

    /** @hidden */
    private readonly _actions = signal<readonly ShellbarActionComponent[]>([]);

    private readonly _brandingActivation = inject<ShellbarBrandingActivationContext | null>(
        FD_SHELLBAR_BRANDING_ACTIVATION,
        { optional: true }
    );

    private readonly _menu = viewChild<MenuComponent>('menu');

    private _brandingRowKey: 'Enter' | ' ' | null = null;

    private _suppressBrandingActivation = false;

    /** @hidden */
    constructor() {
        effect((onCleanup) => {
            const actions = this.shellbarActions();
            this._actions.set(actions?.toArray() ?? []);
            const subscription = actions?.changes.subscribe(() => this._actions.set(actions.toArray()));
            onCleanup(() => subscription?.unsubscribe());
        });

        // Insert logo when either the logo element or container changes
        // The effect automatically handles both initial render and updates
        effect(() => {
            const logo = this.hiddenLogoElement();
            const container = this.logoContainer();

            // Clear container first, then insert logo if both are available
            if (container) {
                const containerEl = container.nativeElement;
                containerEl.textContent = '';

                if (logo) {
                    // Clone and append the logo
                    const logoClone = logo.cloneNode(true) as HTMLElement;
                    logoClone.setAttribute('aria-hidden', 'true');
                    logoClone.inert = true;
                    logoClone.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
                    logoClone.removeAttribute('id');
                    // Remove display: none so the logo is visible in the overflow menu
                    logoClone.style.display = '';
                    containerEl.appendChild(logoClone);
                }
            }
        });
    }

    /** @hidden */
    actionClicked(item: ShellbarActionComponent, event: MouseEvent | KeyboardEvent): void {
        // Menu keyup generates the click; keydown must not invoke or close the row.
        if (!(event instanceof MouseEvent)) {
            return;
        }
        const callbackFn = item.callback();
        if (callbackFn) {
            callbackFn(event);
        }
        this._menu()?.close();
    }

    /** @hidden */
    brandingClicked(event: MouseEvent | KeyboardEvent): void {
        // Menu keyup generates the click; keydown must not invoke or close the row.
        if (!(event instanceof MouseEvent)) {
            return;
        }
        if (this._suppressBrandingActivation) {
            this._suppressBrandingActivation = false;
            return;
        }
        const target = this._brandingActivation?.resolveTarget();
        if (!target) {
            return;
        }
        target.click();
        this._menu()?.close();
    }

    /** @hidden */
    brandingKeydown(event: KeyboardEvent): void {
        if (this._isBrandingActivationKey(event)) {
            this._brandingRowKey = event.key;
        }
    }

    /** @hidden */
    brandingKeyup(event: KeyboardEvent): void {
        if (!this._isBrandingActivationKey(event)) {
            return;
        }

        if (this._brandingRowKey === event.key) {
            this._brandingRowKey = null;
            return;
        }

        // The menu trigger may move focus to this row while its Enter/Space press is
        // still active. Its release must not be interpreted as a row activation.
        this._suppressBrandingActivation = true;
    }

    /** @hidden */
    assistiveToolsClickedHandler(event: MouseEvent | KeyboardEvent): void {
        if (!(event instanceof MouseEvent)) {
            return;
        }
        const callback = this.assistiveToolsCallback();
        if (callback) {
            callback(event);
        }
        this._menu()?.close();
    }

    /** @hidden */
    private _isBrandingActivationKey(event: KeyboardEvent): event is KeyboardEvent & { key: 'Enter' | ' ' } {
        return event.key === 'Enter' || event.key === ' ';
    }
}
