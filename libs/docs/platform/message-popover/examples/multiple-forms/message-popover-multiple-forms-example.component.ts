import { AfterViewInit, ChangeDetectionStrategy, Component, ViewChild } from '@angular/core';
import { FormGroupDirective } from '@angular/forms';
import { BarModule } from '@fundamental-ngx/core/bar';
import { ButtonComponent } from '@fundamental-ngx/platform/button';
import {
    FDP_MESSAGE_POPOVER_CONFIG,
    FDP_MESSAGE_POPOVER_DEFAULT_CONFIG,
    MessagePopoverComponent,
    MessagePopoverFormWrapperComponent
} from '@fundamental-ngx/platform/message-popover';
import { PlatformFormFieldControl } from '@fundamental-ngx/platform/shared';
import { AddressInfoFormComponent } from './address-info-form.component';
import { BusinessInfoFormComponent } from './business-info-form.component';
import { PersonalInfoFormComponent } from './personal-info-form.component';

@Component({
    selector: 'fdp-message-popover-multiple-forms-example',
    templateUrl: './message-popover-multiple-forms-example.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MessagePopoverFormWrapperComponent,
        BarModule,
        MessagePopoverComponent,
        ButtonComponent,
        PersonalInfoFormComponent,
        AddressInfoFormComponent,
        BusinessInfoFormComponent
    ],
    providers: [
        {
            provide: FDP_MESSAGE_POPOVER_CONFIG,
            useValue: FDP_MESSAGE_POPOVER_DEFAULT_CONFIG
        }
    ]
})
export class MessagePopoverMultipleFormsExampleComponent implements AfterViewInit {
    @ViewChild('personalForm') personalFormComponent: PersonalInfoFormComponent;
    @ViewChild('addressForm') addressFormComponent: AddressInfoFormComponent;
    @ViewChild('businessForm') businessFormComponent: BusinessInfoFormComponent;

    allForms: FormGroupDirective[] = [];
    allFormFields: PlatformFormFieldControl[] = [];

    ngAfterViewInit(): void {
        // Collect forms and form fields from child components
        setTimeout(() => {
            this.allForms = [
                this.personalFormComponent?.formDirective,
                this.addressFormComponent?.formDirective,
                this.businessFormComponent?.formDirective
            ].filter(Boolean);

            // Aggregate form field controls from all child components
            this.allFormFields = [
                ...(this.personalFormComponent?.formFieldControls.toArray() || []),
                ...(this.addressFormComponent?.formFieldControls.toArray() || []),
                ...(this.businessFormComponent?.formFieldControls.toArray() || [])
            ];
        });
    }

    onSubmit(): void {
        // Trigger submit on all child component forms
        this.allForms.forEach((formDirective) => {
            formDirective?.onSubmit(new Event('submit'));
        });
    }
}
