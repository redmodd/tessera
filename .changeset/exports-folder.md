---
'tessera-learn': minor
'create-tessera': minor
---

**Behavior change:** `tessera export` writes the SCORM, cmi5 or xAPI zip to an `exports/` folder in the course instead of the course folder itself. An export replaces a zip of the same name and no longer deletes any others, so packages of earlier versions stay until you delete them. `tessera duplicate` leaves out `exports/` and copies your own zips. A web export still writes to `dist/`.

In an existing workspace:

- Add `/courses/*/exports/` to `.gitignore`, in place of `/courses/*/*.zip` if it is there.
- Update any script that picks up the zip.
- Move or delete old exported zips in the course folders.
- If a course already has an `exports/` folder of your own, rename it: Git ignores it and `tessera duplicate` leaves it out.
- Change `build.outDir` if a `tessera.config.js` sets it to `exports`.
