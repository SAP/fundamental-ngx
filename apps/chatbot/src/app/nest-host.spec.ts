import { DEFAULT_PORT, isLoopbackAddress, nestHost, resolveTrustProxyHops } from './nest-host';

describe('nestHost', () => {
    const originalEnv = { NODE_ENV: process.env.NODE_ENV, PORT: process.env.PORT };
    const localRequest = (): Request => new Request('http://localhost:4200/api/chat');

    afterEach(() => {
        process.env.NODE_ENV = originalEnv.NODE_ENV;
        if (originalEnv.PORT === undefined) {
            delete process.env.PORT;
        } else {
            process.env.PORT = originalEnv.PORT;
        }
    });

    it('treats a loopback socket addressing localhost outside production as local development', () => {
        process.env.NODE_ENV = 'development';
        expect(nestHost.isLocalDevelopment(localRequest(), { remoteAddress: '::1' })).toBe(true);
    });

    it('never treats production as local development', () => {
        process.env.NODE_ENV = 'production';
        expect(nestHost.isLocalDevelopment(localRequest(), { remoteAddress: '127.0.0.1' })).toBe(false);
    });

    it('rejects a non-loopback socket even with a localhost Host header', () => {
        process.env.NODE_ENV = 'development';
        expect(nestHost.isLocalDevelopment(localRequest(), { remoteAddress: '10.0.0.5' })).toBe(false);
    });

    it('rejects a loopback socket addressing a public host name', () => {
        process.env.NODE_ENV = 'development';
        expect(
            nestHost.isLocalDevelopment(new Request('https://assistant.example.test/api/chat'), {
                remoteAddress: '127.0.0.1'
            })
        ).toBe(false);
    });

    it('defaults the MCP URL to its own loopback port, honouring PORT', () => {
        delete process.env.PORT;
        expect(nestHost.defaultMcpUrl(localRequest())).toBe(`http://127.0.0.1:${DEFAULT_PORT}/api/mcp`);
        process.env.PORT = '4444';
        expect(nestHost.defaultMcpUrl(localRequest())).toBe('http://127.0.0.1:4444/api/mcp');
    });

    it.each([
        ['127.0.0.1', true],
        ['::1', true],
        ['::ffff:127.0.0.1', true],
        ['192.168.1.2', false],
        [undefined, false]
    ])('isLoopbackAddress(%s) → %s', (address, expected) => {
        expect(isLoopbackAddress(address)).toBe(expected);
    });

    it.each([
        [undefined, 0],
        ['', 0],
        ['0', 0],
        ['1', 1],
        [' 2 ', 2],
        ['5', 5],
        ['6', 0],
        ['-1', 0],
        ['1.5', 0],
        ['abc', 0]
    ])('resolveTrustProxyHops(%j) → %s (anything but 0-5 trusted hops is ignored)', (value, expected) => {
        expect(resolveTrustProxyHops({ TRUST_PROXY_HOPS: value })).toBe(expected);
    });
});
