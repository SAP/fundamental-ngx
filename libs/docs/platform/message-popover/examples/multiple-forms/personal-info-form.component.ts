import { Component, QueryList, ViewChild, ViewChildren } from '@angular/core';
import { FormGroup, FormGroupDirective, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { FD_FORM_FIELD_CONTROL } from '@fundamental-ngx/cdk/forms';
import { FdpFormGroupModule, PlatformInputModule } from '@fundamental-ngx/platform/form';
import { PlatformFormFieldControl } from '@fundamental-ngx/platform/shared';

@Component({
    selector: 'fdp-personal-info-form',
    template: `
        <fdp-form-group
            [formGroup]="personalInfoForm"
            [useForm]="true"
            mainTitle="Personal Information"
            #personalFormDir="ngForm"
        >
            <fdp-form-field
                #firstName
                id="firstName"
                label="First Name"
                placeholder="Enter first name"
                [required]="true"
            >
                <fdp-input name="firstName" [formControl]="firstName.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">First name is required</span>
            </fdp-form-field>

            <fdp-form-field #lastName id="lastName" label="Last Name" placeholder="Enter last name" [required]="true">
                <fdp-input name="lastName" [formControl]="lastName.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">Last name is required</span>
            </fdp-form-field>

            <fdp-form-field #email id="email" label="Email" placeholder="Enter email address" [required]="true">
                <fdp-input type="email" name="email" [formControl]="email.formControl"></fdp-input>
                <span *fdpFormFieldError="'required'; type: 'error'">Email is required</span>
                <span *fdpFormFieldError="'email'; type: 'error'">Email format is invalid</span>
            </fdp-form-field>
        </fdp-form-group>
    `,
    imports: [FdpFormGroupModule, FormsModule, ReactiveFormsModule, PlatformInputModule]
})
export class PersonalInfoFormComponent {
    @ViewChild('personalFormDir', { read: FormGroupDirective })
    formDirective: FormGroupDirective;

    @ViewChildren(FD_FORM_FIELD_CONTROL)
    formFieldControls!: QueryList<PlatformFormFieldControl>;

    personalInfoForm = new FormGroup({});
}
