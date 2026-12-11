import { Component } from '@angular/core';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ContentDensityDirective } from '@fundamental-ngx/core/content-density';
import { FdpFormGroupModule, PlatformSwitchModule } from '@fundamental-ngx/platform/form';

@Component({
    selector: 'fdp-readonly-switch-example',
    templateUrl: './readonly-switch-example.component.html',
    imports: [FdpFormGroupModule, FormsModule, ReactiveFormsModule, PlatformSwitchModule, ContentDensityDirective]
})
export class ReadonlySwitchExampleComponent {
    customForm = new FormGroup({
        fieldReadonly: new FormControl({ value: true, disabled: false })
    });
}
