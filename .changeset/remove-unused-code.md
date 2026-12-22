---
'tessera-learn': patch
---

Removed unused internal code, and the unused types `AuditOptions` and `ImpactLevel` from `tessera-learn/plugin`. The xAPI queue warning no longer suggests batching statements, which `useXAPI()` does not support.
