import { InjectionToken, signal, WritableSignal } from '@angular/core';

/** @hidden */
export interface ShellbarBrandingActivationContext {
    readonly target: WritableSignal<HTMLElement | null>;
    resolveTarget: () => HTMLElement | null;
}

/** @hidden */
export const FD_SHELLBAR_BRANDING_ACTIVATION = new InjectionToken<ShellbarBrandingActivationContext>(
    'FdShellbarBrandingActivation'
);

/** @hidden */
export function createShellbarBrandingActivationContext(): ShellbarBrandingActivationContext {
    return {
        target: signal<HTMLElement | null>(null),
        resolveTarget: () => null
    };
}
