/**
 * `@jerome-benoit/sap-ai-provider` publishes its AI SDK 7 entrypoint only through the package `exports` map
 * (`./v4`). This library and `apps/chatbot` compile with `moduleResolution: "node"`, which ignores `exports`,
 * so TypeScript cannot find the types. Re-export them from their real file; runtime resolution is unaffected.
 */
declare module '@jerome-benoit/sap-ai-provider/v4' {
    export * from '@jerome-benoit/sap-ai-provider/dist/index-v4';
}
