# INCENTIFY ERP V13.1 — PUBLIC GITHUB FRONTEND

This is the GitHub Pages frontend only, owned by Amoghchowdary. The private Google Apps Script Code.js and Google Sheets database belong to incentifyprivatelimited@gmail.com and MUST NOT be published in this repository.

Changes: optional invoice signature labels, customer service subscriptions and recurring invoice drafts, 5 MiB JSON request cap in the separately deployed backend, corrected catalogue sync. No design overhaul.

Run `npm run preflight` before commit. The workflow additionally gates on live administrator-side Apps Script health version 13.1.0. The backend is not deployed by GitHub Actions.

# INCENTIFY ERP V13 — GitHub Pages public frontend ONLY

Owner: `Amoghchowdary/incentify_ERP`.

`npm run preflight` checks V13 source, transport, UI, static site and absence of private backend files.

Publish only this directory. It does **not** include the full private Apps Script backend (`Code.js`), Google Sheets, MailApp credentials, or MCP gateway. The private Apps Script account `incentifyprivatelimited@gmail.com` must deploy V13 before this frontend can publish successfully; the GitHub Actions health gate enforces this.

After a successful deploy, test real OTP, quotation create/edit/convert, invoice create/delete, and Finance against the live Google Sheets account. Do not assume a green CI build verifies business workflows.
