# V2 database migrations

Target database: the separate \`biz-snapshot-data\` D1 database only.

Before applying any migration:
1. Export / back up the live D1 database.
2. Inspect current columns and migration history.
3. Test the SQL against a staging copy with the current schema.
4. Apply only the missing additive migrations in order and validate the app data API after each step.

Do not run any V2 app-data migration against \`biz-snapshot-licenses\` or the production V1 database.

\`001_base44_compatibility.sql\` adds the extra V2 account, transaction, invoice and tax-year fields expected by the recovered frontend. The current V2 feature branch depends on account type mapping for Investment and PayPal choices. The migration has not been applied to the live database by this change.

\`002_auth_role.sql\` adds the role field required for admin-only tax-table maintenance.

The data API Worker source is not in this repository branch, so confirm that its entity mapping matches the schema before applying these changes.
