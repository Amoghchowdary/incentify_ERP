# INCENTIFY ERP V13 — GitHub Pages public frontend ONLY

Owner: `Amoghchowdary/incentify_ERP`.

`npm run preflight` checks V13 source, transport, UI, static site and absence of private backend files.

Publish only this directory. It does **not** include the full private Apps Script backend (`Code.js`), Google Sheets, MailApp credentials, or MCP gateway. The private Apps Script account `incentifyprivatelimited@gmail.com` must deploy V13 before this frontend can publish successfully; the GitHub Actions health gate enforces this.

After a successful deploy, test real OTP, quotation create/edit/convert, invoice create/delete, and Finance against the live Google Sheets account. Do not assume a green CI build verifies business workflows.
