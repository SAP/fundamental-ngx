import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormLabelComponent } from '@fundamental-ngx/core/form';
import { SwitchComponent } from '@fundamental-ngx/core/switch';

@Component({
    selector: 'fd-readonly-switch-example',
    templateUrl: './readonly-switch-example.component.html',
    styleUrls: ['./readonly-switch-example.component.scss'],
    imports: [FormLabelComponent, SwitchComponent, FormsModule]
})
export class ReadonlySwitchExampleComponent {
    checked = true;
    checkedText = true;
}
