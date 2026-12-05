# Concept Photography Workspace

The admin and employee portals run on one Node.js 24+ server with SQLite. The application serves the website, authenticated API, private calendars and reminders from the same origin.

## Cloud deployment direction

The owner has superseded the office-hosting plan. Production must run entirely on an independent online host, with persistent private storage and HTTPS at `https://workspace.conceptphotography.co.in`. The office computer, office router, Windows startup tasks and local tunnel are not production dependencies.

This branch is a cleanup candidate, not a deployed or approved cloud release. Do not merge into live main, change existing DNS or retire legacy services before the approved migration and acceptance gates. See [Cloud preparation and acceptance](docs/CLOUD_DEPLOYMENT.md).

## Development and verification

From a reviewed checkout with Node.js 24 or newer:

```sh
npm ci
npm run demo
npm run verify:release
```

The demo uses isolated synthetic data and is not a production installation. The release verification runs the core test suite, dependency audit, Pages build and synthetic migration. The existing Pages launcher is optional and is not a backend host. The live Pages and Supabase services must remain unchanged until an explicit cutover.

## Recovery and documentation

- [Cloud preparation](docs/CLOUD_DEPLOYMENT.md)
- [Migration tooling](docs/MIGRATION.md)
- [Account management](docs/ACCOUNT_MANAGEMENT.md)
- [Font license](docs/FONT_LICENSES.md)
- [Previous Windows release and instructions](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.4)

Older office-centric handover, setup, acceptance and operations documents retained in this branch are historical, not authorization to perform a Windows rollout. Their database recovery and migration principles remain useful; follow the cloud preparation document for current deployment gates. Never publish real records, private files, secrets or licensed font archives in this public repository.
