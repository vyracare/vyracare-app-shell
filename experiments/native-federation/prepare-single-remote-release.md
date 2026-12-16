# Local single remote selection from a GitHub Actions artifact

`prepare-single-remote-release.cjs` reads the original aggregate GitHub Actions ZIP and extracts only the requested remote into a new local directory. It verifies the expected archive SHA-256, captured `develop` SHA, package provenance, each package file hash, the digest binding for `artifact-provenance.json`, and the corresponding versioned Dev plan. The adapter does not accept a separate extracted directory, upload files, or call AWS.

```text
node experiments/native-federation/prepare-single-remote-release.cjs dashboard <develop-sha> <artifact.zip> <sha256-of-zip> <new-output-directory> <artifact-id>
```

The parser supports the classic single-volume ZIP format used by the current GitHub Actions artifact: stored or DEFLATE entries, at most 20,000 entries, 128 MiB per expanded file, and 512 MiB expanded total. It rejects ZIP64, encryption, unsupported compression methods, unsafe or duplicate paths, invalid offsets, bad CRCs, and overlapping local records. This format restriction is intentional; it is not a generic archive or deployment validator.

Validation was run against Actions artifact `17014480585`, run `49825644621`, using the ZIP SHA-256 `aa2bf3b9222cf5cd8c4674797412cd695075322f14a6268ee756c2debc581cd1`. The selected Dashboard source was `acda6282b8b0d4870272cb5fea2e16db8c322372`. The adapter verified 64 payload files, a 65-file Dev plan, and the plan digest `197f8beb7c8ca04d1709e3659104c05b5d35f5175ad6bc8f5d4dc65c1bdbf33d`. The selected output was kept under the local temporary directory; nothing was uploaded.

This experiment does not verify AWS write permissions, S3/CDN behavior, CORS, pointer promotion, rollback, authentication, or an environment deployment.
