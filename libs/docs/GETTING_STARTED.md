# Fundamental NGX

[![REUSE status](https://api.reuse.software/badge/github.com/SAP/fundamental-ngx)](https://api.reuse.software/info/github.com/SAP/fundamental-ngx)

## Overview

Fundamental NGX is the SAP set of Angular component libraries implementing the SAP Design System. Build modern, enterprise-grade applications with the SAP look and feel:

- **Native Angular components** built on [Fundamental Library Styles](https://sap.github.io/fundamental-styles/), covering core UI, platform-level composites, BTP, and CX patterns.
- **Angular wrappers for UI5 Web Components** — a wrapper around the [@ui5/webcomponents](https://sap.github.io/ui5-webcomponents) project to make it work with Angular without needing to use the [CUSTOM_ELEMENTS_SCHEMA](https://angular.io/api/core/CUSTOM_ELEMENTS_SCHEMA) or [NO_ERRORS_SCHEMA](https://angular.io/api/core/NO_ERRORS_SCHEMA) schemas, while providing full type safety and access to underlying web components in a type-safe environment. Everything that works and is available on the [@ui5/webcomponents](https://sap.github.io/ui5-webcomponents) side.

## Packages

### Core Libraries

| Package                                      | Description                                                                                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@fundamental-ngx/core`](libs/core)         | The foundational UI component library built using [Fundamental Library Styles](https://sap.github.io/fundamental-styles/). Includes buttons, forms, dialogs, tables, and 80+ components |
| [`@fundamental-ngx/platform`](libs/platform) | Higher-level composites built on core with form integration and data binding                                                                                                            |

### UI5 Web Components

| Package                                                                    | Description                             |
| -------------------------------------------------------------------------- | --------------------------------------- |
| [`@fundamental-ngx/ui5-webcomponents`](libs/ui5-webcomponents)             | Angular wrappers for UI5 Web Components |
| [`@fundamental-ngx/ui5-webcomponents-fiori`](libs/ui5-webcomponents-fiori) | Fiori-specific UI5 component wrappers   |
| [`@fundamental-ngx/ui5-webcomponents-ai`](libs/ui5-webcomponents-ai)       | AI-specific UI5 component wrappers      |

### Supporting Packages

| Package                                                      | Description                                                                                                                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@fundamental-ngx/cdk`](libs/cdk)                           | Component Development Kit providing utilities for building custom components - DataSource patterns, ControlValueAccessor helpers, Focusable/selectable list helpers, RxJS subscription management |
| [`@fundamental-ngx/i18n`](libs/i18n)                         | Signal-based internationalization                                                                                                                                                                 |
| [`@fundamental-ngx/datetime-adapter`](libs/datetime-adapter) | Date/time adapter (Day.js)                                                                                                                                                                        |
| [`@fundamental-ngx/moment-adapter`](libs/moment-adapter)     | Date/time adapter (Moment.js, legacy)                                                                                                                                                             |

### Domain-Specific

| Package                            | Description                             |
| ---------------------------------- | --------------------------------------- |
| [`@fundamental-ngx/btp`](libs/btp) | Business Technology Platform components |
| [`@fundamental-ngx/cx`](libs/cx)   | Customer Experience components          |

### Developer Tooling

| Package                                        | Description                         |
| ---------------------------------------------- | ----------------------------------- |
| [`@fundamental-ngx/mcp`](libs/mcp-server)      | MCP server for AI coding assistants |
| [`@fundamental-ngx/nx-plugin`](libs/nx-plugin) | NX generators and executors         |

## Version Support and Release Policy

### Currently Supported Versions

| fundamental-ngx | Angular |                         UI5 Web Components                          | Status                           |
| :-------------- | :-----: | :-----------------------------------------------------------------: | :------------------------------- |
| **0.64.0** 🎉   |   22    | [2.24.x](https://github.com/UI5/webcomponents/releases/tag/v2.24.0) | 🟢 ACTIVE                        |
| **0.63.1** 📍   |   21    | [2.24.x](https://github.com/UI5/webcomponents/releases/tag/v2.24.0) | 🟡 LTS (Last Angular 21 release) |
| ~~**0.63.0**~~  |   21    | [2.23.x](https://github.com/UI5/webcomponents/releases/tag/v2.23.0) | ⚫ Superseded by 0.63.x          |
| ~~**0.62.4**~~  |   21    | [2.22.x](https://github.com/UI5/webcomponents/releases/tag/v2.22.0) | ⚫ Superseded by 0.63.x          |
| ~~**0.62.0**~~  |   21    | [2.21.x](https://github.com/UI5/webcomponents/releases/tag/v2.21.0) | ⚫ Superseded by 0.63.x          |
| ~~**0.61.0**~~  |   21    | [2.20.x](https://github.com/UI5/webcomponents/releases/tag/v2.20.0) | ⚫ Superseded by 0.63.x          |
| ~~**0.60.x**~~  |   21    | [2.19.x](https://github.com/UI5/webcomponents/releases/tag/v2.19.0) | ⚫ Superseded by 0.63.x          |
| ~~**0.59.x**~~  |   21    | [2.18.x](https://github.com/UI5/webcomponents/releases/tag/v2.18.1) | ⚫ Superseded by 0.63.x          |
| **0.58.x** 📍   |   20    | [2.18.x](https://github.com/UI5/webcomponents/releases/tag/v2.18.1) | 🟡 LTS (Last Angular 20 release) |
| ~~**0.57.x**~~  |   20    |                                N.A.                                 | ⚫ Superseded by 0.58.x          |

**Support tiers:**

- 🟢 **Active Support** — new features, all bug fixes, security patches, and documentation updates

- 🟡 **LTS** — critical fixes only (security vulnerabilities, regressions, blocking bugs)

- ⚫ **End of Life** — no updates (Angular 19 and lower)

**⚠️ Upgrade recommendation:** Angular 20 and 21 are in LTS mode with critical fixes only. For active feature development and full support, upgrade to Angular 22.

See the [complete version policy](https://github.com/SAP/fundamental-ngx/wiki/Version-Support-and-Release-Policy) for LTS backporting rules and release schedules.

## Quick Start

### Requirements

- **Node.js**: LTS version recommended
- **Angular**: Version 22 or newer
- **npm**: Included with Node.js
- **TypeScript**: 6 or newer

**Peer dependencies** (installed automatically by `ng add`, required for manual installs):

| Package                | Notes                 |
| ---------------------- | --------------------- |
| `@angular/cdk`         |                       |
| `@angular/router`      |                       |
| `@fundamental-ngx/cdk` |                       |
| `fundamental-styles`   | Provides the base CSS |

### Installation

Install the Angular CLI if you don't have it:

```bash
npm install -g @angular/cli
```

Create an Angular app if you don't have one:

```bash
ng new my-app
cd my-app
```

Then add the library:

```bash
ng add @fundamental-ngx/core
```

`ng add @fundamental-ngx/core` sets up Core dependencies, styles, assets, and theming. It asks which theme to use; the default is `sap_horizon`. UI5 components need the additional providers below.

See the [Theming guide](https://sap.github.io/fundamental-ngx/#/core/theming) for available themes and runtime theme-switching.

**Manual Core install** — if you are not using the Angular CLI, after installing all Core peer dependencies you must:

1. Add to `angular.json` styles:
    ```
    ./node_modules/@fundamental-ngx/core/styles/fundamental-ngx-core.css
    ```
2. Add to `angular.json` assets:
    ```json
    { "glob": "**/css_variables.css", "input": "./node_modules/@sap-theming/theming-base-content/content/Base/baseLib/", "output": "./assets/theming-base/" },
    { "glob": "**/*", "input": "./node_modules/@sap-theming/theming-base-content/content/Base/baseLib/baseTheme/fonts/", "output": "./Base/baseLib/baseTheme/fonts/" },
    { "glob": "**/*", "input": "./node_modules/@sap-theming/theming-base-content/content/Base/baseLib/sap_horizon/fonts/", "output": "./Base/baseLib/sap_horizon/fonts/" },
    { "glob": "**/*", "input": "./node_modules/fundamental-styles/dist/theming/", "output": "./assets/fundamental-styles-theming/" }
    ```
3. Add to `app.config.ts`:

    ```typescript
    import { ApplicationConfig } from '@angular/core';
    import { provideTheming, themingInitializer } from '@fundamental-ngx/core/theming';

    export const appConfig: ApplicationConfig = {
        providers: [
            provideTheming({ defaultTheme: 'sap_horizon', changeThemeOnQueryParamChange: false }),
            themingInitializer()
        ]
    };
    ```

All components are standalone by default — import what you need:

```typescript
import { ButtonComponent } from '@fundamental-ngx/core/button';
import { DialogModule } from '@fundamental-ngx/core/dialog';
```

**Using UI5 Web Components?** Install `@fundamental-ngx/ui5-webcomponents` and declare `@fundamental-ngx/ui5-webcomponents-base` as a direct dependency at the same version. Add the bridge and package provider below.

```typescript
// src/app/app.config.ts
import { ApplicationConfig } from '@angular/core';
import { provideTheming, themingInitializer } from '@fundamental-ngx/core/theming';
import { provideUi5ThemingBridge } from '@fundamental-ngx/ui5-webcomponents-base/theming-bridge';
import { provideUi5Webcomponents } from '@fundamental-ngx/ui5-webcomponents/theming-bridge';

export const appConfig: ApplicationConfig = {
    providers: [
        provideTheming({ defaultTheme: 'sap_horizon_dark', changeThemeOnQueryParamChange: false }),
        themingInitializer(),
        provideUi5ThemingBridge(),
        provideUi5Webcomponents()
    ]
};
```

For Fiori or AI components, also add `provideUi5WebcomponentsFiori()` or `provideUi5WebcomponentsAi()`. See the [UI5 Theming guide](#/ui5-webcomponents/theming) for imports and the [UI5 i18n guide](#/ui5-webcomponents/i18n) for locale assets.

Without these providers, UI5 can stay light even when Core's dark-theme CSS loads successfully.

### Hello World

A minimal app using `@fundamental-ngx/core`:

```typescript
// src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch(console.error);
```

```typescript
// src/app/app.config.ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTheming, themingInitializer } from '@fundamental-ngx/core/theming';

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideTheming({ defaultTheme: 'sap_horizon', changeThemeOnQueryParamChange: false }),
        themingInitializer()
    ]
};
```

```typescript
// src/app/app.ts
import { Component } from '@angular/core';
import { ButtonComponent } from '@fundamental-ngx/core/button';

@Component({
    selector: 'app-root',
    imports: [ButtonComponent],
    template: `<button fd-button>Hello, Fundamental NGX!</button>`
})
export class App {}
```

See the [documentation site](https://sap.github.io/fundamental-ngx) for component examples and full API details.

## Essential Services

### i18n (`@fundamental-ngx/i18n`)

Centralized internationalization with:

- Pre-compiled translations for 37+ languages
- Runtime translation switching
- Type-safe translation keys
- `FdTranslatePipe` for templates

```typescript
import { FD_LANGUAGE, FD_LANGUAGE_ENGLISH, FD_LANGUAGE_GERMAN } from '@fundamental-ngx/i18n';
```

### RTL Support

```typescript
import { RtlService } from '@fundamental-ngx/cdk/utils';

@NgModule({
    providers: [RtlService]
})
```

### Content Density

```typescript
import { provideContentDensity } from '@fundamental-ngx/core/content-density';

providers: [provideContentDensity({ storage: 'localStorage' })];
```

See the [Content Density guide](https://sap.github.io/fundamental-ngx/#/core/content-density) for the full API and interactive examples.

## Running the Documentation App

```bash
# Install dependencies
yarn install

# Start the docs app (all packages)
yarn start

# Start with a specific package only
npx nx serve docs --configuration=core
```

Navigate to `http://localhost:4200` to view the documentation.

## Support

If you encounter an issue, [create a ticket](https://github.com/SAP/fundamental-ngx/issues).

## Contributing

See [CONTRIBUTING.md](https://github.com/SAP/fundamental-ngx/blob/main/CONTRIBUTING.md) for contribution guidelines and [NEW_COMPONENT.md](https://sap.github.io/fundamental-ngx/#/core/new-component) for a step-by-step guide to building new components.

Please follow the [Angular commit message guidelines](https://github.com/angular/angular/blob/main/CONTRIBUTING.md#commit) and the [SAP Contribution Guidelines](https://github.com/SAP/.github/blob/main/CONTRIBUTING.md).

---

## License

See [LICENSE.txt](LICENSE.txt).

## Resources

- [GitHub Repository](https://github.com/SAP/fundamental-ngx)
- [Full Installation Guide](https://github.com/SAP/fundamental-ngx/wiki/Full-Installation-Guide)
- [Breaking Changes](https://github.com/SAP/fundamental-ngx/wiki#breaking-changes)
