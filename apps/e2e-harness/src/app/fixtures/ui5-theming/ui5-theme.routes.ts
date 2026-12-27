import { DOCUMENT, inject } from '@angular/core';
import { Routes } from '@angular/router';
import { ThemingService } from '@fundamental-ngx/core/theming';
import { provideUi5ThemingBridge } from '@fundamental-ngx/ui5-webcomponents-base/theming-bridge';
import { provideUi5Webcomponents } from '@fundamental-ngx/ui5-webcomponents/theming-bridge';
import { setDefaultFontLoading } from '@ui5/webcomponents-base/dist/config/Fonts.js';
import { setLanguage } from '@ui5/webcomponents-base/dist/config/Language.js';
import '@ui5/webcomponents-base/dist/generated/json-imports/i18n.js';
import '@ui5/webcomponents/dist/generated/json-imports/i18n.js';
import { Ui5ThemeLoginComponent } from './ui5-theme-login.component';
import { Ui5ThemeShellComponent } from './ui5-theme-shell.component';

// Core's copied theme assets provide local fonts; locale loaders must precede UI5 boot.
setDefaultFontLoading(false);
void setLanguage('en');

async function startDarkTheme(): Promise<boolean> {
    const theming = inject(ThemingService);
    const document = inject(DOCUMENT);
    theming.setTheme('sap_horizon_dark');
    // Direct Home must start from loaded dark CSS, before the lazy UI5 import can detect an external theme.
    await Promise.all(
        Object.values(theming.config.themeStyleLinkIdentifiers).map((id) => {
            const link = document.getElementById(id) as HTMLLinkElement;
            if (link.sheet?.href === link.href) {
                return Promise.resolve();
            }
            return new Promise<void>((resolve, reject) => {
                const controller = new AbortController();
                link.addEventListener(
                    'load',
                    () => {
                        controller.abort();
                        resolve();
                    },
                    { signal: controller.signal }
                );
                link.addEventListener(
                    'error',
                    () => {
                        controller.abort();
                        reject(new Error('Could not load fixture theme stylesheet: ' + link.href));
                    },
                    { signal: controller.signal }
                );
            });
        })
    );
    return true;
}

const children: Routes = [
    { path: 'login', component: Ui5ThemeLoginComponent },
    {
        path: 'home',
        loadComponent: () => import('./ui5-theme-home.component').then((m) => m.Ui5ThemeHomeComponent)
    },
    { path: '', pathMatch: 'full', redirectTo: 'login' }
];

export const ui5ThemeRoutes: Routes = [
    {
        path: 'bridged',
        component: Ui5ThemeShellComponent,
        canActivate: [startDarkTheme],
        providers: [provideUi5ThemingBridge(), provideUi5Webcomponents()],
        children
    }
];
