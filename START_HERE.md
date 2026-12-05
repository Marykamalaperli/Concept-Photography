# Start with Concept Photography

The production target is now an independent online host at `https://workspace.conceptphotography.co.in`, with no company-computer hosting dependency.

1. Read [Cloud preparation and acceptance](docs/CLOUD_DEPLOYMENT.md).
2. Verify an eligible cloud host with persistent storage and an independent backup destination before configuring production.
3. Use a reviewed release and validate the migration with synthetic data before touching live records.
4. Keep the current Bluehost nameservers, main website, other subdomains, mail and legacy services unchanged. Add only a new workspace record after confirming it is unused and the new endpoint is ready.
5. Complete HTTPS, restore, authentication and employee acceptance tests before the owner approves cutover.

The Windows hosting scripts are retired from this candidate. For recovery of the existing office rehearsal, use the unchanged [v1.0.0-rc.4 tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.4) and preserve its database and attachment backups. No local files are deleted by checking out this cloud candidate on GitHub.
