import { AfterViewInit, ChangeDetectionStrategy, Component, QueryList, ViewChild, ViewChildren } from '@angular/core';
import {
    FormBuilder,
    FormGroup,
    FormGroupDirective,
    FormsModule,
    ReactiveFormsModule,
    Validators
} from '@angular/forms';
import { BarModule } from '@fundamental-ngx/core/bar';
import { ButtonComponent } from '@fundamental-ngx/platform/button';
import { FdpFormGroupModule, PlatformInputModule } from '@fundamental-ngx/platform/form';
import {
    FDP_MESSAGE_POPOVER_CONFIG,
    FDP_MESSAGE_POPOVER_DEFAULT_CONFIG,
    MessagePopoverComponent,
    MessagePopoverFormWrapperComponent
} from '@fundamental-ngx/platform/message-popover';

@Component({
    selector: 'fdp-message-popover-multiple-forms-example',
    templateUrl: './message-popover-multiple-forms-example.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MessagePopoverFormWrapperComponent,
        FdpFormGroupModule,
        FormsModule,
        ReactiveFormsModule,
        PlatformInputModule,
        BarModule,
        MessagePopoverComponent,
        ButtonComponent
    ],
    providers: [
        {
            provide: FDP_MESSAGE_POPOVER_CONFIG,
            useValue: FDP_MESSAGE_POPOVER_DEFAULT_CONFIG
        }
    ]
})
export class MessagePopoverMultipleFormsExampleComponent implements AfterViewInit {
    @ViewChildren(FormGroupDirective)
    formDirectives: QueryList<FormGroupDirective>;

    @ViewChild(MessagePopoverFormWrapperComponent)
    messageWrapper: MessagePopoverFormWrapperComponent;

    personalForm: FormGroup;
    addressForm: FormGroup;
    businessForm: FormGroup;

    // Array to pass to [forms] input
    formsArray: FormGroupDirective[] = [];

    constructor(private fb: FormBuilder) {
        // Create three separate forms
        this.personalForm = this.fb.group({
            firstName: ['', Validators.required],
            lastName: ['', Validators.required],
            email: ['', [Validators.required, Validators.email]]
        });

        this.addressForm = this.fb.group({
            street: ['', Validators.required],
            city: ['', Validators.required],
            zipCode: ['', [Validators.required, Validators.pattern(/^\d{5}$/)]]
        });

        this.businessForm = this.fb.group({
            company: ['', [Validators.required, Validators.minLength(3)]],
            position: ['', Validators.required],
            salary: ['', [Validators.required, Validators.min(0), Validators.max(999999)]]
        });
    }

    ngAfterViewInit(): void {
        // Collect all form directives and pass them to the wrapper
        this.formsArray = this.formDirectives.toArray();
    }

    onSubmit(event: Event): void {
        // Trigger validation on all forms
        this.formDirectives.forEach((formDirective) => {
            formDirective.onSubmit(event);
        });

        // Check if all forms are valid
        const allValid = this.personalForm.valid && this.addressForm.valid && this.businessForm.valid;

        if (allValid) {
            const formData = {
                personal: this.personalForm.value,
                address: this.addressForm.value,
                business: this.businessForm.value
            };
            console.log('All forms valid!', formData);
            alert('All forms submitted successfully!');
        }
    }
}
