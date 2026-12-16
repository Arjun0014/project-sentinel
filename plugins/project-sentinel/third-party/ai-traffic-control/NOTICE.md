# AI Traffic Control

Parts of Sentinel Security are adapted from AI Traffic Control (https://github.com/akasecurity/ai-tc), commit
`bf619053ce80f72b3d65922ed6e4ee5f531e19cc`, Copyright 2026 AKA Security, under the Apache License 2.0 (see `LICENSE` beside
this file). Project Sentinel is not affiliated with AKA Security and is not endorsed by it.

What was taken, and how it was changed:

| Here | From there | Changed |
| --- | --- | --- |
| `hooks/features/security/validate.ts`: `entropyOf`, `isLuhn` | `packages/detections/src/validators/entropy.ts`, `luhn.ts` | Rewritten to this project's style; the thresholds are its own |
| `hooks/features/security/textRules.ts`: the forms of the issuers' tokens | `rules/secrets`, `rules/secrets-infra` | Rewritten with bounded repeats, literal hints and this project's own checks for placeholders; names and advice are its own |
| `hooks/features/security/calls.ts`: the callback, file-drop and metadata hosts, and the names of files that hold credentials | `rules/agent-egress`, `rules/command-risk` | Lists shortened and extended; matched on commands split by this project's own tokenizer instead of by pattern |

Nothing else of it is here: not its engine, its database, its dashboard or its reporting. The rest of Project Sentinel is
under the MIT License (`LICENSE` in the plugin's folder).
