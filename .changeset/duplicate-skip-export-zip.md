---
'tessera-learn': patch
---

`tessera duplicate` no longer copies zips that sit directly in the course folder, where `tessera export` writes its package. A zip in a subfolder, such as a download in `assets/`, is still copied.
