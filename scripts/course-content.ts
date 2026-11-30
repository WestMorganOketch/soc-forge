export type LessonSeed = {
  title: string;
  minutes: number;
  body: string;
  checkpoint: {
    prompt: string;
    options: { id: string; text: string }[];
    correctOptionId: string;
  };
};

export type LabSeed = {
  slug: string;
  title: string;
  scenario: string;
  objectives: string[];
  tags: string[];
  attackIds: string[];
  difficulty: "beginner" | "intermediate" | "advanced";
  eventFamily: string;
  host: string;
  username: string;
  sourceIp: string;
  baselineAction: string;
  indicatorAction: string;
  confirmationAction: string;
  responseAction: string;
  benignAction: string;
  submissionRequired: boolean;
};

export type ModuleSeed = {
  slug: string;
  title: string;
  summary: string;
  weekNumber?: number;
  lessons: LessonSeed[];
  labs: LabSeed[];
};

export type PathSeed = {
  slug: string;
  title: string;
  description: string;
  modules: ModuleSeed[];
};

function buildTwelveWeekIntermediate(modules: ModuleSeed[]): ModuleSeed[] {
  const splitModules = modules.slice(0, 4);
  const remainingModules = modules.slice(4);
  const weeks: ModuleSeed[] = [];

  splitModules.forEach((moduleSeed, index) => {
    const midpoint = Math.ceil(moduleSeed.lessons.length / 2);
    const labMidpoint = Math.ceil(moduleSeed.labs.length / 2);
    const firstWeek = index * 2 + 1;
    weeks.push({
      ...moduleSeed,
      slug: `${moduleSeed.slug}-foundations`,
      title: `${moduleSeed.title}: foundations`,
      summary: `${moduleSeed.summary} Foundations and investigative framing.`,
      weekNumber: firstWeek,
      lessons: moduleSeed.lessons.slice(0, midpoint),
      labs: moduleSeed.labs.slice(0, labMidpoint),
    });
    weeks.push({
      ...moduleSeed,
      slug: `${moduleSeed.slug}-applications`,
      title: `${moduleSeed.title}: applications`,
      summary: `${moduleSeed.summary} Applied analysis and defender decision-making.`,
      weekNumber: firstWeek + 1,
      lessons: moduleSeed.lessons.slice(midpoint),
      labs: moduleSeed.labs.slice(labMidpoint),
    });
  });

  remainingModules.forEach((moduleSeed, index) => {
    weeks.push({
      ...moduleSeed,
      weekNumber: 9 + index,
    });
  });

  return weeks;
}

function lesson(title: string, minutes: number, body: string): LessonSeed {
  return {
    title,
    minutes,
    body,
    checkpoint: {
      prompt: `Which analyst practice best reflects the guidance in “${title}”?`,
      options: [
        {
          id: "corroborate",
          text: "Corroborate signals with relevant records, preserve context, and document uncertainty.",
        },
        {
          id: "assume",
          text: "Treat the first alert as proof and skip checks for benign explanations.",
        },
        {
          id: "discard",
          text: "Close the alert without retaining evidence or recording a rationale.",
        },
      ],
      correctOptionId: "corroborate",
    },
  };
}

function lab(
  title: string,
  scenario: string,
  eventFamily: string,
  host: string,
  username: string,
  sourceIp: string,
  indicatorAction: string,
  confirmationAction: string,
  responseAction: string,
  benignAction: string,
  attackIds: string[],
  tags: string[],
  difficulty: LabSeed["difficulty"] = "beginner",
  submissionRequired = false,
): LabSeed {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    slug,
    title,
    scenario,
    objectives: [
      "Query the events table and preserve the UTC sequence in your notes.",
      "Compare the indicator records with the supporting evidence and routine activity.",
      "State what is observed, what remains uncertain, and the next justified SOC action.",
    ],
    tags,
    attackIds,
    difficulty,
    eventFamily,
    host,
    username,
    sourceIp,
    baselineAction: `Routine ${eventFamily} activity was recorded before the alert window.`,
    indicatorAction,
    confirmationAction,
    responseAction,
    benignAction,
    submissionRequired,
  };
}

export function recordsForLab(item: LabSeed) {
  const times = ["09:00:00Z", "09:03:11Z", "09:03:26Z", "09:05:02Z", "09:12:40Z"];
  const entries = [
    { classification: "routine", action: item.baselineAction },
    { classification: "indicator", action: item.indicatorAction },
    { classification: "indicator", action: item.confirmationAction },
    { classification: "supporting", action: item.responseAction },
    { classification: "benign", action: item.benignAction },
  ];
  return entries.map((entry, index) => ({
    record_id: `CASE-${String(index + 1).padStart(2, "0")}`,
    timestamp: `2026-03-15T${times[index]}`,
    event_family: item.eventFamily,
    host: item.host,
    username: item.username,
    source_ip: item.sourceIp,
    classification: entry.classification,
    action: entry.action,
  }));
}

export const coursePaths: PathSeed[] = [
  {
    slug: "soc-foundations",
    title: "SOC Foundations",
    description: "Core SOC workflows, networking, operating systems, security, logs, phishing, SIEM, and incident communication.",
    modules: [
      {
        slug: "soc-operations",
        title: "How a SOC works",
        summary: "Roles, alert ownership, evidence handling, escalation, and shift handoffs.",
        lessons: [
          lesson("Your first day in the SOC", 12, `## The analyst's job

A security operations center (SOC) watches for signs that an organization's systems or information may be at risk. Analysts validate alerts, gather context, assess impact, and record decisions. An alert is a signal to investigate, not proof of an incident.

### A repeatable workflow

1. Confirm the affected account, device, detection, and time window.
2. Enrich with identity, endpoint, DNS, and network records.
3. Separate direct observations from hypotheses.
4. Escalate or close with a concise rationale and next action.

Analysts work from approved playbooks and escalate when impact or uncertainty exceeds their authority. Document what you did so another analyst can reproduce it.

**Check:** What additional evidence would turn repeated authentication failures into a higher-confidence incident?`),
          lesson("Build a defensible timeline", 10, `## Put events in order

Normalize timestamps to Coordinated Universal Time (UTC) before comparing sources. Preserve each source's original timestamp and timezone in the case notes; systems may have clock drift or different display conventions.

### Correlation is not causation

Close timing can link events, but shared user, host, process, and network context are also needed. Record the source system and event identifier for every claim. If a clock is known to be inaccurate, state the offset rather than silently adjusting the record.

\`\`\`text
09:03:11Z  identity provider  MFA challenge denied  user=alex.r
09:03:26Z  endpoint           browser sign-in       host=WS-014
\`\`\`

**Check:** Which fields should remain attached to an event when you copy it into a ticket?`),
          lesson("Write useful handoffs", 11, `## Make the next action clear

A handoff should let the next analyst continue without repeating basic collection. Include a short summary, scope, UTC timeline, evidence references, actions already taken, unresolved questions, and a named next step.

Use precise language: “The provider recorded four rejected MFA prompts” is an observation. “An attacker is controlling the account” is a hypothesis unless corroborating evidence supports it. State confidence and explain what could change it.

Avoid dumping unfiltered logs or copying sensitive data into broad channels. Link to the authorized case record and follow retention policy.

**Check:** Write one sentence that distinguishes evidence from interpretation for an alert you investigated.`),
        ],
        labs: [
          lab("Identity alert first look", "A queue alert reports a short burst of failed logons followed by a successful session. Determine whether the sequence warrants escalation; do not infer compromise from timing alone.", "Windows Security", "WS-014", "analyst01", "192.0.2.11", "Repeated network logons failed for the same account.", "A later successful session used the same account and source.", "The analyst opened a case and requested endpoint corroboration.", "A service account signed in from its documented maintenance host.", ["T1110"], ["triage", "identity", "windows"]),
          lab("Shift handoff evidence review", "The outgoing analyst left a partial ticket about a new device sign-in. Reconstruct the evidence and write a handoff that distinguishes confirmed facts from unanswered questions.", "Identity Provider", "LAP-022", "morgan.lee", "198.51.100.11", "A new device appeared shortly after a denied sign-in.", "The same session token accessed a second internal application.", "The case was assigned for account-owner verification.", "The user's normal workstation refreshed an existing session.", ["T1078"], ["handoff", "timeline", "identity"]),
        ],
      },
      {
        slug: "networking-basics",
        title: "Networking for analysts",
        summary: "Addressing, DNS, transport, common ports, and reading network-flow context.",
        lessons: [
          lesson("Addresses, routes, and ports", 13, `## Read the connection tuple

An Internet Protocol (IP) address identifies a network interface for routing. A transport port identifies an application endpoint on that host. A flow is commonly summarized as source address/port, destination address/port, protocol, and time.

Private address ranges are reused inside organizations; public address ownership may change. Never conclude that an address identifies a person. In this course, all external-looking addresses come from documentation-only ranges.

### Useful context

Compare the destination with the approved service, expected geography, protocol, and asset role. A port number is a convention, not proof of the application in use.

**Check:** What additional fields would you need before deciding that a new outbound connection is unusual?`),
          lesson("DNS as an investigation source", 12, `## Name resolution leaves useful records

The Domain Name System (DNS) maps names to records such as addresses. Resolver logs can show client, query name, record type, response, and timing. A large number of unique names, unusual record types, or a mismatch with the host's role may deserve review.

Caching and shared resolvers complicate attribution: a resolver's address may not be the original client. Join the query to endpoint or DHCP records before assigning it to a device. A suspicious-looking domain alone does not demonstrate execution or data loss.

Use the approved internal resolver and retain the query and response as evidence.

**Check:** Why is a resolver IP not always enough to identify the endpoint that made a query?`),
          lesson("TCP, TLS, and web traffic", 13, `## Understand what a flow can prove

Transmission Control Protocol (TCP) records can show connection setup, duration, byte counts, and resets. Transport Layer Security (TLS) protects application content; metadata such as certificate, server name, and timing may still be visible to approved sensors.

Encrypted traffic volume is not equivalent to exfiltration. Compare the destination, process, user, baseline, and direction of bytes. A proxy may log a hostname while a firewall logs only an address, so preserve the source of each observation.

Use packet inspection only when authorized and when the question requires it; start with existing telemetry.

**Check:** Which conclusion cannot be made from a long-lived encrypted flow by itself?`),
        ],
        labs: [
          lab("Unexpected DNS lookup", "A workstation generated a burst of queries outside its normal baseline. Compare the query alert with resolver context and a scheduled software update before deciding whether to escalate.", "DNS Resolver", "WS-031", "jules.park", "203.0.113.12", "Several uncommon names were queried within a short interval.", "A matching endpoint event shows the queries came from an unapproved helper process.", "The analyst preserved resolver and endpoint records for review.", "A signed update checked its vendor name once during the same window.", ["T1071.004"], ["dns", "network", "baseline"]),
          lab("Outbound flow context", "A network alert flags a high-volume encrypted connection. Determine which host and process generated it, then state why byte volume alone does not establish data theft.", "Network Flow", "ENG-044", "sam.rivera", "192.0.2.12", "An endpoint opened an unusually long encrypted session.", "The destination was not in the host's approved service inventory.", "The case was escalated to validate business ownership and transfer purpose.", "A backup client sent its normal daily archive to an approved internal server.", ["T1041"], ["network", "tls", "exfiltration"]),
        ],
      },
      {
        slug: "operating-systems",
        title: "Windows and Linux evidence",
        summary: "Authentication events, process context, service activity, and endpoint log sources.",
        lessons: [
          lesson("Windows authentication events", 14, `## Authentication records need context

Windows Security events record logon outcomes and types. Event ID 4624 indicates a successful logon; 4625 indicates a failed logon. Logon type, account, workstation, source address, and authentication package help distinguish interactive, network, service, and remote sessions.

Repeated failures may reflect a mistyped password, stale service credential, or malicious guessing. Compare the source and target over time and look for a later success and follow-on activity.

Treat an event ID as a clue, not a verdict. Verify host time and account ownership.

**Check:** Why should a successful event after failures trigger follow-up without automatically proving compromise?`),
          lesson("Processes and parentage", 13, `## Follow process relationships

Endpoint telemetry often records process name, command line, parent process, signer, user, and time. A known executable can be used in an unexpected way, so compare the full lineage and arguments against a host-role baseline.

Review the parent before judging a child process. An office application starting a script host may deserve attention; an administrator's approved management tool may explain the same binary. Do not run suspicious files to “see what happens.”

Preserve process identifiers and timestamps so endpoint responders can retrieve supporting telemetry.

**Check:** Which two fields help distinguish a normal scheduled process from an unusual launch?`),
          lesson("Linux authentication and services", 12, `## Combine system sources

Linux authentication may appear in journal records, distribution-specific auth logs, or centralized telemetry. Service managers, shell history, audit records, and process events answer different questions; absence from one source is not proof that an action did not occur.

Check account, source, service, privilege transition, and time. A failed SSH attempt followed by a successful key-based session needs context from the authorized-key owner and subsequent commands.

Use read-only collection procedures. Avoid changing the host or deleting files while investigating.

**Check:** What source could confirm whether a login was followed by a privileged command?`),
        ],
        labs: [
          lab("Scheduled task review", "An endpoint alert reports a newly registered scheduled task. Compare its creator, trigger, and nearby process events with the approved software deployment window.", "Windows Task Scheduler", "WS-046", "svc_deploy", "198.51.100.13", "A task was registered outside the documented deployment window.", "The task launched an unsigned helper from a user-writable directory.", "The endpoint was isolated under the response playbook pending owner review.", "A signed inventory agent updated its task during the maintenance window.", ["T1053.005"], ["windows", "scheduled-task", "endpoint"]),
          lab("Linux SSH sequence", "Central logs show repeated remote authentication failures and a later success on a test server. Establish the account and source sequence, then identify the evidence still needed.", "Linux Auth", "LINUX-TEST-02", "devops.test", "203.0.113.13", "SSH failures targeted one test account from a documentation-range address.", "The same source later authenticated with a key not in the change record.", "The operator preserved auth and sudo records for authorized review.", "A local monitoring account performed its expected health check.", ["T1110", "T1078"], ["linux", "ssh", "authentication"]),
        ],
      },
      {
        slug: "security-fundamentals",
        title: "Security principles in practice",
        summary: "Confidentiality, integrity, availability, least privilege, MFA, and vulnerability prioritization.",
        lessons: [
          lesson("Security goals and controls", 11, `## Connect controls to outcomes

Confidentiality limits information access, integrity protects trustworthy change, and availability keeps services usable. Controls such as access review, backups, logging, and change management support these outcomes but do not guarantee them.

When an alert occurs, identify the asset and business process first. A blocked request may show a control worked; it can still reveal probing or a misconfiguration that deserves follow-up.

Explain risk in terms of likely impact and evidence, not only a severity label.

**Check:** Which security goal is most directly affected if an attacker changes a trusted configuration file?`),
          lesson("Identity, MFA, and least privilege", 12, `## Reduce the blast radius

Multi-factor authentication (MFA) adds a factor beyond a password. It can reduce risk but does not prevent every session theft or approval-prompt attack. Review device, authentication method, location context, and session activity together.

Least privilege gives each identity only the access needed for its work. Service accounts should have owners, scoped permissions, and rotation plans. Unusual access should be checked against approved duties and change windows.

Never ask a user to send a password or one-time code to the SOC.

**Check:** What follow-on telemetry would help assess a suspicious MFA approval?`),
          lesson("Vulnerability and risk triage", 13, `## Prioritize exposure, not just scores

A vulnerability score helps compare technical severity, but operational risk also depends on exposure, exploit evidence, asset criticality, compensating controls, and remediation options. A high score on an isolated lab host may be less urgent than a reachable flaw on a critical service.

Validate the affected version and configuration before escalating. Record the scanner source and timestamp. Do not test exploitability against production unless an approved assessment explicitly permits it.

Make recommendations that owners can act on: mitigate, patch, restrict exposure, or document a time-bound exception.

**Check:** Which facts besides a numeric severity score affect remediation priority?`),
        ],
        labs: [
          lab("MFA prompt investigation", "A user reports repeated approval prompts they did not initiate. Correlate identity records with the session activity and recommend a protective next step.", "Identity Provider", "LAP-058", "taylor.ng", "192.0.2.14", "Repeated MFA challenges were denied before one approval.", "The approved session accessed an application outside the user's normal role.", "The SOC requested account protection and session revocation through the identity team.", "A scheduled passwordless enrollment test used a separate test account.", ["T1621"], ["mfa", "identity", "account-protection"]),
          lab("Least-privilege exception review", "A service identity accessed a new administrative resource. Compare the access record with the change note and identify whether the scope is justified.", "Cloud Audit", "BUILD-TEST-03", "svc_build", "198.51.100.14", "A build identity requested a role outside its normal project scope.", "The grant persisted after the approved maintenance window ended.", "The owner was asked to remove the temporary grant and confirm the audit trail.", "A routine read-only build fetched an approved artifact.", ["T1078"], ["access-control", "cloud", "least-privilege"]),
        ],
      },
      {
        slug: "log-analysis",
        title: "Working with security logs",
        summary: "Structured fields, time normalization, baselines, correlation, and careful conclusions.",
        lessons: [
          lesson("Fields, sources, and normalization", 12, `## Preserve source meaning

Structured logs make filtering and aggregation possible, but similarly named fields may mean different things across products. Keep the original event, source, collection time, and parser version available when practical.

Normalize common fields for comparison while retaining provenance. Map user identities carefully; aliases, renamed accounts, and service principals can otherwise be merged incorrectly.

Before querying, confirm the time range and ingestion delay. A missing event may reflect retention or collection gaps rather than a clean system.

**Check:** Why should an analyst preserve the original source event after normalizing fields?`),
          lesson("Baselines and outliers", 11, `## Define “unusual” for the asset

A baseline describes expected behavior for a particular account, host, role, or period. Compare like with like: weekday behavior may differ from a maintenance window, and a server's normal network activity differs from a user's workstation.

Outliers are investigation leads, not proof. Look for repetition, peer comparison, change records, and corroborating sources. Record the baseline population and time period so another analyst can judge whether the comparison is fair.

Avoid suppressing a detection solely because an event happened before.

**Check:** What makes a baseline comparison misleading?`),
          lesson("Correlate without overclaiming", 13, `## Join evidence with a reason

Correlate records using stable identifiers such as event ID, device ID, session ID, and carefully normalized account names. Time proximity can help, but broad joins on a shared public address or common username often create false relationships.

Use a narrow time window, inspect unmatched records, and validate the join cardinality. A one-to-many relationship can inflate counts and make a single event appear to be a burst.

State the uncertainty that remains after correlation.

**Check:** Which identifier would you prefer to join a web event to an endpoint process, and why?`),
        ],
        labs: [
          lab("Authentication baseline comparison", "A detection reports a burst of failures. Compare the count and timing to the supplied routine event and decide whether the pattern is isolated or corroborated.", "Windows Security", "WS-062", "mila.chen", "203.0.113.15", "Repeated failures exceeded the workstation's usual short-window count.", "The final event used a new source and was followed by a successful network logon.", "The analyst escalated the account for owner confirmation and session review.", "A separate user had one expected mistyped password during onboarding.", ["T1110"], ["logs", "baseline", "authentication"]),
        ],
      },
      {
        slug: "phishing-triage",
        title: "Phishing and suspicious messages",
        summary: "Message headers, safe URL review, attachment handling, reporting, and containment evidence.",
        lessons: [
          lesson("Read the message path", 12, `## Treat sender fields as evidence

Display names and visible sender addresses can be misleading. Review the received headers, sending infrastructure, authentication results, recipient, and delivery path using approved tools. Forwarded messages can change which authentication result applies.

Compare the sender domain with the organization's known business relationship. A mismatch is a lead, not a verdict; legitimate third-party services may send on a partner's behalf.

Do not open an unexpected attachment or follow a suspicious link from an analyst workstation.

**Check:** Which header evidence helps identify the systems that actually handled a message?`),
          lesson("Review links and attachments safely", 13, `## Minimize exposure during analysis

Extract a URL as text and inspect its normalized host, redirects, certificate context, and reputation using an approved isolated service. Do not visit it from a production account. Shortened links and look-alike domains deserve careful review.

Use the established malware-analysis workflow for attachments. Record file hashes and metadata; do not execute files to classify them. A hash lookup can be stale or inconclusive, so retain the source and time of the lookup.

Preserve the original message and chain of custody.

**Check:** Why can a “clean” reputation result not prove that a new attachment is safe?`),
          lesson("Coordinate reporting and response", 11, `## Reduce repeated exposure

Once a message is assessed, identify recipients, delivery status, and whether a link was clicked or a file opened. Coordinate message quarantine, endpoint review, and account protection through the approved teams.

Ask users neutral questions and do not request credentials. Capture the user's report and the exact message identifier. Distinguish an attempted delivery from confirmed execution or account impact.

Communicate scope and next steps to the service owner without forwarding the unsafe content broadly.

**Check:** Which fact changes the response if a recipient reports opening the attachment?`),
        ],
        labs: [
          lab("Supplier invoice message", "A synthetic invoice email was reported by two staff members. Review delivery and endpoint context; do not open the attachment or assume the sender display name is genuine.", "Mail Gateway", "MAIL-TEST-07", "finance.user", "192.0.2.16", "The sender domain differs from the approved supplier record.", "One recipient's endpoint recorded an archive extraction after the delivery.", "The SOC requested a controlled endpoint review and message quarantine.", "A legitimate purchase-order notification arrived from the documented supplier domain.", ["T1566.001"], ["phishing", "email", "endpoint"]),
        ],
      },
      {
        slug: "siem-search",
        title: "SIEM searches and alert logic",
        summary: "Structured queries, aggregations, detection quality, and false-positive review.",
        lessons: [
          lesson("Build a focused search", 13, `## Start with the question

A security information and event management (SIEM) search should name its data source, time window, filter, and expected output. Begin with a small sample, inspect field values, then add conditions. Check whether timestamps are event time or ingestion time.

Use aggregation only after validating the underlying rows. Grouping by an unstable field can hide distinct actors; counting duplicate ingested records can inflate an alert.

Save the query and record its assumptions so the result is reproducible.

**Check:** What quick validation helps detect duplicate events before you trust an aggregate?`),
          lesson("Detection logic and tuning", 12, `## Measure the detection

A useful detection has an observable behavior, required data sources, a reason to alert, and a response path. Tune against labeled benign and suspicious examples; measure missed cases and noisy matches instead of optimizing only for fewer alerts.

Exclusions should be narrow, owned, and time-bounded. Broadly suppressing a user, host, or command can conceal a changed pattern. Keep a test case for each exception and review it after relevant changes.

Explain what analysts should verify before containment.

**Check:** Which risk does a permanent exclusion for an entire host create?`),
          lesson("Use alert context responsibly", 12, `## The alert is a hypothesis

A detection summarizes logic over available telemetry. Validate its fields, source health, and thresholds before treating a missing match as reassuring. Correlate a small number of high-value sources rather than adding every available table.

Document detection version and query time. If a rule changes, compare its behavior with the previous version and retain a rollback path.

Keep response guidance proportional to confidence and impact. A low-confidence signal can justify more collection without justifying disruptive action.

**Check:** What should a detection tell the analyst beyond a severity number?`),
        ],
        labs: [
          lab("Tune a noisy sign-in rule", "A sign-in rule alerts on an approved service-account rotation and a second, unexplained burst. Separate the maintenance event from the behavior that still needs review.", "SIEM Detection", "AUTH-TEST-09", "svc_rotate", "198.51.100.17", "The rule matched both a documented rotation and an undocumented source.", "The undocumented activity continued after the change window.", "The analyst proposed a narrow change-window exception and retained the unexplained event.", "The approved rotation used the expected host and service identity.", ["T1110"], ["siem", "detection", "tuning"], "intermediate"),
        ],
      },
      {
        slug: "attack-and-reporting",
        title: "ATT&CK mapping and incident writing",
        summary: "Map observed behavior carefully, assess confidence, and write concise actionable tickets.",
        lessons: [
          lesson("Map behavior to ATT&CK", 12, `## Describe behavior, not a tool name

MITRE ATT&CK is a knowledge base of adversary tactics and techniques. Map only the behavior supported by the evidence. A suspicious executable name alone rarely proves a technique; process lineage, command context, and observed outcome matter.

Use the current technique description and record the mapping confidence. ATT&CK is not a severity scale or a checklist of controls. It helps communicate observed behavior and plan coverage.

When the evidence is insufficient, say so and identify what would confirm the mapping.

**Check:** Why is a technique mapping not itself proof that an intrusion occurred?`),
          lesson("Assess confidence and impact", 11, `## Separate certainty from consequence

Confidence describes how strongly evidence supports an assessment. Impact describes what could be affected. A low-confidence event on a critical system may still deserve rapid collection, while a high-confidence blocked event may have limited impact.

Record evidence for and against the leading hypothesis. Note telemetry gaps, alternative explanations, and the point at which the case should be escalated.

Avoid false precision. Use the organization's severity rubric and explain the factors that drove the rating.

**Check:** How can impact be high while confidence remains low?`),
          lesson("Write an actionable incident ticket", 12, `## Make a claim traceable

A good ticket includes scope, observed timeline, evidence references, assessment and confidence, actions taken, owner, and next deadline. Each conclusion should point to a source event or approved case artifact.

Use neutral language and avoid naming a person as malicious. Minimize personal and credential data; include only what responders need.

Close the loop with the reporting user or service owner when policy permits. Record why a case was closed or escalated.

**Check:** What evidence reference would let another analyst verify your central claim?`),
        ],
        labs: [
          lab("Credential access case note", "Several endpoint and authentication records may describe credential-access behavior, but the activity could also be an approved support action. Write a traceable assessment.", "Endpoint and Identity", "WS-073", "support.test", "203.0.113.18", "A credential-access alert followed an unusual process launch.", "An identity event shows a new session shortly after the endpoint alert.", "The analyst requested owner validation and scoped the ticket to the affected test host.", "An approved support tool accessed a test credential vault during a recorded change.", ["T1003", "T1078"], ["attack", "ticket-writing", "identity"], "intermediate"),
        ],
      },
    ],
  },
  {
    slug: "soc-analyst-intermediate",
    title: "SOC Analyst Intermediate",
    description: "Detection engineering, endpoint and network investigations, alert triage, threat intelligence, and incident response.",
    modules: buildTwelveWeekIntermediate([
      {
        slug: "detection-engineering",
        title: "Detection engineering",
        summary: "Translate behaviors into testable detections and measure quality over time.",
        lessons: [
          lesson("From hypothesis to analytic", 14, `## Define the behavior first

Start with a behavior hypothesis, the assets it applies to, and telemetry required to observe it. Specify the expected time window, grouping keys, threshold, known blind spots, and analyst action. A query that returns rows is not yet a useful detection.

Build a small labeled test set containing positive and benign examples. Preserve the source records and query version. If required fields are missing, fix collection or clearly narrow the analytic's scope.

**Check:** Which assumption should be written down before choosing a threshold?`),
          lesson("Measure precision and coverage", 13, `## Evaluate outcomes, not alert volume

Track true and false positives, missed test cases, alert latency, and analyst effort. Precision asks how many alerts are meaningful; recall asks how many known relevant cases are detected. These measures depend on representative labels and should not be reported without their sample size.

Review performance by asset role and identity type. A rule can perform well overall while failing on a critical platform.

**Check:** What can a high precision score hide if the test data is incomplete?`),
          lesson("Tune with regression tests", 13, `## Change one assumption at a time

When an analytic is noisy, identify the source of noise before adding an exclusion. Test allowlists, time windows, and thresholds against both benign and positive examples. Keep exclusions narrow, owned, and expiring.

Version the detection and retain a rollback plan. Add a regression test for every behavior that should remain detectable. Review telemetry schema changes because parser updates can silently alter fields.

**Check:** Which test case should be added when you create a new exception?`),
        ],
        labs: [
          lab("Validate a burst detection", "A draft analytic counts account failures across a mixed test set. Validate its grouping, benign exceptions, and the separate sequence that should remain alertable.", "Detection Test Set", "AUTH-LAB-01", "svc_batch", "192.0.2.21", "A burst crossed the threshold after records from unrelated accounts were combined.", "Grouping by account isolates a second burst that continues after a routine rotation.", "The analytic was revised and checked against both positive and benign samples.", "A scheduled rotation generated expected failures from one managed host.", ["T1110"], ["detection-engineering", "testing", "identity"], "intermediate"),
          lab("Review a suppression exception", "A broad host exclusion reduced alert volume but may have hidden a changed process pattern. Compare the synthetic positive and negative examples before recommending a scoped exception.", "SIEM Rule Audit", "APP-TEST-02", "build.test", "198.51.100.21", "The excluded host generated the same unusual process from a different parent.", "A second test record shows the normal signed updater uses a distinct lineage.", "The reviewer recommended a parent-process and signer condition with an expiration.", "The signed updater ran during its approved deployment window.", ["T1059.001"], ["detection-engineering", "false-positive", "testing"], "intermediate"),
        ],
      },
      {
        slug: "windows-sysmon",
        title: "Windows and Sysmon investigations",
        summary: "Process trees, service and registry activity, authentication, and endpoint corroboration.",
        lessons: [
          lesson("Process lineage and Sysmon", 14, `## Reconstruct execution

Sysmon and endpoint tools can record process creation, hashes, parent identifiers, network connections, and selected system changes. Event IDs depend on configuration; confirm the deployed version and collection policy before interpreting absence.

Build a process tree using stable process identifiers and timestamps. Compare signer, path, parent, account, and arguments with the host's role. A familiar executable launched by an unusual parent can be more informative than a suspicious-looking filename.

**Check:** Why can matching only on a process name merge unrelated executions?`),
          lesson("Persistence-related registry activity", 13, `## Distinguish change from persistence

Registry autorun locations and scheduled tasks can provide persistence, but legitimate applications also register startup behavior. Confirm the value, writer process, account, path, signer, and change window.

Do not remove entries during evidence collection unless the response plan authorizes it. Preserve before-and-after values and coordinate remediation with the owner.

**Check:** What evidence links an autorun value to the process that created it?`),
          lesson("Windows identity and remote access", 12, `## Trace the session path

Remote access investigations combine authentication events, logon type, source, destination, privilege use, and later process or file activity. A successful remote logon is not automatically unauthorized; compare account role, approved support windows, and device ownership.

Track identifiers across domain controllers and endpoints carefully. Event delivery may be delayed or duplicated.

**Check:** Which later endpoint event would help establish what a remote session did?`),
        ],
        labs: [
          lab("Unusual process lineage", "A script host launched from an office application on a synthetic workstation. Compare parent, signer, and follow-on network telemetry before classifying the activity.", "Sysmon Process Create", "WS-081", "casey.test", "203.0.113.21", "A script host started from an unexpected document process.", "The child process contacted a documentation-only external address.", "The analyst retained the process tree and referred the host for approved review.", "A signed inventory agent ran from its normal service parent.", ["T1059.001"], ["sysmon", "process-tree", "endpoint"], "intermediate"),
          lab("Autorun change review", "A new logon autorun value appeared on a test endpoint. Correlate the registry writer with the stored file and a signed installer record.", "Sysmon Registry", "WS-082", "qa.user", "192.0.2.22", "An autorun value referenced a user-writable path.", "The writer process did not match the signed installer in the change record.", "The case was escalated with the registry value and process lineage preserved.", "A separate signed installer wrote its expected machine-wide entry.", ["T1547.001"], ["sysmon", "registry", "persistence"], "intermediate"),
        ],
      },
      {
        slug: "network-investigations",
        title: "Network investigations",
        summary: "Correlate DNS, proxy, TLS, and flow metadata without overclaiming from encrypted traffic.",
        lessons: [
          lesson("Correlate DNS and endpoint activity", 14, `## Find the originating process

Resolver logs can identify a client address and queried name, while endpoint telemetry may identify the process. Join using time, device assignment, and resolver context. Shared addresses, caching, and NAT can break a naive one-to-one mapping.

Compare the query with the process's purpose, destination, and baseline. Preserve both the DNS response and the endpoint event.

**Check:** What additional record helps map a shared resolver observation back to one host?`),
          lesson("TLS and proxy context", 13, `## Use metadata carefully

Proxies may record user, URL category, response code, and bytes; network sensors may record connection timing and server names. TLS encryption limits payload visibility, and certificate metadata can be shared or rapidly rotated.

Check endpoint process, approved business destination, upload/download direction, and repeated behavior. A proxy block indicates an attempted request and policy action, not successful access.

**Check:** What is the difference between a blocked request and a completed transfer?`),
          lesson("Flow analysis and scope", 14, `## Bound the investigation

Flow records summarize conversations and byte counts. Group by host, destination, protocol, and time to find patterns, then validate important flows against endpoint and proxy records. Choose a window that captures the behavior without pulling unrelated traffic into the case.

Document collection gaps and sensor coverage. Do not infer payload contents or intent from a flow alone.

**Check:** Which join would strengthen attribution for a high-volume flow?`),
        ],
        labs: [
          lab("Correlate DNS beacon-like activity", "A synthetic endpoint made repeated lookups at a steady interval. Determine whether the pattern belongs to a test agent or to an unapproved process.", "DNS and Sysmon", "ENG-091", "worker.test", "198.51.100.23", "Repeated DNS lookups occurred at a regular interval.", "Endpoint telemetry attributes the requests to an unsigned helper.", "The analyst preserved the interval and process details for a detection review.", "A managed health agent queried its approved service once during the window.", ["T1071.004"], ["dns", "sysmon", "correlation"], "intermediate"),
          lab("Encrypted transfer assessment", "A proxy alert reports a large encrypted upload. Use process, destination, and approved job context to determine what is established and what is not.", "Proxy and Flow", "DATA-TEST-04", "etl.test", "203.0.113.23", "An encrypted outbound transfer exceeded the usual volume for this host.", "The process was not the approved ETL client and the destination was unlisted.", "The analyst requested owner confirmation and a bounded endpoint collection.", "A scheduled archive uploaded to the documented internal endpoint.", ["T1041"], ["proxy", "tls", "network"], "intermediate"),
        ],
      },
      {
        slug: "web-triage",
        title: "Web and application triage",
        summary: "Interpret web access patterns, application context, and defensive response evidence.",
        lessons: [
          lesson("Read HTTP access records", 13, `## Put a request in context

Web access records commonly include time, client, method, path, status, response size, user agent, and request identifier. A status code alone does not show whether a user obtained sensitive data; correlate application audit and identity records.

Normalize paths carefully and avoid copying sensitive query values into broad reports. Check reverse-proxy behavior and request IDs before joining records.

**Check:** Which application record could confirm whether a request changed data?`),
          lesson("Triage suspicious application behavior", 14, `## Verify the application story

Unexpected request volume, repeated errors, or unusual parameter shapes can indicate probing or a client bug. Compare against deployment events, known integrations, and normal user behavior. Preserve the request identifier and relevant response metadata.

Do not replay suspicious requests against production. Use authorized test environments for validation and coordinate with the application owner.

**Check:** Why should a SOC avoid replaying a suspicious request against a live service?`),
          lesson("Containment and service-owner coordination", 12, `## Protect service availability

Application containment can affect customers. Confirm the affected route, identity, and time range with the service owner before applying blocks or rate limits. Preserve logs and approved snapshots first when the response plan requires it.

Track whether a control blocked, throttled, or merely observed the request. Ask the owner to verify service health after action and document rollback criteria.

**Check:** What must be monitored after applying a temporary rate limit?`),
        ],
        labs: [
          lab("Application request anomaly", "A web application alert highlights repeated requests to a synthetic route. Compare access, identity, and deployment records before recommending a control.", "Web Access", "WEB-TEST-01", "portal.test", "192.0.2.24", "A client sent repeated malformed requests to an uncommon route.", "The identity audit shows no approved test or deployment for the client.", "The analyst asked the service owner to preserve request IDs and review the route.", "A known health monitor requested the normal status endpoint.", ["T1190"], ["web", "application", "triage"], "intermediate"),
          lab("Unexpected user-agent pattern", "A proxy alert reports a new client string accessing a sensitive test portal. Determine whether the identity, response, and change records support a benign integration.", "Web Proxy", "PORTAL-TEST-03", "integration.test", "198.51.100.24", "A new client string accessed an administrative route.", "The response records include repeated authorization failures before a success.", "The SOC recommended owner verification and review of the successful session.", "A scheduled integration used its registered service identity on a separate route.", ["T1078"], ["proxy", "web", "identity"], "intermediate"),
        ],
      },
      {
        slug: "threat-intelligence",
        title: "Threat intelligence and enrichment",
        summary: "Evaluate source quality, confidence, indicator freshness, and defensive relevance.",
        lessons: [
          lesson("Assess intelligence sources", 12, `## Ask what the source knows

Threat intelligence varies in collection method, freshness, scope, and confidence. Record provider, publication time, confidence language, and the behavior the report describes. A copied indicator without context may be stale or misattributed.

Use multiple independent sources where possible, but do not count syndicated copies as independent corroboration. Protect sensitive case details when querying external services.

**Check:** Which source details help you decide whether an indicator is current?`),
          lesson("Handle indicators with care", 13, `## An indicator is not an attribution

Addresses, domains, file hashes, and certificate details can support detection, but they may be shared, reassigned, or benign. Validate indicator type, observation time, environment, and confidence before blocking.

Prefer scoped monitoring or a temporary rule when evidence is uncertain. Record owners, expiration, and review criteria. Avoid uploading private files or customer identifiers to public lookup services.

**Check:** Why can blocking a shared hosting address cause unintended impact?`),
          lesson("Enrichment and pivot discipline", 12, `## Enrich to answer a case question

Choose enrichment that can change the assessment: ownership, passive DNS, certificate history, or internal sightings. Record query time and provider, and separate enrichment results from direct observations.

Set a stopping rule. Endless pivots add noise and can expose case data. Share only the minimum context approved by policy.

**Check:** What result would cause you to stop expanding an indicator pivot?`),
        ],
        labs: [
          lab("Freshness-check an indicator", "A feed labels a documentation-range indicator as high confidence, but the report is old and lacks context. Assess whether it belongs in a block rule.", "Threat Intel Feed", "TI-TEST-01", "intel.review", "203.0.113.25", "An aged feed entry matched one synthetic DNS observation.", "Independent internal records show the address was used by a lab service after the feed date.", "The analyst documented the source age and chose monitoring over an immediate block.", "A current internal allowlist covers a separate approved resolver.", [], ["threat-intel", "confidence", "indicator"], "intermediate"),
        ],
      },
      {
        slug: "alert-triage-shift",
        title: "Alert triage and shift simulation",
        summary: "Prioritize, correlate, communicate, and hand off multiple concurrent synthetic alerts.",
        lessons: [
          lesson("Prioritize a mixed queue", 13, `## Make the ordering explicit

Prioritize using impact, confidence, exposure, time sensitivity, and response deadlines. Severity labels are inputs, not a substitute for reasoning. A blocked low-confidence event may need less immediate action than a credible account compromise on a critical service.

Track every alert to an owner and next action. Reassess priority when new evidence arrives.

**Check:** Which change in evidence should cause an alert to move higher in the queue?`),
          lesson("Correlate across identity and endpoint", 14, `## Join only what the case needs

Use account, device, session, and process identifiers to connect alerts. Confirm each identifier's source and time validity before merging cases. Shared accounts and remote-management tools can create misleading overlap.

Write a short correlation rationale and keep unrelated alerts separate. Escalate when evidence crosses system boundaries or suggests a broader scope than the current analyst can assess.

**Check:** Which shared identifier could create a false link between two users?`),
          lesson("Run a reliable shift handoff", 11, `## Transfer ownership, not ambiguity

State queue priorities, active containment, pending owner responses, evidence locations, and the next deadline. Mark what is complete and what remains. Use UTC and preserve links to the source records.

If a control is temporary, include its expiration and rollback owner. Confirm the receiving analyst understands the next action.

**Check:** What information prevents a temporary block from becoming permanent by accident?`),
        ],
        labs: [
          lab("Two-alert identity shift", "Two alerts share an account name but differ in device and session context. Determine whether they are related and prioritize the next investigation step.", "Identity Queue", "SHIFT-TEST-01", "riley.test", "192.0.2.26", "One device generated a failed-login burst during the morning shift.", "A different device recorded a successful session under the same display name.", "The analyst kept the cases separate until stable identity evidence could link them.", "A normal token refresh came from the user's assigned workstation.", ["T1110", "T1078"], ["triage", "identity", "handoff"], "intermediate"),
          lab("Endpoint alert queue", "A queue contains a script-host alert, a routine software update, and a blocked web request. Choose an evidence-based order and leave an actionable handoff.", "Endpoint Alert Queue", "SHIFT-TEST-02", "ops.test", "198.51.100.26", "The script host ran from an unusual parent on a server.", "The routine update is signed, while the blocked request is unrelated by session ID.", "The analyst prioritized the server process lineage and recorded the two lower-risk events separately.", "The signed updater matched the approved deployment record.", ["T1059.001"], ["triage", "prioritization", "handoff"], "intermediate"),
        ],
      },
      {
        slug: "incident-response",
        title: "Incident response and evidence",
        summary: "Scope, preserve evidence, contain proportionately, and coordinate recovery.",
        lessons: [
          lesson("Scope before containment", 13, `## Identify the smallest safe boundary

Scope affected identities, devices, services, time range, and evidence sources. Use the response plan to determine who can authorize containment. Preserve volatile evidence when required and record collection actions.

Containment should reduce risk without creating avoidable outage. Consider account sessions, shared infrastructure, backups, and dependencies. Reassess scope when new evidence arrives.

**Check:** Which owner should be consulted before isolating a critical shared server?`),
          lesson("Contain and preserve", 14, `## Keep actions reversible where possible

Document the time, actor, reason, and expected effect of every containment step. Capture approved evidence before changing the system when operationally safe. Avoid deleting files or clearing logs.

Coordinate identity revocation, network restrictions, and endpoint isolation. Confirm control completion rather than assuming a request succeeded.

**Check:** Which facts belong in the containment record even if the action is quickly reversed?`),
          lesson("Recover and learn", 12, `## Close the loop

Recovery includes restoring trusted service, validating controls, and monitoring for recurrence. Confirm the service owner accepts the recovery criteria and keep temporary safeguards until evidence supports removal.

A post-incident review should identify detection gaps, process friction, and owners for corrective work. Do not use the review to assign blame.

**Check:** What measurable condition would show that a recovery action is complete?`),
        ],
        labs: [
          lab("Scope a synthetic transfer alert", "An unusual outbound transfer may involve a test endpoint and an approved data job. Bound the affected records, preserve context, and choose a proportionate escalation.", "Proxy and Endpoint", "DATA-TEST-08", "archive.test", "203.0.113.27", "A transfer exceeded the host's normal volume and used a new destination.", "The process signer and scheduled job do not match the approved archive workflow.", "The analyst requested scoped collection and owner validation before disruptive containment.", "An approved backup uploaded to the internal archive during its normal window.", ["T1041"], ["incident-response", "scope", "network"], "intermediate"),
        ],
      },
      {
        slug: "multi-stage-capstone",
        title: "Multi-stage investigation capstone",
        summary: "Integrate identity, endpoint, network, and response evidence into one defensible assessment.",
        lessons: [
          lesson("Form and test a case hypothesis", 13, `## Keep alternatives alive

Write a hypothesis that can be tested against available evidence. Identify expected observations, disconfirming evidence, and data sources. Update the hypothesis when the timeline changes; do not force every event into one narrative.

Assign confidence to each link in the chain, not only to the overall case. Record gaps and assumptions.

**Check:** What evidence would disprove your leading explanation?`),
          lesson("Build a cross-source timeline", 14, `## Align identifiers and clocks

Combine identity, endpoint, network, and application records using stable identifiers and normalized UTC time. Retain the source event and note ingestion delay, clock uncertainty, and missing telemetry.

Check each join for accidental many-to-many expansion. Keep routine events in the timeline when they explain or rule out a hypothesis.

**Check:** Which source provides the strongest link between a login and a process?`),
          lesson("Present a concise assessment", 12, `## Lead with the decision

Summarize what happened, affected scope, confidence, impact, actions, and next steps. Link important claims to evidence and state alternatives. Tailor detail to the recipient without removing uncertainty.

Close with the decisions needed from service and incident owners. Keep technical evidence in the authorized case record.

**Check:** Which two facts belong in the opening summary for an incident commander?`),
        ],
        labs: [
          lab("Cross-source access sequence", "Identity, endpoint, and resolver alerts may describe one synthetic sequence or separate routine events. Build a timeline and identify the strongest supported conclusion.", "Identity, Sysmon, and DNS", "CAPSTONE-01", "demo.operator", "192.0.2.28", "A new sign-in preceded an unusual process and DNS sequence.", "The process and session IDs connect two records, while one resolver event belongs to a different host.", "The analyst documented the linked and unlinked evidence separately and requested owner review.", "A signed inventory process ran on the unrelated host during maintenance.", ["T1078", "T1059.001", "T1071.004"], ["capstone", "correlation", "reporting"], "advanced"),
          lab("Capstone scope and response", "A second synthetic case combines a new identity session, an endpoint alert, and unusual egress. Separate correlated evidence from background maintenance before recommending containment.", "Identity, Endpoint, and Proxy", "CAPSTONE-02", "ops.analyst", "198.51.100.28", "A new session was followed by an unapproved script process and outbound transfer.", "The session identifier links the identity and endpoint records, but a scheduled backup is unrelated.", "The incident lead requested scoped evidence preservation and owner-approved containment.", "A signed backup process transferred its normal archive to the documented internal endpoint.", ["T1078", "T1059.001", "T1041"], ["capstone", "incident-response", "correlation"], "advanced", true),
        ],
      },
    ]),
  },
];

export function questionsForLab(item: LabSeed) {
  const records = recordsForLab(item);
  return [
    {
      prompt: "How many synthetic records are present in the complete events table?",
      answerType: "numeric_range" as const,
      points: 10,
      rule: { min: records.length, max: records.length },
    },
    {
      prompt: "How many records are classified as indicators?",
      answerType: "numeric_range" as const,
      points: 10,
      rule: { min: 2, max: 2 },
    },
    {
      prompt: "Which host is recorded on CASE-03?",
      answerType: "case_insensitive" as const,
      points: 10,
      rule: { answer: item.host },
    },
    {
      prompt: "Which account or principal is recorded on CASE-03?",
      answerType: "case_insensitive" as const,
      points: 10,
      rule: { answer: item.username },
    },
    {
      prompt: "Which source IP is recorded on CASE-03?",
      answerType: "exact" as const,
      points: 15,
      rule: { answer: item.sourceIp },
    },
    {
      prompt: "What action is recorded on the supporting CASE-04 event?",
      answerType: "case_insensitive" as const,
      points: 15,
      rule: { answer: records[3]!.action },
    },
  ];
}

export function hintsForLab(item: LabSeed) {
  return [
    {
      pointCost: 0,
      text: "Start with `SELECT classification, COUNT(*) FROM events GROUP BY classification` to see how the timeline is grouped.",
    },
    {
      pointCost: 5,
      text: `Filter to \`record_id = 'CASE-03'\` for the indicator details, then compare its timestamp with CASE-04 and CASE-05. Focus on ${item.eventFamily} context rather than treating the alert as proof of impact.`,
    },
  ];
}

export function solutionForLab(item: LabSeed) {
  return `## Evidence and assessment

The synthetic timeline records ${item.indicatorAction.toLowerCase()} CASE-02 and ${item.confirmationAction.toLowerCase()} CASE-03 on \`${item.host}\` for \`${item.username}\`, with source \`${item.sourceIp}\`. CASE-04 records: ${item.responseAction}

The evidence supports review of ${item.eventFamily.toLowerCase()} activity. It does not by itself establish intent or impact. The analyst should retain the source events, verify the host and account owner, and follow the response playbook before taking disruptive action.

CASE-05 provides benign context: ${item.benignAction} Compare that record with the indicator sequence rather than merging unrelated activity.`;
}
