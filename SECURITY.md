# Security and data handling

## Reporting a vulnerability

Contact the repository owner privately. If GitHub private vulnerability reporting is enabled, use the Security tab. Share the affected version, impact and a minimal description. Keep credentials and customer data out of public issues.

## Operational boundaries

- The offline app uses fictional examples, local rules and system fonts. The Pages build copies only the showcase, offline HTML and required branding images.
- Keep the Node adapter on loopback. Its same-origin JSON routes require a strong access token and limit request size, media types, request rate, concurrency and upstream time. The operator controls the configured models.
- Store secrets in the local environment or an ignored .env file. The browser keeps only the local access token in memory. The Gemini key stays server-side.
- Live processing sends relevant prompts, business rules and uploaded media to Gemini. Confirm organizational authorization and provider data terms before use. Browser storage can retain playbook and voice settings. CSV exports can contain operator-supplied data.
- Enquiries and AI responses are untrusted. The UI escapes displayed values, validates imports and neutralizes CSV formula cells. Checker combines model assessment with deterministic checks. It can miss unsupported wording, incorrect facts or prompt injection. Review drafts and current inventory before using them.
- Opening an external draft requires user action. The destination app controls sending or saving. Demo mode disables external handoffs.
- The adapter uses per-process request limits and a shared operator token for trusted local use or authenticated tunnels. Live provider behavior remains to be verified.
