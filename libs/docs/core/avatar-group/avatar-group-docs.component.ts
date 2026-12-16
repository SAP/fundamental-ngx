import { Component } from '@angular/core';
import {
    CodeExampleComponent,
    ComponentExampleComponent,
    DescriptionComponent,
    DocsSectionTitleComponent,
    ExampleFile,
    getAssetFromModuleAssets,
    getExampleFile
} from '@fundamental-ngx/docs/shared';
import { AvatarGroupCustomDetailsHeaderExampleComponent } from './examples/custom-details-header/avatar-group-custom-details-header-example.component';
import { AvatarGroupDefaultExampleComponent } from './examples/default/avatar-group-default-example.component';
import { GroupTypeExampleComponent } from './examples/group-type/group-type-example.component';
import { AvatarGroupMaxVisibleExampleComponent } from './examples/max-visible/avatar-group-max-visible-example.component';
import { AvatarGroupOverflowButtonCircleExampleComponent } from './examples/overflow-button-circle/avatar-group-overflow-button-circle-example.component';
import { AvatarGroupPopoverPlacementExampleComponent } from './examples/popover-placement/avatar-group-popover-placement-example.component';
import { AvatarGroupVerticalExampleComponent } from './examples/vertical/avatar-group-vertical-example.component';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const service = () => ({
    language: 'typescript',
    name: 'avatar-group-data-example.service.ts',
    code: getAssetFromModuleAssets('avatar-group-data-example.service.ts'),
    fileName: 'avatar-group-data-example',
    component: 'AvatarGroupDataExampleService',
    service: true
});

@Component({
    selector: 'app-avatar-group',
    templateUrl: './avatar-group-docs.component.html',
    imports: [
        DocsSectionTitleComponent,
        ComponentExampleComponent,
        CodeExampleComponent,
        DescriptionComponent,
        AvatarGroupDefaultExampleComponent,
        AvatarGroupVerticalExampleComponent,
        GroupTypeExampleComponent,
        AvatarGroupCustomDetailsHeaderExampleComponent,
        AvatarGroupPopoverPlacementExampleComponent,
        AvatarGroupOverflowButtonCircleExampleComponent,
        AvatarGroupMaxVisibleExampleComponent
    ]
})
export class AvatarGroupDocsComponent {
    avatarGroupDefaultExample: ExampleFile[] = [
        getExampleFile('default/avatar-group-default-example.component.html'),
        getExampleFile('default/avatar-group-default-example.component.ts', {
            component: 'AvatarGroupDefaultExampleComponent',
            fileName: 'avatar-group-default-example',
            path: 'default'
        }),
        service()
    ];
    avatarGroupGroupExample: ExampleFile[] = [
        getExampleFile('group-type/group-type-example.component.html'),
        getExampleFile('group-type/group-type-example.component.ts', {
            component: 'GroupTypeExampleComponent',
            fileName: 'avatar-group-group-type-example',
            path: 'group-type'
        }),
        service()
    ];

    avatarGroupCustomDetailsHeaderExample: ExampleFile[] = [
        getExampleFile('custom-details-header/avatar-group-custom-details-header-example.component.html'),
        getExampleFile('custom-details-header/avatar-group-custom-details-header-example.component.ts', {
            component: 'AvatarGroupCustomDetailsHeaderExampleComponent',
            fileName: 'avatar-group-custom-details-header-example',
            path: 'custom-details-header'
        }),
        service()
    ];
    verticalAvatarGroupExample: ExampleFile[] = [
        getExampleFile('vertical/avatar-group-vertical-example.component.html'),
        getExampleFile('vertical/avatar-group-vertical-example.component.ts', {
            component: 'AvatarGroupVerticalExampleComponent',
            fileName: 'avatar-group-vertical-example',
            path: 'vertical'
        }),
        service()
    ];
    avatarGroupPlacementExample: ExampleFile[] = [
        getExampleFile('popover-placement/avatar-group-popover-placement-example.component.html'),
        getExampleFile('popover-placement/avatar-group-popover-placement-example.component.ts', {
            component: 'AvatarGroupPopoverPlacementExampleComponent',
            fileName: 'avatar-group-popover-placement-example',
            path: 'popover-placement'
        }),
        service()
    ];
    avatarGroupOverflowButtonCircleExample: ExampleFile[] = [
        getExampleFile('overflow-button-circle/avatar-group-overflow-button-circle-example.component.html'),
        getExampleFile('overflow-button-circle/avatar-group-overflow-button-circle-example.component.ts', {
            component: 'AvatarGroupOverflowButtonCircleExampleComponent',
            fileName: 'avatar-group-overflow-button-circle-example',
            path: 'overflow-button-circle'
        }),
        service()
    ];
    avatarGroupMaxVisibleExample: ExampleFile[] = [
        getExampleFile('max-visible/avatar-group-max-visible-example.component.html'),
        getExampleFile('max-visible/avatar-group-max-visible-example.component.ts', {
            component: 'AvatarGroupMaxVisibleExampleComponent',
            fileName: 'avatar-group-max-visible-example',
            path: 'max-visible'
        }),
        service()
    ];
}
