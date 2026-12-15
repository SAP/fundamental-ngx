import { ChangeDetectionStrategy, Component } from '@angular/core';

import { FdDate, provideDateTimeFormats } from '@fundamental-ngx/core/datetime';
import { PlatformDatetimePickerComponent } from '@fundamental-ngx/platform/form';

@Component({
    selector: 'fdp-platform-datetime-picker-readonly-example',
    templateUrl: './platform-datetime-picker-readonly-example.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [
        // Note that this is usually provided in the root of your application.
        // Due to the limit of this example we must provide it on this level.
        provideDateTimeFormats()
    ],
    imports: [PlatformDatetimePickerComponent]
})
export class PlatformDatetimePickerReadonlyExampleComponent {
    date: FdDate = new FdDate(2020, 11, 27, 14, 30);
}
