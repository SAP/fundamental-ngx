# Properties File Validation

The `i18n-manage` validator checks translation `.properties` files for syntax errors and suspicious content. Maintainers run it from a trusted checkout; the fork PR contributes properties data only.

## Maintainer process

1. Review the fork PR's `.properties` diff. For validation before merge, place the candidate properties files in a clean checkout of `main` and run the command below. Do not run scripts or builds from the fork checkout.
2. Resolve properties validation errors with the contributor or translation team before merging. Validation also checks existing TypeScript translations and consistency, so review the full output.
3. After merging the properties PR, update a clean checkout of `main` and run `sync` to generate TypeScript files. Review those files and open a separate PR.
4. Run `validate` again on the generated-TS PR.

```bash
# Read-only validation of properties and existing TypeScript
yarn nx run i18n:i18n-manage --command=validate --skip-nx-cache

# Generate TypeScript after the properties PR is merged
yarn nx run i18n:i18n-manage --command=sync
```

There is no dedicated GitHub Actions workflow for fork i18n validation or generation. The `validate` command does not correct properties or write generated files; `sync` writes the generated TypeScript files.

## Validation checks

| Check                   | Behavior                                                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keys                    | Must be nonempty and use only `a-z`, `A-Z`, `0-9`, `.`, `-`, and `_`.                                                                                |
| Suspicious content      | Rejects patterns such as script tags, `javascript:`, event handlers, shell substitutions, path traversal, null bytes, and prototype-pollution names. |
| Value length            | Rejects values longer than 10,000 characters.                                                                                                        |
| Syntax                  | Non-comment lines must use `key=value` format. Control characters produce warnings.                                                                  |
| Comments and ICU braces | Checks required properties comments and balanced braces in candidate properties values.                                                              |

The `validate` operation checks properties syntax and security, required comments, and candidate-properties ICU braces before checking existing TypeScript translations. It then checks translation keys and interface consistency. A properties error stops validation before the TypeScript checks.

## Limits and tests

Content checks are pattern-based safeguards, not a sandbox or a complete defense against malicious input. The ICU check counts balanced braces; it does not validate full MessageFormat grammar, argument names, quoting, or plural/select branches.

Validator tests are in `libs/nx-plugin/src/executors/i18n-manage/utils/properties-validator.spec.ts`. Operation tests, including candidate ICU checks, are in `libs/nx-plugin/src/executors/i18n-manage/operations/validate.spec.ts`. When changing suspicious patterns, add a test for the new case and update the pattern documentation.

## References

- Validator: `libs/nx-plugin/src/executors/i18n-manage/utils/properties-validator.ts`
- Validation operation: `libs/nx-plugin/src/executors/i18n-manage/operations/validate.ts`
- i18n-manage commands: `libs/nx-plugin/src/executors/i18n-manage/README.md`
