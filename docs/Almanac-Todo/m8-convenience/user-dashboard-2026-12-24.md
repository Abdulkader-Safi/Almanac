---
id: "user-dashboard-2026-12-24"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-24T09:18:14.000Z"
modified: "2026-12-24T09:24:26.000Z"
labels: ["dashboard", "access"]
order: 65
---

# Let users open the dashboard for their own properties

A user can only ask through an AI app. Safi wants them to sign in too, see the saved numbers of the properties they were given, and change their own password. This changes the spec, which kept users out.

- [x] A user signs in on the same page as an admin and lands on their properties
- [x] They see only properties that are assigned to them and on. Any other one looks like it doesn't exist
- [x] No admin page, server action or API route works for them
- [x] Taking a property away, disabling the account or deleting it counts on the next click
- [x] They change their own password after giving the current one, and can sign out their AI apps with it
- [x] "Forgot password?" signs them in
- [x] The pages work on a phone and pass the accessibility scan
- [x] The spec says what users can do now

Done: the browser tests sign in as a user and try the admin pages, the API, an admin's button sent again and other people's properties.
