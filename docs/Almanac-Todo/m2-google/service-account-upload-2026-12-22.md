---
id: "service-account-upload-2026-12-22"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:33:35.000Z"
labels: ["m2", "google", "FR-GOOG-03"]
order: 14
---

# Service account upload

Add a connection from a service account JSON key.

- [x] `POST /api/google-connections/service-account`
- [x] Validate the key before saving
- [x] Discover its granted properties

> [!check] Done when
> An uploaded key lists its properties and is stored encrypted.

> [!info] Design
> Figma nodes: 24:4892, 24:5114, 24:5338.

The key is tried with Google before it is saved, and only the email, private key and key ID are kept. Tested with a generated key and a stand-in for Google, not yet with a real service account. The upload screen comes with [[Connections admin view]].
