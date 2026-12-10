import { preferSpecificSources } from './chat-handler';

describe('preferSpecificSources', () => {
    const generic = { selector: 'fd-dialog', docsUrl: 'https://sap.github.io/fundamental-ngx/' };
    const specific = { selector: 'fd-dialog', docsUrl: 'https://sap.github.io/fundamental-ngx/#/core/dialog' };

    it('drops bare docs-site links when a component page is available', () => {
        expect(preferSpecificSources([generic, specific])).toEqual([specific]);
    });

    it('keeps the bare link as a last resort', () => {
        expect(preferSpecificSources([generic])).toEqual([generic]);
    });

    it('treats the link without a trailing slash as bare too', () => {
        const bare = { selector: 'fd-dialog', docsUrl: 'https://sap.github.io/fundamental-ngx' };
        expect(preferSpecificSources([bare, specific])).toEqual([specific]);
    });
});
