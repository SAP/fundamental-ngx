/**
 * Test-only Babel plugin: NestJS 12 ships ESM using `import.meta.url`, which has no meaning once Jest
 * transpiles it to CommonJS. Rewrite it to the equivalent file URL of the transpiled module.
 */
module.exports = function importMetaUrlPlugin() {
    return {
        visitor: {
            MetaProperty(path) {
                if (path.node.meta.name === 'import' && path.node.property.name === 'meta') {
                    path.replaceWithSourceString("({ url: require('node:url').pathToFileURL(__filename).href })");
                }
            }
        }
    };
};
