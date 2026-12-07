---
'tessera-learn': patch
'create-tessera': patch
---

`tessera export` builds its zip with fflate instead of archiver, so a project installs fewer packages. fflate has no ZIP64 support, so exporting a package over 4 GiB now fails with an error.
