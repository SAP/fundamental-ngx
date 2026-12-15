import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { FdDate, provideDateTimeFormats } from '@fundamental-ngx/core/datetime';
import { FdpFormGroupModule, PlatformTimePickerModule } from '@fundamental-ngx/platform/form';

@Component({
    selector: 'fdp-platform-time-picker-readonly-example',
    templateUrl: './platform-time-picker-readonly-example.component.html',
    providers: [
        // Note that this is usually provided in the root of your application.
        // Due to the limit of this example we must provide it on this level.
        provideDateTimeFormats()
    ],
    imports: [FdpFormGroupModule, PlatformTimePickerModule, FormsModule]
})
export class PlatformTimePickerReadonlyExampleComponent {
    timeObject: FdDate = new FdDate().setTime(12, 0, 0);
}
