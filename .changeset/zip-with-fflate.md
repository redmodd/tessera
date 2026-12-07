---
'tessera-learn': patch
'create-tessera': patch
---

`tessera export` builds its zip with fflate instead of archiver, so a project installs fewer packages. fflate has no ZIP64 support, so an export now fails with an error when the package reaches 4 GiB, holds 65,535 files or more, or has a file of 4 GiB or more.
