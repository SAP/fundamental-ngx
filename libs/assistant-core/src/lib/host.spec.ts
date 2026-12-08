import { isLocalhostRequest } from './host';

describe('isLocalhostRequest', () => {
    it.each(['http://localhost:4200/api/chat', 'http://127.0.0.1:3333/api/chat', 'http://[::1]:3333/api/chat'])(
        'accepts %s',
        (url) => {
            expect(isLocalhostRequest(new Request(url))).toBe(true);
        }
    );

    it.each(['https://preview.example.test/api/chat', 'http://localhost.attacker.test/api/chat'])(
        'rejects %s',
        (url) => {
            expect(isLocalhostRequest(new Request(url))).toBe(false);
        }
    );
});
