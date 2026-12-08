# 5 Requirements–Test Traceability

All 76 Must functional requirements and all 12 non-functional requirements have at least one designed test case in [4.1 List of Test Cases](4.1-test-case-list.md). **Covered?** means 4.1 names the requirement in the case’s **Req. / use case** column. PA5 will record execution results.

The traceability matrix covers all 155 IDs from TC-01 through TC-155. The original 153 keep their IDs. [3.1](3.1-ep-bva.md) adds two boundary cases, TC-154 for room capacity (BVA-09) and TC-155 for the length of a correction reason (BVA-26). A case that names two requirements appears in both rows. For example, TC-68 checks both submission eligibility (FR-03-02) and expiry of an old reservation (FR-03-13). Section 4.1 lists the applicable use cases, acceptance criteria and design references. Each FR below links to its full [PA2 v2 requirement mapping](../design/traceability/fr-matrix.md).

## Must functional requirements

### F01 Authentication and role-based access

| Req. ID and scope                                                                                           | Test cases                        | Covered? |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------- | -------- |
| [FR-01-01](../design/traceability/fr-matrix.md#fr-01-01) · Sign in with an active account                   | TC-01, TC-02, TC-03, TC-04, TC-05 | Yes      |
| [FR-01-02](../design/traceability/fr-matrix.md#fr-01-02) · Revoke the current session on logout             | TC-06                             | Yes      |
| [FR-01-03](../design/traceability/fr-matrix.md#fr-01-03) · Enforce session, role and ownership checks       | TC-07, TC-08, TC-09, TC-10        | Yes      |
| [FR-01-04](../design/traceability/fr-matrix.md#fr-01-04) · Register a Borrower account                      | TC-11                             | Yes      |
| [FR-01-05](../design/traceability/fr-matrix.md#fr-01-05) · Normalize identifiers and validate display names | TC-12, TC-13, TC-14, TC-15, TC-16 | Yes      |
| [FR-01-06](../design/traceability/fr-matrix.md#fr-01-06) · Enforce password rules                           | TC-17, TC-18                      | Yes      |
| [FR-01-07](../design/traceability/fr-matrix.md#fr-01-07) · Expire and invalidate sessions                   | TC-19                             | Yes      |

### F02 Equipment and room catalog

| Req. ID and scope                                                                                                      | Test cases                 | Covered? |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------- |
| [FR-02-01](../design/traceability/fr-matrix.md#fr-02-01) · Keep resource codes and types immutable                     | TC-20                      | Yes      |
| [FR-02-02](../design/traceability/fr-matrix.md#fr-02-02) · Enforce staff permissions and edit restrictions             | TC-21, TC-22, TC-23        | Yes      |
| [FR-02-03](../design/traceability/fr-matrix.md#fr-02-03) · Search, filter, sort and paginate within scope              | TC-24                      | Yes      |
| [FR-02-04](../design/traceability/fr-matrix.md#fr-02-04) · Display visibility, operational status and usage separately | TC-25                      | Yes      |
| [FR-02-05](../design/traceability/fr-matrix.md#fr-02-05) · Change visibility independently                             | TC-26                      | Yes      |
| [FR-02-06](../design/traceability/fr-matrix.md#fr-02-06) · Restrict discovery and direct access to hidden resources    | TC-27, TC-28, TC-38        | Yes      |
| [FR-02-07](../design/traceability/fr-matrix.md#fr-02-07) · Record operational status and reason                        | TC-29, TC-30, TC-31, TC-32 | Yes      |
| [FR-02-08](../design/traceability/fr-matrix.md#fr-02-08) · Recheck eligibility on submission and approval              | TC-33, TC-50               | Yes      |
| [FR-02-09](../design/traceability/fr-matrix.md#fr-02-09) · Preserve requests and history after withdrawal              | TC-34                      | Yes      |
| [FR-02-10](../design/traceability/fr-matrix.md#fr-02-10) · Protect lifecycle rules from catalog edits                  | TC-35                      | Yes      |
| [FR-02-11](../design/traceability/fr-matrix.md#fr-02-11) · Validate catalog fields and unique resource codes           | TC-36, TC-154              | Yes      |
| [FR-02-12](../design/traceability/fr-matrix.md#fr-02-12) · Create resources Hidden and Out of service                  | TC-37, TC-38               | Yes      |
| [FR-02-16](../design/traceability/fr-matrix.md#fr-02-16) · Prevent permanent deletion                                  | TC-39                      | Yes      |

### F03 Equipment requests and decisions

| Req. ID and scope                                                                                                        | Test cases                        | Covered? |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | -------- |
| [FR-03-01](../design/traceability/fr-matrix.md#fr-03-01) · Submit a valid request for one item                           | TC-40, TC-41                      | Yes      |
| [FR-03-02](../design/traceability/fr-matrix.md#fr-03-02) · Require a visible, serviceable and available item             | TC-42, TC-43, TC-44, TC-68        | Yes      |
| [FR-03-03](../design/traceability/fr-matrix.md#fr-03-03) · Prevent same-borrower duplicates and allow competing requests | TC-45                             | Yes      |
| [FR-03-04](../design/traceability/fr-matrix.md#fr-03-04) · Review submitted details and current item availability        | TC-46                             | Yes      |
| [FR-03-05](../design/traceability/fr-matrix.md#fr-03-05) · Approve a request and reserve the item                        | TC-47, TC-48, TC-49, TC-50        | Yes      |
| [FR-03-06](../design/traceability/fr-matrix.md#fr-03-06) · Resolve competing approvals exclusively                       | TC-51, TC-52                      | Yes      |
| [FR-03-07](../design/traceability/fr-matrix.md#fr-03-07) · Reject a request with a valid reason                          | TC-53, TC-54                      | Yes      |
| [FR-03-08](../design/traceability/fr-matrix.md#fr-03-08) · Restrict confirmed pickup changes to an RM                    | TC-55, TC-56, TC-57, TC-58        | Yes      |
| [FR-03-09](../design/traceability/fr-matrix.md#fr-03-09) · Show the decision, pickup, return deadline and expiry         | TC-59                             | Yes      |
| [FR-03-10](../design/traceability/fr-matrix.md#fr-03-10) · Allow owner cancellation before handover                      | TC-60, TC-61, TC-62, TC-63, TC-69 | Yes      |
| [FR-03-12](../design/traceability/fr-matrix.md#fr-03-12) · Release only the cancelled reservation                        | TC-66                             | Yes      |
| [FR-03-13](../design/traceability/fr-matrix.md#fr-03-13) · Expire uncollected reservations at the cutoff                 | TC-67, TC-68, TC-69, TC-70        | Yes      |
| [FR-03-14](../design/traceability/fr-matrix.md#fr-03-14) · Use the latest valid pickup and state                         | TC-71                             | Yes      |
| [FR-03-15](../design/traceability/fr-matrix.md#fr-03-15) · Enforce expiry when pickup is changed or handover attempted   | TC-72                             | Yes      |

### F04 Handover, return and overdue

| Req. ID and scope                                                                                                 | Test cases                 | Covered? |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------- | -------- |
| [FR-04-01](../design/traceability/fr-matrix.md#fr-04-01) · Check physical handover eligibility and time window    | TC-73, TC-74, TC-75, TC-76 | Yes      |
| [FR-04-02](../design/traceability/fr-matrix.md#fr-04-02) · Convert a reservation into one recorded handover       | TC-77                      | Yes      |
| [FR-04-03](../design/traceability/fr-matrix.md#fr-04-03) · Record physical receipt and close the loan             | TC-78, TC-79               | Yes      |
| [FR-04-04](../design/traceability/fr-matrix.md#fr-04-04) · Preserve catalog restrictions and history after return | TC-80                      | Yes      |
| [FR-04-05](../design/traceability/fr-matrix.md#fr-04-05) · Derive overdue status without releasing the item       | TC-81                      | Yes      |
| [FR-04-06](../design/traceability/fr-matrix.md#fr-04-06) · Limit access to overdue records by role and ownership  | TC-82                      | Yes      |

### F05 Room schedules

| Req. ID and scope                                                                                                     | Test cases   | Covered? |
| --------------------------------------------------------------------------------------------------------------------- | ------------ | -------- |
| [FR-05-01](../design/traceability/fr-matrix.md#fr-05-01) · Select the room and date, defaulting to today in UTC+7     | TC-83        | Yes      |
| [FR-05-02](../design/traceability/fr-matrix.md#fr-05-02) · Order approved intervals and show an empty schedule        | TC-84, TC-85 | Yes      |
| [FR-05-03](../design/traceability/fr-matrix.md#fr-05-03) · Exclude unapproved bookings and remove cancelled intervals | TC-86        | Yes      |
| [FR-05-04](../design/traceability/fr-matrix.md#fr-05-04) · Display room name, capacity and operational status         | TC-87        | Yes      |

### F06 Room booking requests

| Req. ID and scope                                                                                               | Test cases   | Covered? |
| --------------------------------------------------------------------------------------------------------------- | ------------ | -------- |
| [FR-06-01](../design/traceability/fr-matrix.md#fr-06-01) · Derive one interval from selected periods            | TC-89        | Yes      |
| [FR-06-02](../design/traceability/fr-matrix.md#fr-06-02) · Validate consecutive periods within one session      | TC-90, TC-91 | Yes      |
| [FR-06-03](../design/traceability/fr-matrix.md#fr-06-03) · Require a future booking start                       | TC-92        | Yes      |
| [FR-06-04](../design/traceability/fr-matrix.md#fr-06-04) · Validate headcount against room capacity             | TC-93, TC-94 | Yes      |
| [FR-06-05](../design/traceability/fr-matrix.md#fr-06-05) · Reject approved overlap and allow adjacent intervals | TC-95, TC-96 | Yes      |
| [FR-06-06](../design/traceability/fr-matrix.md#fr-06-06) · Restrict booking to visible, serviceable rooms       | TC-97, TC-98 | Yes      |
| [FR-06-07](../design/traceability/fr-matrix.md#fr-06-07) · Save and display a valid Pending booking             | TC-99        | Yes      |
| [FR-06-08](../design/traceability/fr-matrix.md#fr-06-08) · Take Borrower identity from the session              | TC-100       | Yes      |

### F07 Room approval and cancellation

| Req. ID and scope                                                                                                    | Test cases                                     | Covered? |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------- |
| [FR-07-01](../design/traceability/fr-matrix.md#fr-07-01) · Recheck eligibility before approval                       | TC-101, TC-102                                 | Yes      |
| [FR-07-02](../design/traceability/fr-matrix.md#fr-07-02) · Reject a booking with a recorded reason                   | TC-103, TC-104                                 | Yes      |
| [FR-07-03](../design/traceability/fr-matrix.md#fr-07-03) · Resolve overlapping approvals and allow adjacency         | TC-105, TC-106                                 | Yes      |
| [FR-07-04](../design/traceability/fr-matrix.md#fr-07-04) · Reject stale approvals without partial occupancy          | TC-107                                         | Yes      |
| [FR-07-05](../design/traceability/fr-matrix.md#fr-07-05) · Allow confirmed owner cancellation before start           | TC-108, TC-109, TC-110, TC-111, TC-112, TC-113 | Yes      |
| [FR-07-06](../design/traceability/fr-matrix.md#fr-07-06) · Apply the same decision rules to Admins and RMs           | TC-114                                         | Yes      |
| [FR-07-07](../design/traceability/fr-matrix.md#fr-07-07) · Reject requests for hidden or unavailable rooms           | TC-115                                         | Yes      |
| [FR-07-08](../design/traceability/fr-matrix.md#fr-07-08) · Retain approved bookings after a room goes out of service | TC-116                                         | Yes      |
| [FR-07-09](../design/traceability/fr-matrix.md#fr-07-09) · Record each room decision or cancellation once            | TC-117                                         | Yes      |

### F08 Request and resource history

| Req. ID and scope                                                                                                 | Test cases     | Covered? |
| ----------------------------------------------------------------------------------------------------------------- | -------------- | -------- |
| [FR-08-01](../design/traceability/fr-matrix.md#fr-08-01) · Record state changes with actor, time and context      | TC-118         | Yes      |
| [FR-08-02](../design/traceability/fr-matrix.md#fr-08-02) · Exclude routine navigation from history                | TC-119         | Yes      |
| [FR-08-03](../design/traceability/fr-matrix.md#fr-08-03) · Record equipment events and derive overdue status      | TC-120         | Yes      |
| [FR-08-04](../design/traceability/fr-matrix.md#fr-08-04) · Record room booking and catalog status events          | TC-121         | Yes      |
| [FR-08-05](../design/traceability/fr-matrix.md#fr-08-05) · Restrict Borrower history to owned requests            | TC-122         | Yes      |
| [FR-08-06](../design/traceability/fr-matrix.md#fr-08-06) · Allow RM access to operational history across the unit | TC-123, TC-124 | Yes      |
| [FR-08-07](../design/traceability/fr-matrix.md#fr-08-07) · Allow Admin access to system-wide history              | TC-125         | Yes      |
| [FR-08-08](../design/traceability/fr-matrix.md#fr-08-08) · Retain history after deactivation or withdrawal        | TC-126         | Yes      |

### F09 Administration and controlled corrections

| Req. ID and scope                                                                                                      | Test cases                    | Covered? |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------- | -------- |
| [FR-09-01](../design/traceability/fr-matrix.md#fr-09-01) · Create a single-role account with valid credentials         | TC-127                        | Yes      |
| [FR-09-02](../design/traceability/fr-matrix.md#fr-09-02) · Deactivate or reactivate another account                    | TC-05, TC-128, TC-129, TC-130 | Yes      |
| [FR-09-03](../design/traceability/fr-matrix.md#fr-09-03) · Preserve obligations and history after deactivation         | TC-131                        | Yes      |
| [FR-09-05](../design/traceability/fr-matrix.md#fr-09-05) · Reset another account’s password after verification         | TC-133                        | Yes      |
| [FR-09-06](../design/traceability/fr-matrix.md#fr-09-06) · Record registration and administrative changes              | TC-134                        | Yes      |
| [FR-09-07](../design/traceability/fr-matrix.md#fr-09-07) · Prevent self-deactivation and loss of the last active Admin | TC-135, TC-136                | Yes      |
| [FR-09-08](../design/traceability/fr-matrix.md#fr-09-08) · Provision the first Admin during setup                      | TC-137                        | Yes      |

## Non-functional requirements

PA2 v2 (§5.2 and §9.3) defines the target and measurement conditions of each NFR; the [traceability README](../design/traceability/README.md#nonfunctional-requirements) lists them, and the table below lists the 4.1 cases that check them.

| Req. ID and scope                                       | Test cases | Covered? |
| ------------------------------------------------------- | ---------- | -------- |
| NFR-01 · Read response time under load                  | TC-142     | Yes      |
| NFR-02 · Write response time under load                 | TC-143     | Yes      |
| NFR-03 · Authorization on protected endpoints           | TC-144     | Yes      |
| NFR-04 · Password storage and session cookie protection | TC-145     | Yes      |
| NFR-05 · Session invalidation after deactivation        | TC-146     | Yes      |
| NFR-06 · HTTPS, input validation and security scan      | TC-147     | Yes      |
| NFR-07 · Service availability during operating hours    | TC-148     | Yes      |
| NFR-08 · Backup recovery time and recovery point        | TC-149     | Yes      |
| NFR-09 · Concurrent approval integrity                  | TC-150     | Yes      |
| NFR-10 · Responsive layout and browser support          | TC-151     | Yes      |
| NFR-11 · Accessibility of key screens and forms         | TC-152     | Yes      |
| NFR-12 · First-time Borrower task completion            | TC-153     | Yes      |

## Should requirements with designed cases

Nine cases in 4.1 cover four Should requirements. The other nine Should requirements have no explicit case in this baseline. The four Could requirements remain deferred under [2.1 Objectives and Scope](2.1-objectives-scope.md).

| Req. ID and scope                                                                                                | Test cases                             | Covered? |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------- |
| [FR-03-11](../design/traceability/fr-matrix.md#fr-03-11) · Cancel a damaged or unavailable item’s reservation    | TC-64, TC-65                           | Yes      |
| [FR-05-06](../design/traceability/fr-matrix.md#fr-05-06) · Disclose schedule details by role                     | TC-88                                  | Yes      |
| [FR-09-04](../design/traceability/fr-matrix.md#fr-09-04) · Check obligations and safeguards before a role change | TC-132                                 | Yes      |
| [FR-09-09](../design/traceability/fr-matrix.md#fr-09-09) · Restrict controlled corrections to Admins             | TC-138, TC-139, TC-140, TC-141, TC-155 | Yes      |
