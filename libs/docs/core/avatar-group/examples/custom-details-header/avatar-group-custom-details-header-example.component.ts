import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AvatarComponent } from '@fundamental-ngx/core/avatar';
import { AvatarGroupComponent, AvatarGroupItemDirective } from '@fundamental-ngx/core/avatar-group';
import { ButtonBarComponent } from '@fundamental-ngx/core/bar';
import { CheckboxComponent } from '@fundamental-ngx/core/checkbox';
import { LinkComponent } from '@fundamental-ngx/core/link';
import { QuickViewModule } from '@fundamental-ngx/core/quick-view';
import { AvatarGroupDataExampleService } from '../avatar-group-data-example.service';

@Component({
    selector: 'fd-avatar-group-custom-details-header-example',
    templateUrl: './avatar-group-custom-details-header-example.component.html',
    imports: [
        AvatarGroupComponent,
        AvatarGroupItemDirective,
        AvatarComponent,
        ButtonBarComponent,
        CheckboxComponent,
        FormsModule,
        LinkComponent,
        QuickViewModule
    ]
})
export class AvatarGroupCustomDetailsHeaderExampleComponent {
    readonly people = inject(AvatarGroupDataExampleService).generate(12);

    /** When `false`, the details view has no header at all. */
    showCustomHeader = true;
}
