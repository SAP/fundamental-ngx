import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ThemingService } from '@fundamental-ngx/core/theming';

@Component({
    selector: 'e2e-ui5-theme-shell',
    imports: [RouterLink, RouterOutlet],
    templateUrl: './ui5-theme-shell.component.html',
    styleUrl: './ui5-theme-shell.component.scss'
})
export class Ui5ThemeShellComponent {
    protected readonly _theming = inject(ThemingService);
    protected readonly _theme = toSignal(this._theming.currentTheme);
}
