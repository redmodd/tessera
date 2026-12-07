---
'tessera-learn': minor
---

`tessera export` builds its zip with fflate instead of archiver, so a project installs fewer packages. A failed export keeps the previous zip. A broken symlink in the course's files is left out of the export instead of failing it.
