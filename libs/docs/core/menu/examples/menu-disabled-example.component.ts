import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonComponent } from '@fundamental-ngx/core/button';
import { CheckboxComponent } from '@fundamental-ngx/core/checkbox';
import {
    MenuAddonDirective,
    MenuComponent,
    MenuInteractiveComponent,
    MenuItemComponent,
    MenuTitleDirective,
    MenuTriggerDirective,
    SubmenuComponent
} from '@fundamental-ngx/core/menu';

@Component({
    selector: 'fd-menu-disabled-example',
    template: `
        <div style="display: flex; gap: 2rem; flex-wrap: wrap;">
            <!-- Disabled Menu -->
            <div>
                <h4 class="fd-title fd-title--h5 fd-margin-bottom--sm">Disabled Menu</h4>
                <fd-checkbox [(ngModel)]="menuDisabled" label="Disable entire menu"></fd-checkbox>
                <div class="fd-margin-top--sm">
                    <button fd-button label="Menu" [disabled]="menuDisabled" [fdMenuTrigger]="disabledMenu"></button>
                </div>

                <fd-menu #disabledMenu [disabled]="menuDisabled">
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Option 1</span>
                        </a>
                    </li>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Option 2</span>
                        </a>
                    </li>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Option 3</span>
                        </a>
                    </li>
                </fd-menu>
            </div>

            <!-- Disabled Menu Items -->
            <div>
                <h4 class="fd-title fd-title--h5 fd-margin-bottom--sm">Disabled Menu Items</h4>
                <p class="fd-margin-bottom--sm">Individual items can be disabled while the menu remains active.</p>
                <button fd-button label="Menu with disabled items" [fdMenuTrigger]="itemsMenu"></button>

                <fd-menu #itemsMenu>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Active Option</span>
                        </a>
                    </li>
                    <li fd-menu-item [disabled]="true">
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Disabled Option</span>
                        </a>
                    </li>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Another Active Option</span>
                        </a>
                    </li>
                    <li fd-menu-item [disabled]="true">
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Another Disabled Option</span>
                        </a>
                    </li>
                </fd-menu>
            </div>

            <!-- Disabled Item with Submenu -->
            <div>
                <h4 class="fd-title fd-title--h5 fd-margin-bottom--sm">Disabled Item with Submenu</h4>
                <p class="fd-margin-bottom--sm">
                    A disabled item with a submenu is reachable via arrow keys, but pressing <kbd>→</kbd> must not open
                    its submenu.
                </p>
                <button fd-button label="Menu with disabled submenu parent" [fdMenuTrigger]="submenuMenu"></button>

                <fd-menu #submenuMenu>
                    <li fd-menu-item [submenu]="sub1">
                        <div fd-menu-interactive>
                            <span fd-menu-title>Active with submenu</span>
                            <fd-menu-addon [submenuIndicator]="true"></fd-menu-addon>
                        </div>
                    </li>
                    <li fd-menu-item [submenu]="sub2" [disabled]="true">
                        <div fd-menu-interactive>
                            <span fd-menu-title>Disabled with submenu</span>
                            <fd-menu-addon [submenuIndicator]="true"></fd-menu-addon>
                        </div>
                    </li>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Active leaf item</span>
                        </a>
                    </li>
                </fd-menu>

                <fd-submenu #sub1>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Child A</span>
                        </a>
                    </li>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Child B</span>
                        </a>
                    </li>
                </fd-submenu>

                <fd-submenu #sub2>
                    <li fd-menu-item>
                        <a href="#" fd-menu-interactive>
                            <span fd-menu-title>Should never be reachable via keyboard</span>
                        </a>
                    </li>
                </fd-submenu>
            </div>
        </div>
    `,
    imports: [
        ButtonComponent,
        MenuComponent,
        MenuItemComponent,
        MenuInteractiveComponent,
        MenuTitleDirective,
        MenuTriggerDirective,
        MenuAddonDirective,
        SubmenuComponent,
        CheckboxComponent,
        FormsModule
    ]
})
export class MenuDisabledExampleComponent {
    /** Whether the menu is disabled */
    menuDisabled = false;
}
