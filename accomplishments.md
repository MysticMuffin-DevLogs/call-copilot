# Daniel McKenna — Accomplishments & Experience

> Knowledge base for the call copilot. Each entry is one story the AI can pull from.
> Keep entries short and specific. Fill every `TODO`. Real numbers beat adjectives.
> Tags help retrieval — add any keyword an interviewer might use.

---

## Quick Facts

- **Current role:** Solution Architect, Trustly (pay-by-bank / open banking), 2026 – present
- **Previous:** Senior Engagement Manager, Trustly, 2021 – 2026; Integration Specialist, Global Payments Integrated, 2019 – 2021
- **Years in payments/implementation:** 8+
- **Revenue impact:** $27M+ ARR as Engagement Manager; $10M+ ARR as Solution Architect
- **Domains:** REST/SOAP APIs, bank-to-bank payments, ACH, NACHA rules and return codes, real-time payments (RTP) / instant payouts, card rails, payment gateways, PCI-DSS, tokenization, risk/fraud data
- **Verticals:** Gaming (primary), enterprise
- **Tools:** Salesforce, Postman, Jira, Confluence, GitHub, HubSpot, Claude (AI skills/automation), Chrome extensions, Node.js
- **Education:** B.S. Software Development (in progress), BYU-Idaho; DevPoint Labs; DevMountain
- **Career goal:** Director of Solutions / Implementations

---

## Story Template (copy for new entries)

### [Short title]
- **Role / Company / When:**
- **Tags:**
- **Situation:** What was going on? Who was the client?
- **Problem:** What was broken, slow, risky, or at stake?
- **Action:** What did *I* do? (decisions, tech, who I worked with)
- **Result:** Outcome with numbers ($, %, hours, days, # clients)
- **Lesson / What I'd say in an interview:** One sentence takeaway.

---

## Leadership & Ownership

### Took Over Real-Time Payments (RTP) Instant Payouts Launch — Product, Solution, and Implementation
- **Role / Company / When:** Senior Engagement Manager, Trustly, within ~1 month of being hired (2021)
- **Tags:** RTP, real-time payments, instant payouts, gaming, ownership, product management, leadership, ambiguity, stepping up, cross-functional, engineering, launch, process design, client retention
- **Situation:** Trustly's product team was preparing to support Real-Time Payments (RTP) for payouts — merchants (mostly gaming) sending money back to consumers, deposited in their bank account within seconds. Mid-project, the product owner left, the engagement manager working it left the company, and the solution architect team didn't exist yet.
- **Problem:** A high-priority launch with no owner, several high-end gaming merchants waiting on it, and client relationships at risk if it stalled.
- **Action:**
  - Stepped into the product owner role: worked directly with engineering to make sure RTP payouts were built correctly for merchant needs.
  - Designed the instant payout solution for several high-end gaming merchants.
  - Implemented it with the merchants myself.
  - Built the full internal and external process for RTP payouts from scratch (how our teams support it and how merchants onboard to it).
- **Result:** Every Trustly gaming client was enabled for RTP instant payouts. Saved at-risk client relationships and grew revenue with gaming clients. TODO — # of merchants enabled, payout volume, or revenue tied to RTP.
- **Lesson:** When there's a gap in ownership, I step in and own the whole problem — product, solution, and delivery — instead of waiting for someone to be assigned.

### Built Trustly's Implementation Process — Pre-Sales to Go-Live
- **Role / Company / When:** Senior Engagement Manager, Trustly, starting at hire (2021)
- **Tags:** process design, implementation lifecycle, onboarding, pre-sales to go-live, time-to-live, scalability, internal enablement, operations, playbook
- **Situation:** When I joined, I was tasked with building the internal process for implementing and deploying merchants.
- **Problem:** Merchant deployments needed to move faster, and the handoff from pre-sales through integration to go-live needed to be seamless for both internal teams and merchants.
- **Action:** Designed and built the internal implementation process end to end — from pre-sales handoff through discovery, integration, testing, and go-live — so internal teams had a repeatable way to onboard merchants. TODO — key pieces (checklists, templates, kickoff process, Jira/Confluence playbooks?).
- **Result:** Faster merchant deployments and a smoother integration experience from pre-sales to go-live. This framework supported the $27M+ ARR in onboarding. TODO — time-to-live before vs. after, # merchants onboarded with it.
- **Lesson:** A good process scales a team — it lets every implementation go well, not just the ones I personally run.

---

## Solution Architecture — Trustly (2026 – present)

### Designed Dynamic Pricing for Gaming Clients Based on Player Tenure
- **Role / Company / When:** Solution Architect, Trustly, first few weeks in the role (2026)
- **Tags:** pricing, dynamic pricing, gaming, revenue, solution design, consultative selling, client discovery, win-win, commercial strategy, retention
- **Situation:** Some of our biggest gaming clients wanted to change how they processed payments. I was tasked with finding a solution that would save them money and grow revenue for Trustly.
- **Problem:** Through discovery calls, I learned clients didn't want to pay a premium on their most valuable, loyal players just to guarantee those transactions — the risk of a long-tenured player is much lower than a brand-new one.
- **Action:** Designed a dynamic, tenure-based pricing model: lower fees for loyal, established players and higher fees for new players, with fees stepping down as each player's tenure grows.
- **Result:** Clients saved money on their best players; Trustly gained revenue and more transaction volume on its platform. TODO — # clients adopted, % fee savings, volume or revenue lift.
- **Lesson:** Listening for what the client actually cares about let me design a deal where both sides win, instead of just negotiating price.

### $10M+ ARR from Enterprise & Gaming Integrations
- **Tags:** revenue, enterprise, gaming, architecture, launch
- **Situation:** TODO — which clients/verticals (anonymize if needed)?
- **Action:** Designed end-to-end payment integration architectures with RESTful APIs; defined API workflows, auth models, and data exchange patterns for bank-to-bank payments.
- **Result:** $10M+ in annual recurring revenue. TODO — # of launches, timeline.

### Diagnosed Bank Tokenized Account Numbers Behind Customer Complaints (Hardest Technical Problem)
- **Role / Company / When:** Trustly — TODO: which role/year?
- **Tags:** hardest technical problem, root cause analysis, troubleshooting, data analysis, metrics, tokenization, tokenized account numbers, virtual account numbers, Bank of America, Chase, open banking, bank data, escalation, cross-functional communication, investigation
- **Situation:** Merchants and their customers started reporting problems with stored bank account information — the account numbers didn't look like the customers' real account numbers, so they were treated as wrong or invalid. No one knew why, and the banks hadn't told Trustly anything had changed.
- **Problem:** Complaints were growing, merchants were losing confidence in the bank data, and there was no obvious cause. I was put in charge of finding the solution.
- **Action:**
  - Ran metrics on the complaints to see which banks they were coming from — the issue clustered around specific banks.
  - Researched what was different about those banks versus the rest.
  - Discovered that Bank of America and Chase had started issuing tokenized (virtual) account numbers instead of the real account numbers. The numbers merchants were storing were valid and processable — they just didn't match what customers saw on their statements.
  - Briefed the teams that own those bank relationships plus our internal teams, so everyone could explain it to merchants and adjust. TODO — did we update docs, merchant messaging, validation logic, or support scripts?
- **Result:** Found the root cause of a confusing, growing issue; confirmed merchants' stored account data was good, which stopped them from treating valid accounts as broken. TODO — # complaints/merchants affected, how fast complaints dropped, any payments or customers kept that would have been lost.
- **Lesson:** When a problem has no obvious cause, I start with the data — find the pattern first, then research why. Here it turned a vague "the data is wrong" problem into a clear industry change we could explain and plan around.

---

## AI & Automation

### Automated the Integration Package with Claude Skills (Hours → ~5 Minutes)
- **Role / Company / When:** Solution Architect, Trustly, 2026
- **Tags:** AI, Claude, LLM, automation, skills, developer experience, onboarding, sandbox, Postman, Mermaid, diagrams, Node.js, efficiency, time savings
- **Situation:** Every new merchant integration needed an integration package that was built mostly by hand.
- **Problem:** Building it took a lot of manual work each time and pulled time away from client work.
- **Action:** Used Claude to build skills that automatically generate the full package:
  - Sandbox credentials
  - Postman collections
  - An integration pitfalls document
  - Mermaid charts and diagrams of the product flow
  - A sample website plus a local Node.js server that runs our product and payments end to end, linked to the documentation
- **Result:** Package build time dropped to about 5 minutes; saves 5–10 hours per week. TODO — teammates using it? Faster merchant time-to-first-transaction?
- **Lesson:** I look for repeatable manual work and turn it into a system, so the team spends time on clients instead of setup.

### Built a Chrome Extension AI Call Assistant (Answers in ~1 Second)
- **Role / Company / When:** Solution Architect, Trustly, 2026
- **Tags:** AI, Chrome extension, RAG, knowledge base, real-time transcription, Confluence, GitHub, Salesforce, dev docs, meetings, enablement, new hires, productivity
- **Situation:** With team changes, I was being pulled into many calls and meetings across projects, often ones I hadn't been part of before.
- **Problem:** Joining calls cold meant missing context, and searching for answers live was slow.
- **Action:** Built a Chrome extension that, while a call is recorded:
  - Gives me a full project summary before the call starts
  - Transcribes the call live
  - Within about 1 second, suggests answers to questions being asked and questions I should ask
  - Pulls from Confluence, GitHub, our public dev docs, and Salesforce
- **Result:** I can join any call prepared, answer accurately in real time, and save significant time on research. Also helps new hires get up to speed. TODO — # calls/week, hours saved, # teammates using it.
- **Lesson:** I use AI to scale myself — so I can support more projects without losing quality.

---

## Engagement Management — Trustly (2021 – 2026)

### $27M+ ARR Through Enterprise Onboarding
- **Tags:** revenue, onboarding, enterprise, implementation lifecycle, expansion
- **Situation:** TODO — biggest or most complex client you onboarded.
- **Action:** Led full lifecycle: discovery → requirements → architecture → integration → testing → go-live.
- **Result:** $27M+ ARR. TODO — # clients, avg time to go-live.

### Won Over a Resistant Client with Approval-Rate Data (Client Conflict)
- **Role / Company / When:** Trustly — TODO: which role/year? Which client type (gaming/enterprise)?
- **Tags:** client conflict, pushback, difficult client, persuasion, influence, data-driven, approval rates, risk engine, fraud, consumer data, integration requirements, stakeholder management, business case
- **Situation:** A client didn't want to put in the development work to send us certain consumer personal information as part of their integration. TODO — which data fields (name, DOB, address, email)?
- **Problem:** Our risk engine uses that information to assess each transaction. Without it, more transactions were declined, which hurt both the client's conversions and our volume. The client saw it as extra dev work with no clear payoff and pushed back over time.
- **Action:**
  - Instead of just repeating the requirement, pulled the numbers: approval rates for transactions with that data point vs. without it.
  - Presented the side-by-side comparison to the client so the trade-off was concrete — dev effort vs. measurable approval-rate gain.
- **Result:** The client agreed to build it and send the data. TODO — approval rate with vs. without (e.g., 85% → 93%), resulting lift in successful transactions or revenue.
- **Lesson:** When a client pushes back, I don't argue the requirement — I show them the data on what it means for their business and let the numbers make the case.

---

## Integration Specialist — Global Payments (2019 – 2021)

### REST API & Gateway Integrations on Card Rails
- **Tags:** card payments, gateway, PCI-DSS, tokenization, NACHA, API onboarding
- **Action:** Led API and gateway integrations for enterprise partners; guided client dev teams through onboarding, testing, and go-live; enforced PCI-DSS, NACHA, and tokenization requirements.
- **Result:** TODO — # partners, notable launches.

---

## Behavioral Question Bank

Map common questions to the stories above so the copilot picks the right one.

| Question type | Best story |
|---|---|
| Tell me about yourself | Quick Facts + RTP launch + AI tools |
| Biggest accomplishment | RTP instant payouts launch |
| Time you took ownership / stepped up | RTP instant payouts launch |
| Leading without authority | RTP launch (acted as product owner) |
| Handling ambiguity | RTP launch |
| Creative solution / win-win | Dynamic pricing |
| Commercial or revenue impact | Dynamic pricing; $10M+ / $27M+ ARR |
| Understanding customer needs | Dynamic pricing (discovery) |
| Process improvement / building from scratch | Implementation process; integration package automation |
| Using AI / innovation | Integration package automation; Chrome extension call assistant |
| Scaling yourself / handling a heavy workload | Chrome extension call assistant |
| Hardest technical problem | Bank tokenized account numbers |
| Data-driven decision / root cause analysis | Bank tokenized account numbers |
| Problem with no clear answer | Bank tokenized account numbers |
| Conflict with a client / client pushback | Approval-rate data story |
| Persuading someone / influencing without authority | Approval-rate data story; RTP launch |
| Client wants something we don't offer | Dynamic pricing (workaround); work with product on roadmap if worth the effort |
| Why are you leaving / why this role | TODO |
| Weakness | TODO |

---

## Side Projects & Learning

- **Studying:** AWS Certified AI Practitioner (AIF-C01), target Jan 2027; daily fintech payments study (card rails, ACH, etc.)
- **Projects:** Call copilot (personal version of the work call assistant, for interviews and calls)
