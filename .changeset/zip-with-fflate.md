---
'tessera-learn': minor
---

`tessera export` builds its zip with fflate instead of archiver, so a project installs fewer packages. fflate has no ZIP64 support, so an export now fails with an error when the package or one of its files is over 4,294,967,294 bytes (just under 4 GiB), or the package holds more than 65,534 files. A failed export keeps the previous zip.
