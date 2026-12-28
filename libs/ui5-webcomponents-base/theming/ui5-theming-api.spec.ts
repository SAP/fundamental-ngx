import { TestBed } from '@angular/core/testing';
import { WebcomponentsThemingProvider } from './base-webcomponents-theming-provider';
import { Ui5ThemingService } from './ui5-theming-api';

const mockSetTheme = jest.fn();
jest.mock('@ui5/webcomponents-base/dist/config/Theme.js', () => ({
    setTheme: (...args: unknown[]) => mockSetTheme(...args)
}));

function deferred(): { promise: Promise<void>; resolve: () => void } {
    let resolve!: () => void;
    const promise = new Promise<void>((complete) => (resolve = complete));
    return { promise, resolve };
}

class PackageThemingProvider extends WebcomponentsThemingProvider {
    constructor(readonly name: string, assets: Promise<void>) {
        super(() => assets);
    }
}

async function flushEffects(): Promise<void> {
    for (let round = 0; round < 4; round++) {
        TestBed.tick();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
}

describe('UI5 package theme readiness', () => {
    beforeEach(() => {
        mockSetTheme.mockReset().mockResolvedValue(undefined);
        TestBed.configureTestingModule({});
    });

    afterEach(() => TestBed.resetTestingModule());

    function provider(name: string, assets: Promise<void>): PackageThemingProvider {
        return TestBed.runInInjectionContext(() => new PackageThemingProvider(name, assets));
    }

    it('waits for every configured package before applying the initial dark theme', async () => {
        const registry = TestBed.inject(Ui5ThemingService);
        const shared = deferred();
        const main = deferred();
        const fiori = deferred();
        provider('shared', shared.promise);
        provider('main', main.promise);
        provider('fiori', fiori.promise);
        await registry.setTheme('sap_horizon_dark');

        shared.resolve();
        main.resolve();
        await flushEffects();
        expect(mockSetTheme).not.toHaveBeenCalled();

        fiori.resolve();
        await flushEffects();
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon_dark');
        expect(mockSetTheme.mock.calls.every(([theme]) => theme === 'sap_horizon_dark')).toBe(true);
    });

    it('applies only the latest selected theme after a delayed package becomes ready', async () => {
        const registry = TestBed.inject(Ui5ThemingService);
        const main = deferred();
        provider('shared', Promise.resolve());
        provider('main', main.promise);
        await registry.setTheme('sap_horizon_dark');
        await flushEffects();
        expect(mockSetTheme).not.toHaveBeenCalled();

        await registry.setTheme('sap_horizon');
        await flushEffects();
        main.resolve();
        await flushEffects();

        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon');
        expect(mockSetTheme.mock.calls.every(([theme]) => theme === 'sap_horizon')).toBe(true);
    });

    it('stops waiting for a destroyed package without reactivating it when its assets finish loading', async () => {
        const registry = TestBed.inject(Ui5ThemingService);
        const assets = deferred();
        const lazyPackage = provider('lazy', assets.promise);
        provider('active', Promise.resolve());
        await registry.setTheme('sap_horizon_dark');
        await flushEffects();
        expect(mockSetTheme).not.toHaveBeenCalled();

        lazyPackage.ngOnDestroy();
        await flushEffects();
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon_dark');
        mockSetTheme.mockClear();

        assets.resolve();
        await flushEffects();
        expect(mockSetTheme).not.toHaveBeenCalled();
    });

    it('resolves a provider theme request after its assets and UI5 theme application complete', async () => {
        await TestBed.inject(Ui5ThemingService).setTheme('sap_horizon_dark');
        const assets = deferred();
        const application = deferred();
        const packageProvider = provider('main', assets.promise);
        mockSetTheme.mockReturnValue(application.promise);
        let finished = false;
        const request = packageProvider.setTheme('sap_horizon_dark').then((supported) => {
            finished = true;
            return supported;
        });
        await flushEffects();
        expect(mockSetTheme).not.toHaveBeenCalled();
        expect(finished).toBe(false);

        assets.resolve();
        await flushEffects();
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon_dark');
        expect(finished).toBe(false);

        application.resolve();
        expect(await request).toBe(true);
        expect(finished).toBe(true);
    });
});
