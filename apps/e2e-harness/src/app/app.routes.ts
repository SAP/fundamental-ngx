import { Routes } from '@angular/router';
import { generatedRoutes } from './app.routes.generated';

export const routes: Routes = [
    {
        path: '__e2e/ui5-theming-eager',
        loadChildren: () => import('./fixtures/ui5-theming/ui5-theme-eager.routes').then((m) => m.ui5ThemeEagerRoutes)
    },
    {
        path: '__e2e/ui5-theming',
        loadChildren: () => import('./fixtures/ui5-theming/ui5-theme.routes').then((m) => m.ui5ThemeRoutes)
    },
    {
        path: 'style-csp',
        loadComponent: () => import('./style-csp/style-csp.component').then((m) => m.StyleCspComponent)
    },
    {
        path: '__e2e/shellbar/functional',
        loadComponent: () =>
            import('./fixtures/shellbar-functional.component').then((module) => module.ShellbarFunctionalComponent)
    },
    {
        path: '__e2e/shellbar/branding',
        loadComponent: () =>
            import('./fixtures/shellbar-branding.component').then((module) => module.ShellbarBrandingComponent)
    },
    {
        path: '__e2e/shellbar/branding-home',
        loadComponent: () =>
            import('./fixtures/shellbar-branding.component').then((module) => module.ShellbarBrandingHomeComponent)
    },
    {
        path: '__e2e/shellbar/branding-cancel',
        canActivate: [() => false],
        loadComponent: () =>
            import('./fixtures/shellbar-branding.component').then((module) => module.ShellbarBrandingHomeComponent)
    },
    {
        path: '__e2e/shellbar/branding-error',
        canActivate: [
            () => {
                throw new Error('expected shellbar branding recorder navigation error');
            }
        ],
        loadComponent: () =>
            import('./fixtures/shellbar-branding.component').then((module) => module.ShellbarBrandingHomeComponent)
    },
    {
        path: '__e2e/user-menu/default',
        loadComponent: () =>
            // Existing harness examples use source imports; these components have no barrel exports.
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import('../../../../libs/docs/core/user-menu/examples/user-menu-default-example.component').then(
                (m) => m.UserMenuDefaultExampleComponent
            )
    },
    {
        path: '__e2e/user-menu/mobile',
        loadComponent: () =>
            // Existing harness examples use source imports; these components have no barrel exports.
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import('../../../../libs/docs/core/user-menu/examples/user-menu-mobile-example.component').then(
                (m) => m.UserMenuMobileExampleComponent
            )
    },
    {
        path: '__e2e/shellbar/basic',
        loadComponent: () =>
            // Existing harness examples use source imports; these components have no barrel exports.
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import('../../../../libs/docs/core/shellbar/examples/shellbar-basic-example.component').then(
                (m) => m.ShellbarBasicExampleComponent
            )
    },
    {
        path: '__e2e/shellbar/search-accessibility',
        loadComponent: () =>
            import('./fixtures/shellbar-search-accessibility.component').then(
                (module) => module.ShellbarSearchAccessibilityComponent
            )
    },
    {
        path: '__e2e/shellbar/landmarks',
        loadComponent: () =>
            import('./fixtures/shellbar-landmarks.component').then((module) => module.ShellbarLandmarksComponent),
        data: { bareLayout: true }
    },
    {
        path: '__e2e/shellbar/branding-context',
        loadComponent: () =>
            // Existing harness examples use source imports; these components have no barrel exports.
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import(
                '../../../../libs/docs/core/shellbar/examples/shellbar-branding-context-area-example/shellbar-branding-context-area-example.component'
            ).then((m) => m.ShellbarBrandingContextAreaExampleComponent)
    },
    {
        path: '__e2e/shellbar/growing-groups',
        loadComponent: () =>
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import(
                '../../../../libs/docs/core/shellbar/examples/shellbar-growing-group-example/shellbar-growing-group-example.component'
            ).then((m) => m.ShellbarGrowingGroupExampleComponent)
    },
    {
        path: '__e2e/shellbar/collapsible',
        loadComponent: () =>
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import('../../../../libs/docs/core/shellbar/examples/shellbar-collapsible-example.component').then(
                (m) => m.ShellbarCollapsibleExampleComponent
            )
    },
    {
        path: '__e2e/shellbar/complex-search',
        loadComponent: () =>
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import(
                '../../../../libs/docs/core/shellbar/examples/shellbar-complex-search-results-example.component'
            ).then((m) => m.ShellbarComplexSearchResultsExampleComponent)
    },
    {
        path: '__e2e/shellbar/responsive',
        loadComponent: () =>
            // eslint-disable-next-line @nx/enforce-module-boundaries
            import(
                '../../../../libs/docs/core/shellbar/examples/shellbar-responsive-example/shellbar-responsive-example.component'
            ).then((m) => m.ShellbarResponsiveExampleComponent)
    },
    ...generatedRoutes
];
