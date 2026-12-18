import { Component, QueryList, ViewChild, ViewChildren } from '@angular/core';
import { FormGroup, FormGroupDirective, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { FD_FORM_FIELD_CONTROL } from '@fundamental-ngx/cdk/forms';
import { FdpFormGroupModule, PlatformInputModule } from '@fundamental-ngx/platform/form';
import { PlatformFormFieldControl } from '@fundamental-ngx/platform/shared';

@Component({
    selector: 'fdp-business-info-form',
    template: `
        <fdp-form-group
            [formGroup]="businessInfoForm"
            [useForm]="true"
            mainTitle="Business Information"
            #businessFormDir="ngForm"
        >
            <fdp-form-field #company id="company" label="Company" placeholder="Enter company name" [required]="true">
                <fdp-input name="company" [formControl]="company.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">Company name is required</span>
            </fdp-form-field>

            <fdp-form-field #position id="position" label="Position" placeholder="Enter job position" [required]="true">
                <fdp-input name="position" [formControl]="position.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">Position is required</span>
            </fdp-form-field>

            <fdp-form-field #salary id="salary" label="Expected Salary" placeholder="Enter salary" [required]="true">
                <fdp-input type="number" name="salary" [formControl]="salary.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">Salary is required</span>
            </fdp-form-field>
        </fdp-form-group>
    `,
    imports: [FdpFormGroupModule, FormsModule, ReactiveFormsModule, PlatformInputModule]
})
export class BusinessInfoFormComponent {
    @ViewChild('businessFormDir', { read: FormGroupDirective })
    formDirective: FormGroupDirective;

    @ViewChildren(FD_FORM_FIELD_CONTROL)
    formFieldControls!: QueryList<PlatformFormFieldControl>;

    businessInfoForm = new FormGroup({});
}
