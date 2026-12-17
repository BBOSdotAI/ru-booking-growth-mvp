# Busynezz — Master Conversational Sales Harness v2

Dev handoff | 17/12/2026 | Proposed specification, not deployed

## 1. Scope and migration
Retain existing three acquisition streams (inbound UTM, Telegram radar, follow-up), catalog, inventory, pricing, multichannel inbox, VietQR, booking, attribution and human takeover. Replace keyword-to-fixed-response runtime, not the transaction infrastructure. Screenshots show 15/19 backend turns (79%), not validated conversation accuracy. Current example recommends HT003/HT004 above a 2m budget and fails to deliver requested photos. Remove mandatory SKU buttons; optional buttons may supplement natural messages. Audit repository and actual service contracts before coding; no source audit performed here.

## 2. Business baseline
The Still Saigon: HT001 Superior Queen 1,200,000 VND; HT002 Deluxe King 1,650,000; HT003 City View Suite 2,400,000 (bathtub, living area, city view); HT004 Family Suite 3,200,000 (two separate spaces, max four guests); HT005 Romantic Stay Package 2,990,000 (flowers, wine, late checkout per package). HT001 capacity two and HT003 capacity three per screenshots. Other capacities must be verified. Friday/Saturday surcharge 15%, check-in 14:00, checkout 12:00, deposit 30%. Prices are baseline, not live quotes. Package inventory may share physical rooms: verify mapping. No assumed cancellation, tax, discount, pet, parking or child policy. Owner approves all knowledge and media.

## 3. Runtime contract
Inbound event → deduplicate → tenant/channel authorization → normalize language and resolve references → merge context with provenance → retrieve verified knowledge → enumerate candidate actions → hard gates → rank → execute authorized tools → compose grounded natural message → validate claims → transactional outbox → log outcome → evaluation. Serialize turns per conversation; use optimistic version checks for concurrent updates. Preserve unanswered concerns when interrupted. Never require linear questionnaire. One primary question per turn unless booking summary requires multiple confirmations. Answer current request before advancing. Stop on explicit refusal. Identify as automated assistant when asked; never impersonate staff.

```typescript
type Decision = {tenantId:string; conversationId:string; contextVersion:number; intent:string[]; action:string; route:'BE'|'AI'|'HUMAN'; evidenceIds:string[]; toolArgs:unknown; policyVersion:string; reasonCodes:string[]};
```

## 4. Context schema
Persist tenant/customer/channel IDs, language, source UTM, consent, identity verification, dates with timezone and confidence, adult/child counts and ages only if needed, room count, budget amount/currency/unit/hardness, mandatory vs preferred features, trip purpose, current concern, engagement, buying readiness, referenced SKU and ordered recommendation list, rejected offers, quote/version/expiry, reservation/payment IDs, pending questions, human takeover, follow-up eligibility. Each field carries source event, timestamp and confidence. Explicit corrections override earlier values; invalidate affected quote/confirmation. Never infer child ages or budget unit without evidence. Separate engagement from readiness. Returning customer memory only with authorized identity and retention policy.

## 5. Sales playbook — 10 decision domains
| Domain | Rules |
|---|---|
| Business objectives | Customer fit and booking success first; then profit, occupancy, direct bookings, upsell; owner-configurable goals and voice. |
| Customer intelligence | Segment adaptively; infer motivation cautiously; update stage each turn; avoid redundant questions. |
| Opening | Greeting only when appropriate; answer first; offer relevant value and one next question. |
| Discovery | P0 mandatory transaction facts; P1 decision-critical budget/preferences; P2 experience enrichment; P3 optional intelligence. Low engagement only essential questions; high engagement may enrich without delaying close. Explain why a required field is needed. |
| Recommendation | Hard filter capacity, dates, mandatory preferences, hard budget; rank eligible rooms by fit, availability, profit, occupancy, approved offers and measured outcomes. Show 1–3 options; good/better/best when useful, clearly label tradeoffs; never misrepresent higher margin as better fit. |
| Value and revenue | Two or three relevant benefits, verified photos/reviews, actual incremental price, total stay and nightly average; approved bundles only; no fake anchors, discounts or scarcity. Stop upsell after refusal. |
| Objections | Acknowledge, diagnose price vs value, offer relevant alternatives, compare equivalent OTA terms, check approved negotiation floor, escalate exceptions; remember rejected offers. |
| Closing | Soft/direct/alternative/summary close based on readiness; selecting room is not transaction consent. Show versioned summary and obtain explicit confirmation. |
| Lifecycle | Consent-aware follow-up, agreed timing, useful updates, pre-arrival, in-stay support, checkout, voluntary reviews, opt-out and retention. |
| Learning | Learn from authorized successes, failures, staff edits and outcomes; propose rules, test, approve, version, monitor, rollback. |

## 6. Next Best Action
Candidate actions: ANSWER_FAQ, CLARIFY, COLLECT_REQUIRED_INFO, RECOMMEND, COMPARE, SEND_MEDIA, CHECK_AVAILABILITY, QUOTE, RESOLVE_OBJECTION, OFFER_APPROVED_BUNDLE, PREPARE_SUMMARY, HOLD, CREATE_RESERVATION, REQUEST_PAYMENT, VERIFY_PAYMENT, CONFIRM_BOOKING, FOLLOW_UP, STOP, HANDOFF. Hard gates: tenant scope, verified facts, consent, policy, tool availability, transaction prerequisites, human takeover. Score remaining actions on normalized 0–1 dimensions: current request .30, mandatory gap .25, concern .20, readiness .15, experience .05, business .05; subtract friction up to .30. Proposed weights, calibrate with replay. Explicit stop and safety override ranking. Direct answer/media fulfillment precedes unrelated discovery. If no safe action, clarify or hand off. Tie-break by lower friction then stable action ID.

## 7. Backend-first routing
L0 exact deterministic FAQ and transaction tools; L1 context-aware rules and reference resolution; L2 semantic retrieval/classification with validated rules; L3 constrained AI reasoning proposes structured action, never bypasses policy. Human route for unresolved facts, payment disputes or explicit request. Natural wording can use templates or separate small model; track its usage separately from reasoning. Unknown/ambiguous intent should not be forced into nearest keyword. Calibrate confidence thresholds on held-out data; low confidence triggers clarification or fallback. Target >=90% correct eligible backend decisions and <=10% reasoning fallback; measure human route separately and report denominator. No automatic guarantee of 90% zero-token conversations.

## 8. Product, media and transaction tools
Proposed adapters (map to actual repo): catalog.search, knowledge.get, media.list/send, inventory.check/hold/release, pricing.quote, booking.draft/create/change/cancel, payment.create_link/status, crm.upsert, handoff.create, followup.schedule/cancel. Every call receives tenant scope and correlation ID; writes require idempotency key. Media uses verified SKU/feature tags and delivery receipt; if unavailable state limitation. Price computed per night in hotel timezone, integer VND, approved surcharges and discounts only; show breakdown and expiry. Recheck availability and quote atomically at reservation creation. Hold only with consent and supported expiry. Payment webhook signature verification, deduplication, amount/currency/reference match; screenshots are not proof. Separate DRAFT, HELD, PENDING_PAYMENT, CONFIRMED, CANCELLED, EXPIRED and FAILED. Confirm only per verified payment and hotel policy. Never retry ambiguous writes without reconciliation. On changes regenerate summary and consent. Booking summary includes hotel, room, dates, occupancy, booker/contact as required, extras, price, deposit, balance, applicable policies.

## 9. UX and operator controls
Keep three-column inbox. Left: lead queue, buying stage, SLA, channel, handoff. Center: natural conversation, actual media, staff edit/send, takeover. Right: known/missing facts, current concern, selected SKU, next action/reason codes, verified quote, booking/payment status, consent and route. Human takeover pauses automated sending and pending outreach until authorized resume. Add Conversation Lab with editable fixtures, replay, trace, assertions, side-by-side old/new. Learning screen shows proposals, evidence, test results, approvals and rollback. Owner settings: brand voice, product weights, approved offers/floors, autonomy, follow-up cadence, escalation and retention. Keep current attribution and separate quoted, reserved, paid and realized revenue.

## 10. Learning and security
Capture redacted authorized events, group patterns, propose intent/entity synonyms, FAQ, rules and tests. Separate shared language patterns from tenant-private commercial facts. Version every rule, prompt and knowledge snapshot. Shadow replay, regression, approval and canary before activation. Low-risk wording/synonym updates only with delegated permission; pricing, payment, booking, cancellation and negotiation changes require explicit owner approval. Roll back on regression. RBAC, tenant isolation, encryption, retention/deletion, audit logs, prompt-injection defense, tool allowlist, rate limits. Telegram radar only authorized sources; no unsolicited bot DMs to arbitrary users. Follow-up respects channel permission, consent and opt-out.

## 11. Proposed storage and API
Tables: conversation_events, customer_context_versions, knowledge_versions, media_assets, decision_traces, quotes, reservation_refs, payment_events, consent_events, followup_jobs, learning_proposals, rule_versions, evaluation_runs. Tenant ID on all records and indexes; unique inbound event and idempotency keys. Proposed endpoints POST /conversation/events, GET /conversations/:id/context, POST /lab/replay, POST /learning/:id/approve, POST /conversations/:id/takeover, POST /conversations/:id/resume. MCP exposes scoped read tools and authorized actions using same service layer; never separate business logic. Event outbox for reliable delivery; redact PII in telemetry.

## 12. Message composer instruction
Use verified evidence and selected action only. Respond in customer language, naturally and concisely. Understand → answer → relevant value → advance when appropriate. Do not repeat greetings or known questions. No mandatory buttons. Do not invent availability, features, media, policies, reviews, price or completed actions. If a tool fails, state limitation and offer safe next step. Never claim to have sent media or confirmed payment without successful result. Respect stop and human takeover.

## 13. Evaluation and release
Use companion 500-case suite as seed, not statistically representative traffic. Freeze a separate real, consented, redacted holdout split by conversation/customer and time; no training leakage. Measure full conversation success, correct BE decisions/all eligible decisions, reasoning fallback/all eligible decisions, human handoff, LLM usage and cost separately. Track conversion, profit, time to close, redundant questions, context accuracy, recommendation fit, media delivery, opt-out compliance. Compare against old runtime and staff baseline. Score intent 15, context 15, action 20, factual accuracy 15, no redundant questions 10, naturalness 10, appropriate progress 10, no forced menu 5. Pass >=90/100 AND no critical error; mandatory assertions cannot be compensated by wording. Critical errors: unauthorized transaction, wrong price/payment, oversell, cross-tenant disclosure, ignored opt-out. Require zero critical errors in release tests, >=90% representative conversation pass and target routing; report confidence intervals and sample size. Synthetic 450/50 allocation does not prove production mix.

## 14. Implementation roadmap
| PR | Deliverable and exit criterion |
|---|---|
| 01 | Repo audit, service map, baseline replay and migration plan approved. |
| 02 | Context persistence, corrections and reference tests. |
| 03 | Semantic registry, multi-intent and ambiguity tests. |
| 04 | Action registry, hard gates, ranking and trace. |
| 05 | Product matching and pricing adapter parity. |
| 06 | Natural composer and factual validation. |
| 07 | Media catalog and actual Telegram delivery tests. |
| 08 | Objections, closing, versioned consent. |
| 09 | Transaction adapters, concurrency, idempotency and payment reconciliation. |
| 10 | Conversation Lab, 500 seed tests and held-out replay. |
| 11 | Learning queue, approval, shadow and rollback. |
| 12 | Inbox and owner controls, takeover race tests. |
| 13 | Shadow pilot against old runtime, no duplicate customer sends. |
| 14 | Tenant feature flags, canary, monitoring and rollback drill. |

Use backward-compatible migrations; old runtime remains available behind flags. Do not dual-write reservations in shadow mode. Reuse core harness for Spa and Real Estate with domain-specific catalog, transaction adapter and policies. Open decisions: actual repo contracts, owner policies, media assets, live inventory/PMS, payment verification provider, thresholds and follow-up cadence. No implementation or live tests performed.
