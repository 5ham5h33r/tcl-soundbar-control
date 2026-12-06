# Contributing

Use descriptive feature/, fix/, docs/, or chore/ branches. Explain observable behavior in the pull request and run:

```text
npm ci
npm run check
python -m unittest discover -s desktop/tests -v
```

Wait for the Check and Windows executable workflows before squash-merging into main. Keep local main synchronized with origin/main.

Protocol changes need evidence: APK version/hash and inspected method, device report, or reviewed Bluetooth capture. Add independent known packet tests when wire behavior changes. Do not copy app assets or decompiled implementation.

Keep APKs, firmware, credentials, identifiers, private captures, and tools out of Git. Static analysis belongs under .research/ and temporary verification output under artifacts/. Simulated tests are not hardware verification.
