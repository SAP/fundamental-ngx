import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FdDatetimeModule } from '@fundamental-ngx/core/datetime';
import {
    CodeExampleComponent,
    ComponentExampleComponent,
    DescriptionComponent,
    DocsSectionTitleComponent,
    ExampleChildService,
    ExampleFile,
    getAssetFromModuleAssets,
    SeparatorComponent
} from '@fundamental-ngx/docs/shared';
import { PlatformTableFilterableExampleComponent } from '../../examples/platform-table-filterable-example.component';
import { PlatformTableGroupableExampleComponent } from '../../examples/platform-table-groupable-example.component';
import { PlatformTableIncludeExcludeFilterExampleComponent } from '../../examples/platform-table-include-exclude-filter-example.component';
import { PlatformTableSettingsDialogExampleComponent } from '../../examples/platform-table-settings-dialog-example.component';
import { PlatformTableSimpleSortExampleComponent } from '../../examples/platform-table-simple-sort-example.component';
import { PlatformTableSortableExampleComponent } from '../../examples/platform-table-sortable-example.component';

const platformTableSortableSrc = 'platform-table-sortable-example.component.html';
const platformTableSortableTsSrc = 'platform-table-sortable-example.component.ts';
const platformTableSimpleSortSrc = 'platform-table-simple-sort-example.component.html';
const platformTableSimpleSortTsSrc = 'platform-table-simple-sort-example.component.ts';
const platformTableGroupableSrc = 'platform-table-groupable-example.component.html';
const platformTableGroupableTsSrc = 'platform-table-groupable-example.component.ts';
const platformTableFilterableSrc = 'platform-table-filterable-example.component.html';
const platformTableFilterableTsSrc = 'platform-table-filterable-example.component.ts';
const platformTableIncludeExcludeSrc = 'platform-table-include-exclude-filter-example.component.html';
const platformTableIncludeExcludeTsSrc = 'platform-table-include-exclude-filter-example.component.ts';
const platformTableSettingsSrc = 'platform-table-settings-dialog-example.component.html';
const platformTableFiSettingsSrc = 'platform-table-settings-dialog-example.component.ts';
@Component({
    selector: 'fd-settings-dialog-docs',
    templateUrl: './settings-dialog-docs.component.html',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DocsSectionTitleComponent,
        DescriptionComponent,
        RouterLink,
        ComponentExampleComponent,
        PlatformTableSortableExampleComponent,
        PlatformTableSimpleSortExampleComponent,
        CodeExampleComponent,
        SeparatorComponent,
        PlatformTableFilterableExampleComponent,
        PlatformTableGroupableExampleComponent,
        PlatformTableIncludeExcludeFilterExampleComponent,
        FdDatetimeModule,
        PlatformTableSettingsDialogExampleComponent
    ]
})
export class SettingsDialogDocsComponent {
    childService = inject(ExampleChildService);
    route = inject(ActivatedRoute);
    sortableTableFiles: ExampleFile[] = [
        {
            language: 'html',
            code: getAssetFromModuleAssets(platformTableSortableSrc),
            fileName: 'platform-table-sortable-example',
            name: 'platform-table-example.component.html'
        },
        {
            language: 'typescript',
            code: getAssetFromModuleAssets(platformTableSortableTsSrc),
            fileName: 'platform-table-sortable-example',
            component: 'PlatformTableSortableExampleComponent',
            name: 'platform-table-example.component.ts'
        }
    ];

    simpleSortTableFiles: ExampleFile[] = [
        {
            language: 'html',
            code: getAssetFromModuleAssets(platformTableSimpleSortSrc),
            fileName: 'platform-table-simple-sort-example',
            name: 'platform-table-simple-sort-example.component.html'
        },
        {
            language: 'typescript',
            code: getAssetFromModuleAssets(platformTableSimpleSortTsSrc),
            fileName: 'platform-table-simple-sort-example',
            component: 'PlatformTableSimpleSortExampleComponent',
            name: 'platform-table-simple-sort-example.component.ts'
        }
    ];

    filterableTableFiles: ExampleFile[] = [
        {
            language: 'html',
            code: getAssetFromModuleAssets(platformTableFilterableSrc),
            fileName: 'platform-table-filterable-example',
            name: 'platform-table-example.component.html'
        },
        {
            language: 'typescript',
            code: getAssetFromModuleAssets(platformTableFilterableTsSrc),
            fileName: 'platform-table-filterable-example',
            component: 'PlatformTableFilterableExampleComponent',
            name: 'platform-table-example.component.ts'
        }
    ];

    groupableTableFiles: ExampleFile[] = [
        {
            language: 'html',
            code: getAssetFromModuleAssets(platformTableGroupableSrc),
            fileName: 'platform-table-groupable-example',
            name: 'platform-table-example.component.html'
        },
        {
            language: 'typescript',
            code: getAssetFromModuleAssets(platformTableGroupableTsSrc),
            fileName: 'platform-table-groupable-example',
            component: 'PlatformTableGroupableExampleComponent',
            name: 'platform-table-example.component.ts'
        }
    ];

    settingsTableFiles: ExampleFile[] = [
        {
            language: 'html',
            code: getAssetFromModuleAssets(platformTableSettingsSrc),
            fileName: 'platform-table-settings-dialog-example',
            name: 'platform-table-example.component.html'
        },
        {
            language: 'typescript',
            code: getAssetFromModuleAssets(platformTableFiSettingsSrc),
            fileName: 'platform-table-settings-dialog-example',
            component: 'PlatformTableSettingsDialogExampleComponent',
            name: 'platform-table-example.component.ts'
        }
    ];

    includeExcludeFilterTableFiles: ExampleFile[] = [
        {
            language: 'html',
            code: getAssetFromModuleAssets(platformTableIncludeExcludeSrc),
            fileName: 'platform-table-include-exclude-filter-example'
        },
        {
            language: 'typescript',
            code: getAssetFromModuleAssets(platformTableIncludeExcludeTsSrc),
            fileName: 'platform-table-include-exclude-filter-example',
            component: 'PlatformTableIncludeExcludeFilterExampleComponent'
        }
    ];

    constructor() {
        this.childService.setLink(this.route.snapshot.routeConfig?.path);
    }
}
