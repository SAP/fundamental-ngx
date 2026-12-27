import { Component, Injectable, Signal, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ThemingService } from '@fundamental-ngx/core/theming';
import { WebcomponentsThemingProvider } from '@fundamental-ngx/ui5-webcomponents-base/theming';
import { Ui5ThemeHomeComponent } from './ui5-theme-home.component';

@Injectable()
export class DelayedMainThemingService extends WebcomponentsThemingProvider {
    readonly name = 'delayed-main';
    readonly ready: Signal<boolean>;

    private readonly _release: () => void;

    constructor() {
        const ready = signal(false);
        let release!: () => void;
        const assets = new Promise<void>((resolve) => (release = resolve));
        super(async () => {
            await assets;
            const themes = await import('@ui5/webcomponents/dist/generated/json-imports/Themes.js');
            ready.set(true);
            return themes;
        });
        this.ready = ready.asReadonly();
        this._release = release;
    }

    releaseThemes(): void {
        this._release();
    }
}

@Component({
    selector: 'e2e-ui5-theme-eager',
    imports: [Ui5ThemeHomeComponent],
    templateUrl: './ui5-theme-eager.component.html'
})
export class Ui5ThemeEagerComponent {
    protected readonly _theming = inject(ThemingService);
    protected readonly _theme = toSignal(this._theming.currentTheme);
    protected readonly _package = inject(DelayedMainThemingService);
}
