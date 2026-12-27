---
'tessera-learn': minor
'create-tessera': minor
---

**Behavior change:** `tessera export` writes the SCORM, cmi5 or xAPI zip to an `exports/` folder in the course instead of the course folder itself. The zip is named `<title>-<version>-<standard>-<timestamp>.zip`, such as `my-course-1.0.0-scorm12-20261227T153012Z.zip`, and an export no longer deletes earlier zips. `tessera duplicate` leaves out `exports/` and copies your own zips. A web export still writes to `dist/`.

In an existing workspace:

- Add `/courses/*/exports` to `.gitignore`, in place of `/courses/*/*.zip` if it is there.
- Update any script that picks up the zip: match the standard, such as `exports/*-scorm12-*.zip`, and take the newest, because each export has a new name.
- Move or delete old exported zips in the course folders.
- If a course already has an `exports/` folder of your own, rename it: Git ignores it and `tessera duplicate` leaves it out.
- Change `build.outDir` if a `tessera.config.js` sets it to `exports`.
- Change `version` in `course.config.js` if it contains a slash or backslash: the export fails, because the version goes in the zip name.
