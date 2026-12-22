---
id: "encryption-helpers-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:17:31.000Z"
labels: ["m2", "security", "NFR-02"]
order: 10
---

# Encryption helpers

AES-256-GCM with Node `crypto`, keyed by `ALMANAC_ENCRYPTION_KEY`.

- [x] Encrypt and decrypt with a random IV per value
- [x] Refuse to start on a missing or wrong-length key
- [x] Unit tests, tampered ciphertext included

> [!check] Done when
> Round trip passes and a changed byte fails to decrypt.
