import { inject, provideEnvironmentInitializer } from '@angular/core';
import { Routes } from '@angular/router';
import { ThemingService } from '@fundamental-ngx/core/theming';
import { provideUi5ThemingBridge } from '@fundamental-ngx/ui5-webcomponents-base/theming-bridge';
import {
    provideUi5Webcomponents,
    Ui5WebcomponentsMainThemingService
} from '@fundamental-ngx/ui5-webcomponents/theming-bridge';
import { setDefaultFontLoading } from '@ui5/webcomponents-base/dist/config/Fonts.js';
import { setLanguage } from '@ui5/webcomponents-base/dist/config/Language.js';
import '@ui5/webcomponents-base/dist/generated/json-imports/i18n.js';
import '@ui5/webcomponents-localization/dist/Assets.js';
import '@ui5/webcomponents/dist/generated/json-imports/i18n.js';
import { DelayedMainThemingService, Ui5ThemeEagerComponent } from './ui5-theme-eager.component';

setDefaultFontLoading(false);
void setLanguage('en');

export const ui5ThemeEagerRoutes: Routes = [
    {
        path: '',
        component: Ui5ThemeEagerComponent,
        providers: [
            provideEnvironmentInitializer(() => inject(ThemingService).setTheme('sap_horizon_dark')),
            provideUi5ThemingBridge(),
            provideUi5Webcomponents(),
            { provide: Ui5WebcomponentsMainThemingService, useClass: DelayedMainThemingService },
            { provide: DelayedMainThemingService, useExisting: Ui5WebcomponentsMainThemingService }
        ]
    }
];
