import { Component, QueryList, ViewChild, ViewChildren } from '@angular/core';
import { FormGroup, FormGroupDirective, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { FD_FORM_FIELD_CONTROL } from '@fundamental-ngx/cdk/forms';
import { FdpFormGroupModule, PlatformInputModule } from '@fundamental-ngx/platform/form';
import { PlatformFormFieldControl } from '@fundamental-ngx/platform/shared';

@Component({
    selector: 'fdp-address-info-form',
    template: `
        <fdp-form-group
            [formGroup]="addressInfoForm"
            [useForm]="true"
            mainTitle="Address Information"
            #addressFormDir="ngForm"
        >
            <fdp-form-field #street id="street" label="Street" placeholder="Enter street address" [required]="true">
                <fdp-input name="street" [formControl]="street.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">Street is required</span>
            </fdp-form-field>

            <fdp-form-field #city id="city" label="City" placeholder="Enter city" [required]="true">
                <fdp-input name="city" [formControl]="city.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">City is required</span>
            </fdp-form-field>

            <fdp-form-field #zipCode id="zipCode" label="ZIP Code" placeholder="Enter 5-digit ZIP" [required]="true">
                <fdp-input name="zipCode" [formControl]="zipCode.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">ZIP code is required</span>
                <span *fdpFormFieldError="'pattern'; type: 'error'">ZIP code must be 5 digits</span>
            </fdp-form-field>
        </fdp-form-group>
    `,
    imports: [FdpFormGroupModule, FormsModule, ReactiveFormsModule, PlatformInputModule]
})
export class AddressInfoFormComponent {
    @ViewChild('addressFormDir', { read: FormGroupDirective })
    formDirective: FormGroupDirective;

    @ViewChildren(FD_FORM_FIELD_CONTROL)
    formFieldControls!: QueryList<PlatformFormFieldControl>;

    addressInfoForm = new FormGroup({});
}
