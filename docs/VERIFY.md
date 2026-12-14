# Verification

Run the complete release-readiness gate from the repository root:

```sh
npm run release:check
```

This runs the same sequence used by CI:

1. `npm run check` — validate package contents and metadata.
2. `npm test` — run the test suite.
3. `npm run smoke` — exercise the CLI against the sample repository.
4. `npm run package:smoke` — verify the packed package can be installed and used.

To run an individual check while iterating, use the corresponding command above.
