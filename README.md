![AI Sales Desk by Harpreet Singh Lab](assets/hsl-banner.png)

# AI Sales Desk

[![Sales Desk CI](https://github.com/harryin09-labs/AI-Sales-Desk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/harryin09-labs/AI-Sales-Desk/actions/workflows/ci.yml)

**9 specialized agents. One intelligent sales workspace.**

[![Try the offline demo](https://img.shields.io/badge/Try%20the%20demo-FFB547?style=for-the-badge)](https://harryin09-labs.github.io/AI-Sales-Desk/docs/) [![Download beta](https://img.shields.io/badge/Download-beta-18223C?style=for-the-badge)](https://github.com/harryin09-labs/AI-Sales-Desk/releases/tag/v1.0.0-beta.1)

AI Sales Desk is a multi-agent AI sales workspace that transforms raw enquiries into qualified leads, policy-checked reply drafts, follow-up plans and actionable sales intelligence.

## From scattered enquiries to a focused sales queue

**Problem → Solution → Benefit:** Stop losing track of scattered enquiries — nine specialized agent stages qualify leads, check reply drafts and plan follow-ups, giving your team more time for sales conversations.

| Problem | Why it exists | How AI Sales Desk helps |
| --- | --- | --- |
| Missed high-intent leads | Enquiries arrive in different channels and formats | A prioritized queue with scoring evidence |
| Inconsistent replies | Pricing, policies and tone are spread across messages and documents | Truth File, Brand Voice and policy checks |
| Forgotten follow-ups | Manual reminders and handoffs are easy to miss | Dated follow-up suggestions and call briefings |

## Who it helps

| Use case | Practical benefit |
| --- | --- |
| Real estate brokers | Separate rental and purchase enquiries, prepare site-visit conversations and brokerage responses |
| Small businesses and service providers | Organize inbound enquiries and prepare consistent drafts |
| Sales teams | Prioritize calls and review recurring objections |
| Agencies and consultants | Triage project enquiries and match requirements to service information |

## What could you save?

Illustrative scenario: 30 enquiries per day, five working days per week, six minutes of manual handling versus 90 seconds of assisted handling including review.

| Metric | Illustrative result |
| --- | ---: |
| Time reclaimed per day | 2 hours 15 minutes |
| Time reclaimed per week | 11 hours 15 minutes |
| Time reclaimed per four-week month | 45 hours |
| Monthly time value at ₹500/hour | ₹22,500 |

These are hypothetical assumptions, not measured benchmarks or guaranteed cash savings. Excludes setup and API costs. [Adjust your own assumptions in the calculator](https://harryin09-labs.github.io/AI-Sales-Desk/docs/#calculator).

**Public beta:** The offline demo uses local rules, fictional data and no Gemini requests. Live Gemini requires separate configuration and remains unverified. Human review is required before contacting customers.

## Try the offline synthetic demo

Open [ai_sales_desk.html](ai_sales_desk.html) in a browser from a local checkout. Select **Load fictional leads**, then **Run the agents**. Explore **Desk**, **Pipeline** and **Insights**. The eight fictional leads produce **5 hot, 1 warm and 2 cold**. Open [the static showcase](docs/index.html) for an illustrative processing-time calculator.

The demo uses local rules and requires no key, paid service or network access. External draft handoffs and AI media features are disabled in this mode.

[Watch the offline walkthrough](assets/offline-demo.mp4) to see enquiry intake, the nine-agent pipeline, lead prioritization, policy checks, follow-ups and insights.

| Desk | Pipeline | Insights |
| --- | --- | --- |
| ![Standalone app desk with fictional enquiries](assets/demo-desk.png) | ![All nine agents completed in the standalone app](assets/demo-pipeline.png) | ![Synthetic lead temperature chart and analytics](assets/demo-insights.png) |

## How the desk works

1. **Trigger** — Supply raw enquiries by pasting text or importing a CSV. The local adapter also supports voice note and screenshot intake.
2. **Runtime** — Run the standalone browser demo or start the loopback Node.js adapter for authenticated live Gemini requests.
3. **AI processing** — Nine sequential stages extract, qualify, draft, validate and summarize the enquiries.
4. **Result** — Prioritized leads, draft validation status, follow-up plans, a call briefing and loss insights. A person decides whether to contact a lead or create a calendar entry.

```mermaid
flowchart LR
    Input["Enquiries"] --> A["1. Intake"] --> B["2. Qualifier"] --> C["3. Objection Spotter"]
    C --> D["4. Offer Matcher"] --> E["5. Reply Writer"] --> F["6. Checker"]
    F --> G["7. Follow Up Planner"] --> H["8. Briefing"] --> I["9. Loss Analyst"]
    I --> Output["Lead queue, drafts, follow-ups and insights"]
    Rules["Truth File, Brand Voice, Objection Playbook"] --> D
    Rules --> E
    Rules --> F
```

- **Truth File** holds operator-entered facts, indicative rates, service areas, timings and commitments to avoid. Confirm actual listings and availability separately.
- **Brand Voice Pack** provides editable profiles and style examples with default and per-lead selections. Style examples do not authorize facts.
- **Objection Playbook** contains editable sample responses, language variants and policy restrictions. Check imports against your business rules.
- **Checker** records draft validation separately from execution. A corrected draft needs another check. A passing check is one input to owner review.
- **Working handoffs** include CSV export and, in live mode, opening WhatsApp drafts, email drafts and Google Calendar event templates. WhatsApp Business automation, Sheets sync and CRM sync are planned.

## Secure local operation

The runtime uses one HTML/CSS/JavaScript page and a zero-dependency Node.js 24 adapter. Python and Playwright are used for browser tests.

Start an offline HTTP session with:

```sh
node src/server.mjs
```

Open **http://127.0.0.1:8787**. For live operation, copy `.env.example` to `.env`, provide a Gemini authorization key and set a random local access token of at least 32 characters. [Gemini authorization key documentation](https://aistudio.google.com/docs/api-key)

Generate the token, save it privately in `.env` and start the adapter:

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
node --env-file=.env src/server.mjs
```

Click **Unlock live requests** and enter the local access token. The Gemini key stays on the server. The adapter binds to `127.0.0.1`, checks the browser origin and requires the access token for every AI request. An approved remote operator can use an authenticated port forward to the loopback service. [Security and data handling](SECURITY.md)

Live configuration defaults to Gemini 3.8 Flash for text and media and Gemini 3.8 Flash TTS for optional audio. Model access depends on the operator's Gemini project. The beta candidate uses mocked provider tests. [Gemini model reference](https://aistudio.google.com/docs/models)

## Testing

```sh
node --test tests/server.test.mjs
python -m pip install playwright==1.58.0
python -m playwright install chromium
python tests/browser_test.py
```

## Feedback and contributions

Try the fictional demo, [share feedback or report a reproducible issue](https://github.com/harryin09-labs/AI-Sales-Desk/issues), or star the repository if it is useful. Please never include real customer details, tokens or private business data in reports. Licensing is pending; redistribution and contribution terms are not yet established.

[Launch copy and demo recording script](docs/launch-copy.md)

## License and notices

License selection is pending owner approval. [Third-party notices](THIRD_PARTY_NOTICES.md) · [Changelog](CHANGELOG.md)
