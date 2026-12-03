import { Component, inject, signal } from '@angular/core';
import { ButtonComponent } from '@fundamental-ngx/core/button';
import { ShellbarActionComponent, ShellbarActionsComponent, ShellbarComponent } from '@fundamental-ngx/core/shellbar';
import { FD_LANGUAGE_SIGNAL } from '@fundamental-ngx/i18n';

@Component({
    selector: 'e2e-shellbar-landmarks',
    templateUrl: './shellbar-landmarks.component.html',
    imports: [ButtonComponent, ShellbarActionComponent, ShellbarActionsComponent, ShellbarComponent]
})
export class ShellbarLandmarksComponent {
    readonly wrapper = signal(false);
    readonly label = signal<string | undefined>(undefined);
    readonly role = signal<string | undefined>('banner');
    readonly consumerLabel = signal<string | undefined>('Consumer tools');
    readonly consumerRole = signal<string | undefined>('group');
    readonly lateConsumerLabel = signal<string | undefined>(undefined);
    private readonly _language = inject(FD_LANGUAGE_SIGNAL);

    translateLabel(): void {
        this._language.update((language) => ({
            ...language,
            coreShellbar: {
                ...language.coreShellbar,
                shellbarLabel:
                    language.coreShellbar.shellbarLabel === 'Application header'
                        ? 'Translated tools'
                        : 'Application header'
            }
        }));
    }
}
